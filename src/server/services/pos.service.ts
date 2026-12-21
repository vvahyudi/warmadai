import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { withDb, withDbTransaction } from "#/db";
import {
	customerReceivables,
	customers,
	offlineSyncBatches,
	products,
	productUnits,
	saleItems,
	sales,
	shifts,
	stockMovements,
	users,
	walletTransactions,
} from "#/db/schema";
import { calculateDeductionCost } from "#/domain/hpp";
import { mulDivRound } from "#/domain/money";
import type {
	OfflineSyncItemResult,
	OfflineSyncPushRequest,
	OfflineSyncPushResponse,
} from "#/domain/offline-sync";
import {
	addStockToTiers,
	bulkRupiahToBaseMilli,
	deductStockWithAutoBreak,
	getUnitPriceIdr,
	QTY_SCALE,
	toBaseMilli,
} from "#/domain/uom";
import type { AuthSession } from "#/server/auth";
import {
	type DbTx,
	generateDocNo,
	getActivePeriodOrThrow,
	getWalletByCodeOrThrow,
	postWalletEntry,
	recordAuditLog,
} from "./shared";

export interface CheckoutSaleInput {
	clientTxId: string;
	shiftId?: string;
	customerId?: string | null;
	pricingTier: "REGULAR" | "MEMBER";
	paymentMethod: "CASH" | "QRIS_TRANSFER" | "KASBON" | "MIXED";
	cashAmountIdr: bigint;
	qrisAmountIdr: bigint;
	kasbonAmountIdr: bigint;
	discountIdr: bigint;
	cashReceivedIdr: bigint;
	occurredAt?: Date;
	items: Array<{
		productId: string;
		productUnitId: string;
		isBulkRupiah?: boolean;
		qtyUnitMilli: bigint;
		customRupiahIdr?: bigint;
	}>;
}

export async function getActiveShiftSummary(storeId: string) {
	return withDb(async (db) => {
		const [openShift] = await db
			.select({
				id: shifts.id,
				periodId: shifts.periodId,
				keeperUserId: shifts.keeperUserId,
				keeperName: users.displayName,
				shiftLabel: shifts.shiftLabel,
				status: shifts.status,
				openedAt: shifts.openedAt,
				openingCashIdr: shifts.openingCashIdr,
			})
			.from(shifts)
			.innerJoin(users, eq(users.id, shifts.keeperUserId))
			.where(and(eq(shifts.storeId, storeId), eq(shifts.status, "OPEN")))
			.limit(1);

		const recentShifts = await db
			.select({
				id: shifts.id,
				keeperName: users.displayName,
				shiftLabel: shifts.shiftLabel,
				status: shifts.status,
				openedAt: shifts.openedAt,
				closedAt: shifts.closedAt,
				openingCashIdr: shifts.openingCashIdr,
				expectedClosingCashIdr: shifts.expectedClosingCashIdr,
				actualClosingCashIdr: shifts.actualClosingCashIdr,
				cashVarianceIdr: shifts.cashVarianceIdr,
				handoverNotes: shifts.handoverNotes,
			})
			.from(shifts)
			.innerJoin(users, eq(users.id, shifts.keeperUserId))
			.where(eq(shifts.storeId, storeId))
			.orderBy(desc(shifts.openedAt))
			.limit(20);

		const laciWallet = await withDbTransaction(async (tx) =>
			getWalletByCodeOrThrow(tx, storeId, "KAS_LACI"),
		);

		if (!openShift) {
			return {
				activeShift: null,
				currentLaciBalanceIdr: laciWallet.balanceIdr.toString(),
				recentShifts: recentShifts.map((s) => ({
					...s,
					openedAt: s.openedAt.toISOString(),
					closedAt: s.closedAt ? s.closedAt.toISOString() : null,
					openingCashIdr: s.openingCashIdr.toString(),
					expectedClosingCashIdr: s.expectedClosingCashIdr?.toString() ?? null,
					actualClosingCashIdr: s.actualClosingCashIdr?.toString() ?? null,
					cashVarianceIdr: s.cashVarianceIdr?.toString() ?? null,
				})),
			};
		}

		const shiftSales = await db
			.select({
				id: sales.id,
				receiptNo: sales.receiptNo,
				paymentMethod: sales.paymentMethod,
				cashAmountIdr: sales.cashAmountIdr,
				qrisAmountIdr: sales.qrisAmountIdr,
				kasbonAmountIdr: sales.kasbonAmountIdr,
				totalIdr: sales.totalIdr,
				status: sales.status,
				voidReason: sales.voidReason,
				hasSyncStockWarning: sales.hasSyncStockWarning,
				occurredAt: sales.occurredAt,
				cashierName: users.displayName,
			})
			.from(sales)
			.innerJoin(users, eq(users.id, sales.cashierUserId))
			.where(eq(sales.shiftId, openShift.id))
			.orderBy(desc(sales.occurredAt))
			.limit(100);

		const shiftWalletTxs = await db
			.select()
			.from(walletTransactions)
			.where(
				and(
					eq(walletTransactions.shiftId, openShift.id),
					eq(walletTransactions.walletId, laciWallet.id),
				),
			);

		let cashSalesIdr = 0n;
		let qrisSalesIdr = 0n;
		let kasbonSalesIdr = 0n;
		let totalGrossSalesIdr = 0n;
		let postedCount = 0;

		for (const s of shiftSales) {
			if (s.status !== "POSTED") continue;
			postedCount += 1;
			cashSalesIdr += s.cashAmountIdr;
			qrisSalesIdr += s.qrisAmountIdr;
			kasbonSalesIdr += s.kasbonAmountIdr;
			totalGrossSalesIdr += s.totalIdr;
		}

		let laciInIdr = 0n;
		let laciOutIdr = 0n;
		for (const wt of shiftWalletTxs) {
			if (wt.amountSignedIdr >= 0n) {
				laciInIdr += wt.amountSignedIdr;
			} else {
				laciOutIdr += -wt.amountSignedIdr;
			}
		}

		return {
			activeShift: {
				id: openShift.id,
				periodId: openShift.periodId,
				keeperUserId: openShift.keeperUserId,
				keeperName: openShift.keeperName,
				shiftLabel: openShift.shiftLabel,
				openedAt: openShift.openedAt.toISOString(),
				openingCashIdr: openShift.openingCashIdr.toString(),
				expectedDrawerCashIdr: laciWallet.balanceIdr.toString(),
				postedSaleCount: postedCount,
				totalGrossSalesIdr: totalGrossSalesIdr.toString(),
				cashSalesIdr: cashSalesIdr.toString(),
				qrisSalesIdr: qrisSalesIdr.toString(),
				kasbonSalesIdr: kasbonSalesIdr.toString(),
				laciInIdr: laciInIdr.toString(),
				laciOutIdr: laciOutIdr.toString(),
				sales: shiftSales.map((s) => ({
					id: s.id,
					receiptNo: s.receiptNo,
					paymentMethod: s.paymentMethod,
					cashAmountIdr: s.cashAmountIdr.toString(),
					qrisAmountIdr: s.qrisAmountIdr.toString(),
					kasbonAmountIdr: s.kasbonAmountIdr.toString(),
					totalIdr: s.totalIdr.toString(),
					status: s.status,
					voidReason: s.voidReason,
					hasSyncStockWarning: s.hasSyncStockWarning,
					occurredAt: s.occurredAt.toISOString(),
					cashierName: s.cashierName,
				})),
			},
			currentLaciBalanceIdr: laciWallet.balanceIdr.toString(),
			recentShifts: recentShifts.map((s) => ({
				...s,
				openedAt: s.openedAt.toISOString(),
				closedAt: s.closedAt ? s.closedAt.toISOString() : null,
				openingCashIdr: s.openingCashIdr.toString(),
				expectedClosingCashIdr: s.expectedClosingCashIdr?.toString() ?? null,
				actualClosingCashIdr: s.actualClosingCashIdr?.toString() ?? null,
				cashVarianceIdr: s.cashVarianceIdr?.toString() ?? null,
			})),
		};
	});
}

export async function openShift(
	session: AuthSession,
	input: {
		shiftLabel: "PAGI_SORE" | "MALAM_SUBUH" | "KUSTOM";
		openingCashIdr: bigint;
		notes?: string;
	},
) {
	if (input.openingCashIdr < 0n) {
		throw new Error("Kas awal shift tidak boleh negatif.");
	}

	return withDbTransaction(async (tx) => {
		const [existingOpen] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		if (existingOpen) {
			throw new Error("Masih ada shift aktif. Tutup shift sebelumnya dulu.");
		}

		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const laci = await getWalletByCodeOrThrow(tx, session.storeId, "KAS_LACI");

		const [created] = await tx
			.insert(shifts)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				keeperUserId: session.userId,
				shiftLabel: input.shiftLabel,
				status: "OPEN",
				openingCashIdr: input.openingCashIdr,
				handoverNotes: input.notes?.trim() ?? "",
			})
			.returning();

		// If counted opening drawer cash differs from book KAS_LACI, post variance so book aligns with physical cash.
		const openingDiff = input.openingCashIdr - laci.balanceIdr;
		if (openingDiff !== 0n) {
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: period.id,
				shiftId: created.id,
				walletId: laci.id,
				txType: "SHIFT_CASH_VARIANCE",
				amountSignedIdr: openingDiff,
				refType: "SHIFT_OPEN",
				refId: created.id,
				actorUserId: session.userId,
				notes: `Selisih kas saat buka shift (${openingDiff > 0n ? "lebih" : "kurang"})`,
			});
		}

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "SHIFT",
			entityId: created.id,
			action: "CREATE",
			actorUserId: session.userId,
			afterSnapshot: created,
		});

		return { id: created.id };
	});
}

export async function closeShift(
	session: AuthSession,
	input: {
		shiftId: string;
		actualClosingCashIdr: bigint;
		handoverNotes?: string;
		nextKeeperUserId?: string | null;
	},
) {
	if (input.actualClosingCashIdr < 0n) {
		throw new Error("Kas fisik tutup shift tidak boleh negatif.");
	}

	return withDbTransaction(async (tx) => {
		const [shift] = await tx
			.select()
			.from(shifts)
			.where(
				and(
					eq(shifts.id, input.shiftId),
					eq(shifts.storeId, session.storeId),
					eq(shifts.status, "OPEN"),
				),
			)
			.limit(1);

		if (!shift) {
			throw new Error("Shift aktif tidak ditemukan atau sudah ditutup.");
		}

		const laci = await getWalletByCodeOrThrow(tx, session.storeId, "KAS_LACI");
		const expectedClosingCashIdr = laci.balanceIdr;
		const cashVarianceIdr = input.actualClosingCashIdr - expectedClosingCashIdr;

		if (cashVarianceIdr !== 0n) {
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: shift.periodId,
				shiftId: shift.id,
				walletId: laci.id,
				txType: "SHIFT_CASH_VARIANCE",
				amountSignedIdr: cashVarianceIdr,
				refType: "SHIFT_CLOSE",
				refId: shift.id,
				actorUserId: session.userId,
				notes:
					input.handoverNotes?.trim() ||
					`Selisih kas tutup shift (${cashVarianceIdr > 0n ? "lebih" : "kurang"})`,
			});
		}

		const [closed] = await tx
			.update(shifts)
			.set({
				status: "CLOSED",
				closedAt: new Date(),
				expectedClosingCashIdr,
				actualClosingCashIdr: input.actualClosingCashIdr,
				cashVarianceIdr,
				handoverNotes: input.handoverNotes?.trim() ?? "",
				nextKeeperUserId: input.nextKeeperUserId ?? null,
				verifiedByUserId: session.userId,
			})
			.where(eq(shifts.id, shift.id))
			.returning();

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "SHIFT",
			entityId: shift.id,
			action: "FINALIZE",
			actorUserId: session.userId,
			beforeSnapshot: shift,
			afterSnapshot: closed,
		});

		return {
			id: closed.id,
			expectedClosingCashIdr: expectedClosingCashIdr.toString(),
			actualClosingCashIdr: input.actualClosingCashIdr.toString(),
			cashVarianceIdr: cashVarianceIdr.toString(),
		};
	});
}

async function executeCheckoutSaleTx(
	tx: DbTx,
	session: AuthSession,
	input: CheckoutSaleInput,
	options?: { allowNegativeStock?: boolean },
) {
	const [duplicate] = await tx
		.select()
		.from(sales)
		.where(
			and(
				eq(sales.storeId, session.storeId),
				eq(sales.clientTxId, input.clientTxId),
			),
		)
		.limit(1);

	if (duplicate) {
		return {
			saleId: duplicate.id,
			receiptNo: duplicate.receiptNo,
			totalIdr: duplicate.totalIdr.toString(),
			changeIdr: duplicate.changeIdr.toString(),
			duplicate: true,
			autoBreakMessages: [] as string[],
			stockWarning: duplicate.hasSyncStockWarning,
		};
	}

	const period = await getActivePeriodOrThrow(tx, session.storeId);

	let activeShiftId = input.shiftId;
	if (!activeShiftId) {
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);
		if (!openShift) {
			throw new Error(
				"Belum ada shift aktif. Buka shift terlebih dahulu sebelum mencatat penjualan.",
			);
		}
		activeShiftId = openShift.id;
	} else {
		const [targetShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.id, activeShiftId), eq(shifts.storeId, session.storeId)),
			)
			.limit(1);
		if (!targetShift) {
			throw new Error("Shift tidak valid.");
		}
	}

	if (input.kasbonAmountIdr > 0n && !input.customerId) {
		throw new Error("Pilih nama pelanggan untuk pembayaran kasbon.");
	}

	const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
	const dbProducts = await tx
		.select()
		.from(products)
		.where(
			and(
				eq(products.storeId, session.storeId),
				inArray(products.id, productIds),
			),
		);
	const productMap = new Map(dbProducts.map((p) => [p.id, p]));

	const dbUnits = await tx
		.select()
		.from(productUnits)
		.where(
			and(
				eq(productUnits.storeId, session.storeId),
				inArray(productUnits.productId, productIds),
			),
		)
		.orderBy(asc(productUnits.tierOrder));

	const unitsByProduct = new Map<string, typeof dbUnits>();
	for (const u of dbUnits) {
		const arr = unitsByProduct.get(u.productId) ?? [];
		arr.push(u);
		unitsByProduct.set(u.productId, arr);
	}

	let subtotalIdr = 0n;
	let totalHppIdr = 0n;
	let anyStockWarning = false;
	const autoBreakMessages: string[] = [];
	const preparedLines: Array<{
		productId: string;
		productUnitId: string;
		productNameSnapshot: string;
		unitNameSnapshot: string;
		isBulkRupiah: boolean;
		qtyUnitMilli: bigint;
		qtyBaseMilli: bigint;
		unitPriceIdr: bigint;
		lineTotalIdr: bigint;
		unitHppPerBaseIdr: bigint;
		lineHppIdr: bigint;
		autoBreakEvents: ReturnType<
			typeof deductStockWithAutoBreak
		>["autoBreakEvents"];
		stockQtyMilliAfter: bigint;
		stockTotalCostIdrAfter: bigint;
	}> = [];

	// Mutable working state per product so multiple lines of same product in one cart chain cleanly.
	const productState = new Map(
		dbProducts.map((p) => [
			p.id,
			{
				qtyMilli: p.stockQtyMilli,
				totalCostIdr: p.stockTotalCostIdr,
				hppPerBaseIdr: p.currentHppPerBaseIdr,
				tiers: (unitsByProduct.get(p.id) ?? []).map((u) => ({ ...u })),
			},
		]),
	);

	for (const item of input.items) {
		const prod = productMap.get(item.productId);
		const state = productState.get(item.productId);
		if (!prod || !state) {
			throw new Error("Produk di keranjang tidak ditemukan.");
		}
		const unit = state.tiers.find((u) => u.id === item.productUnitId);
		if (!unit) {
			throw new Error(`Satuan produk ${prod.name} tidak valid.`);
		}

		const unitPriceIdr = getUnitPriceIdr(unit, input.pricingTier);
		let qtyUnitMilli = item.qtyUnitMilli;
		let qtyBaseMilli: bigint;
		let lineTotalIdr: bigint;

		if (
			item.isBulkRupiah &&
			item.customRupiahIdr &&
			item.customRupiahIdr > 0n
		) {
			const baseUnit = state.tiers.find((t) => t.tierOrder === 0) ?? unit;
			const basePrice = getUnitPriceIdr(baseUnit, input.pricingTier);
			qtyBaseMilli = bulkRupiahToBaseMilli(item.customRupiahIdr, basePrice);
			qtyUnitMilli = qtyBaseMilli;
			lineTotalIdr = item.customRupiahIdr;
		} else {
			qtyBaseMilli = toBaseMilli(qtyUnitMilli, unit.conversionMilli);
			lineTotalIdr = mulDivRound(qtyUnitMilli, unitPriceIdr, QTY_SCALE);
		}

		if (qtyBaseMilli <= 0n) {
			throw new Error(`Kuantitas ${prod.name} harus lebih dari 0.`);
		}

		const deduction = deductStockWithAutoBreak({
			tiers: state.tiers,
			unitId: item.isBulkRupiah
				? (state.tiers.find((t) => t.tierOrder === 0)?.id ?? unit.id)
				: unit.id,
			qtyUnitMilli: item.isBulkRupiah ? qtyBaseMilli : qtyUnitMilli,
			allowNegativeStock: options?.allowNegativeStock ?? false,
		});

		if (deduction.negativeStockWarning) {
			anyStockWarning = true;
		}

		const hppCalc = calculateDeductionCost({
			currentQtyBaseMilli: state.qtyMilli,
			currentTotalCostIdr: state.totalCostIdr,
			currentHppPerBaseIdr: state.hppPerBaseIdr,
			deductQtyBaseMilli: qtyBaseMilli,
		});

		for (const ev of deduction.autoBreakEvents) {
			autoBreakMessages.push(
				`${prod.name}: pecah otomatis ${ev.packsBroken.toString()} ${ev.fromUnitName} ke ${ev.toUnitName}`,
			);
		}

		state.tiers = deduction.updatedTiers.map((t) => {
			const orig = state.tiers.find((o) => o.id === t.id);
			return {
				...(orig ?? state.tiers[0]),
				onHandPackQty: t.onHandPackQty,
			};
		});
		state.qtyMilli = hppCalc.newQtyBaseMilli;
		state.totalCostIdr = hppCalc.newTotalCostIdr;
		state.hppPerBaseIdr = hppCalc.newHppPerBaseIdr;

		subtotalIdr += lineTotalIdr;
		totalHppIdr += hppCalc.deductedCostIdr;

		preparedLines.push({
			productId: prod.id,
			productUnitId: unit.id,
			productNameSnapshot: prod.name,
			unitNameSnapshot: item.isBulkRupiah ? prod.baseUnitName : unit.unitName,
			isBulkRupiah: Boolean(item.isBulkRupiah),
			qtyUnitMilli,
			qtyBaseMilli,
			unitPriceIdr,
			lineTotalIdr,
			unitHppPerBaseIdr: prod.currentHppPerBaseIdr,
			lineHppIdr: hppCalc.deductedCostIdr,
			autoBreakEvents: deduction.autoBreakEvents,
			stockQtyMilliAfter: state.qtyMilli,
			stockTotalCostIdrAfter: state.totalCostIdr,
		});
	}

	const totalIdr = subtotalIdr - input.discountIdr;
	if (totalIdr < 0n) {
		throw new Error("Diskon tidak boleh melebihi subtotal belanja.");
	}

	const paymentSum =
		input.cashAmountIdr + input.qrisAmountIdr + input.kasbonAmountIdr;
	if (paymentSum !== totalIdr) {
		throw new Error(
			`Jumlah pembayaran (${paymentSum.toString()}) harus sama dengan total belanja (${totalIdr.toString()}).`,
		);
	}

	const cashReceivedIdr =
		input.cashAmountIdr > 0n
			? input.cashReceivedIdr >= input.cashAmountIdr
				? input.cashReceivedIdr
				: input.cashAmountIdr
			: 0n;
	const changeIdr =
		cashReceivedIdr > input.cashAmountIdr
			? cashReceivedIdr - input.cashAmountIdr
			: 0n;

	const occurredAt = input.occurredAt ?? new Date();
	const receiptNo = generateDocNo("WM");

	const [createdSale] = await tx
		.insert(sales)
		.values({
			storeId: session.storeId,
			periodId: period.id,
			shiftId: activeShiftId,
			cashierUserId: session.userId,
			customerId: input.customerId ?? null,
			clientTxId: input.clientTxId,
			receiptNo,
			pricingTier: input.pricingTier,
			paymentMethod: input.paymentMethod,
			cashAmountIdr: input.cashAmountIdr,
			qrisAmountIdr: input.qrisAmountIdr,
			kasbonAmountIdr: input.kasbonAmountIdr,
			subtotalIdr,
			discountIdr: input.discountIdr,
			totalIdr,
			totalHppIdr,
			cashReceivedIdr,
			changeIdr,
			status: "POSTED",
			hasSyncStockWarning: anyStockWarning,
			occurredAt,
		})
		.returning();

	for (const line of preparedLines) {
		await tx.insert(saleItems).values({
			saleId: createdSale.id,
			productId: line.productId,
			productUnitId: line.productUnitId,
			productNameSnapshot: line.productNameSnapshot,
			unitNameSnapshot: line.unitNameSnapshot,
			isBulkRupiah: line.isBulkRupiah,
			qtyUnitMilli: line.qtyUnitMilli,
			qtyBaseMilli: line.qtyBaseMilli,
			unitPriceIdr: line.unitPriceIdr,
			lineTotalIdr: line.lineTotalIdr,
			unitHppPerBaseIdr: line.unitHppPerBaseIdr,
			lineHppIdr: line.lineHppIdr,
		});

		for (const ev of line.autoBreakEvents) {
			await tx.insert(stockMovements).values({
				storeId: session.storeId,
				periodId: period.id,
				productId: line.productId,
				movementType: "AUTO_BREAK",
				qtyMilliDelta: 0n,
				unitCostIdr: 0n,
				totalCostIdr: 0n,
				stockQtyMilliAfter: line.stockQtyMilliAfter + line.qtyBaseMilli,
				stockTotalCostIdrAfter: line.stockTotalCostIdrAfter + line.lineHppIdr,
				tierDetailJson: {
					fromUnit: ev.fromUnitName,
					packsBroken: ev.packsBroken.toString(),
					toUnit: ev.toUnitName,
					addedQty: ev.addedQty.toString(),
				},
				refType: "SALE",
				refId: createdSale.id,
				actorUserId: session.userId,
				notes: `Pecah otomatis ${ev.packsBroken.toString()} ${ev.fromUnitName} ke ${ev.toUnitName}`,
				occurredAt,
			});
		}

		await tx.insert(stockMovements).values({
			storeId: session.storeId,
			periodId: period.id,
			productId: line.productId,
			movementType: "SALE",
			qtyMilliDelta: -line.qtyBaseMilli,
			unitCostIdr: line.unitHppPerBaseIdr,
			totalCostIdr: -line.lineHppIdr,
			stockQtyMilliAfter: line.stockQtyMilliAfter,
			stockTotalCostIdrAfter: line.stockTotalCostIdrAfter,
			refType: "SALE",
			refId: createdSale.id,
			actorUserId: session.userId,
			notes: `Penjualan ${receiptNo}`,
			occurredAt,
		});
	}

	// Persist final product & tier stock snapshots once per product.
	for (const [productId, state] of productState.entries()) {
		await tx
			.update(products)
			.set({
				stockQtyMilli: state.qtyMilli,
				stockTotalCostIdr: state.totalCostIdr,
				currentHppPerBaseIdr: state.hppPerBaseIdr,
				updatedAt: new Date(),
			})
			.where(eq(products.id, productId));

		for (const tier of state.tiers) {
			await tx
				.update(productUnits)
				.set({ onHandPackQty: tier.onHandPackQty })
				.where(eq(productUnits.id, tier.id));
		}
	}

	if (input.cashAmountIdr > 0n) {
		const laci = await getWalletByCodeOrThrow(tx, session.storeId, "KAS_LACI");
		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: activeShiftId,
			walletId: laci.id,
			txType: "SALE_CASH_IN",
			amountSignedIdr: input.cashAmountIdr,
			refType: "SALE",
			refId: createdSale.id,
			actorUserId: session.userId,
			notes: `Penjualan tunai ${receiptNo}`,
			occurredAt,
		});
	}

	if (input.qrisAmountIdr > 0n) {
		const rek = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			"REKENING_JURAGAN",
		);
		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: activeShiftId,
			walletId: rek.id,
			txType: "SALE_QRIS_IN",
			amountSignedIdr: input.qrisAmountIdr,
			refType: "SALE",
			refId: createdSale.id,
			actorUserId: session.userId,
			notes: `Penjualan QRIS/Transfer ${receiptNo}`,
			occurredAt,
		});
	}

	if (input.kasbonAmountIdr > 0n && input.customerId) {
		const [cust] = await tx
			.select()
			.from(customers)
			.where(
				and(
					eq(customers.id, input.customerId),
					eq(customers.storeId, session.storeId),
				),
			)
			.limit(1);
		if (!cust) {
			throw new Error("Data pelanggan kasbon tidak ditemukan.");
		}
		const nextDebt = cust.outstandingDebtIdr + input.kasbonAmountIdr;
		await tx
			.update(customers)
			.set({ outstandingDebtIdr: nextDebt, updatedAt: new Date() })
			.where(eq(customers.id, cust.id));

		await tx.insert(customerReceivables).values({
			storeId: session.storeId,
			periodId: period.id,
			shiftId: activeShiftId,
			customerId: cust.id,
			saleId: createdSale.id,
			entryType: "DEBT_CHARGE",
			amountSignedIdr: input.kasbonAmountIdr,
			balanceAfterIdr: nextDebt,
			actorUserId: session.userId,
			notes: `Kasbon belanja ${receiptNo}`,
			occurredAt,
		});
	}

	return {
		saleId: createdSale.id,
		receiptNo,
		totalIdr: totalIdr.toString(),
		changeIdr: changeIdr.toString(),
		duplicate: false,
		autoBreakMessages,
		stockWarning: anyStockWarning,
	};
}

export async function checkoutSale(
	session: AuthSession,
	input: CheckoutSaleInput,
) {
	return withDbTransaction((tx) =>
		executeCheckoutSaleTx(tx, session, input, { allowNegativeStock: false }),
	);
}

export async function voidSale(
	session: AuthSession,
	input: { saleId: string; reason: string },
) {
	if (input.reason.trim().length < 3) {
		throw new Error("Alasan pembatalan (void) wajib diisi minimal 3 karakter.");
	}

	return withDbTransaction(async (tx) => {
		const [sale] = await tx
			.select()
			.from(sales)
			.where(
				and(eq(sales.id, input.saleId), eq(sales.storeId, session.storeId)),
			)
			.limit(1);

		if (!sale) {
			throw new Error("Transaksi tidak ditemukan.");
		}
		if (sale.status === "VOIDED") {
			throw new Error("Transaksi ini sudah dibatalkan sebelumnya.");
		}

		const period = await getActivePeriodOrThrow(tx, session.storeId);
		if (sale.periodId !== period.id) {
			throw new Error(
				"Transaksi dari periode yang sudah ditutup tidak dapat di-void.",
			);
		}

		const items = await tx
			.select()
			.from(saleItems)
			.where(eq(saleItems.saleId, sale.id));

		for (const item of items) {
			const [prod] = await tx
				.select()
				.from(products)
				.where(eq(products.id, item.productId))
				.limit(1);
			if (!prod) continue;

			const tiers = await tx
				.select()
				.from(productUnits)
				.where(eq(productUnits.productId, prod.id))
				.orderBy(asc(productUnits.tierOrder));

			const baseUnit = tiers.find((t) => t.tierOrder === 0) ?? tiers[0];
			const restored = addStockToTiers({
				tiers,
				unitId: item.isBulkRupiah ? baseUnit.id : item.productUnitId,
				qtyUnitMilli: item.isBulkRupiah ? item.qtyBaseMilli : item.qtyUnitMilli,
			});

			const nextTotalCost = prod.stockTotalCostIdr + item.lineHppIdr;
			const nextHpp =
				restored.newTotalBaseMilli > 0n
					? mulDivRound(nextTotalCost, QTY_SCALE, restored.newTotalBaseMilli)
					: prod.currentHppPerBaseIdr;

			await tx
				.update(products)
				.set({
					stockQtyMilli: restored.newTotalBaseMilli,
					stockTotalCostIdr: nextTotalCost,
					currentHppPerBaseIdr: nextHpp,
					updatedAt: new Date(),
				})
				.where(eq(products.id, prod.id));

			for (const t of restored.updatedTiers) {
				await tx
					.update(productUnits)
					.set({ onHandPackQty: t.onHandPackQty })
					.where(eq(productUnits.id, t.id));
			}

			await tx.insert(stockMovements).values({
				storeId: session.storeId,
				periodId: period.id,
				productId: prod.id,
				movementType: "SALE_VOID",
				qtyMilliDelta: item.qtyBaseMilli,
				unitCostIdr: item.unitHppPerBaseIdr,
				totalCostIdr: item.lineHppIdr,
				stockQtyMilliAfter: restored.newTotalBaseMilli,
				stockTotalCostIdrAfter: nextTotalCost,
				refType: "SALE_VOID",
				refId: sale.id,
				actorUserId: session.userId,
				notes: `Void ${sale.receiptNo}: ${input.reason.trim()}`,
			});
		}

		if (sale.cashAmountIdr > 0n) {
			const laci = await getWalletByCodeOrThrow(
				tx,
				session.storeId,
				"KAS_LACI",
			);
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: period.id,
				shiftId: sale.shiftId,
				walletId: laci.id,
				txType: "SALE_VOID_OUT",
				amountSignedIdr: -sale.cashAmountIdr,
				refType: "SALE_VOID",
				refId: sale.id,
				actorUserId: session.userId,
				notes: `Void tunai ${sale.receiptNo}: ${input.reason.trim()}`,
			});
		}

		if (sale.qrisAmountIdr > 0n) {
			const rek = await getWalletByCodeOrThrow(
				tx,
				session.storeId,
				"REKENING_JURAGAN",
			);
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: period.id,
				shiftId: sale.shiftId,
				walletId: rek.id,
				txType: "SALE_VOID_OUT",
				amountSignedIdr: -sale.qrisAmountIdr,
				refType: "SALE_VOID",
				refId: sale.id,
				actorUserId: session.userId,
				notes: `Void QRIS ${sale.receiptNo}: ${input.reason.trim()}`,
			});
		}

		if (sale.kasbonAmountIdr > 0n && sale.customerId) {
			const [cust] = await tx
				.select()
				.from(customers)
				.where(eq(customers.id, sale.customerId))
				.limit(1);
			if (cust) {
				const nextDebt = cust.outstandingDebtIdr - sale.kasbonAmountIdr;
				await tx
					.update(customers)
					.set({ outstandingDebtIdr: nextDebt, updatedAt: new Date() })
					.where(eq(customers.id, cust.id));

				await tx.insert(customerReceivables).values({
					storeId: session.storeId,
					periodId: period.id,
					shiftId: sale.shiftId,
					customerId: cust.id,
					saleId: sale.id,
					entryType: "VOID_REVERSAL",
					amountSignedIdr: -sale.kasbonAmountIdr,
					balanceAfterIdr: nextDebt,
					actorUserId: session.userId,
					notes: `Void kasbon ${sale.receiptNo}: ${input.reason.trim()}`,
				});
			}
		}

		const [updated] = await tx
			.update(sales)
			.set({
				status: "VOIDED",
				voidedAt: new Date(),
				voidedByUserId: session.userId,
				voidReason: input.reason.trim(),
			})
			.where(eq(sales.id, sale.id))
			.returning();

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "SALE",
			entityId: sale.id,
			action: "VOID",
			actorUserId: session.userId,
			reason: input.reason.trim(),
			beforeSnapshot: sale,
			afterSnapshot: updated,
		});

		return { id: updated.id, receiptNo: updated.receiptNo };
	});
}

export async function syncOfflineBatch(
	session: AuthSession,
	req: OfflineSyncPushRequest,
): Promise<OfflineSyncPushResponse> {
	const results: OfflineSyncItemResult[] = [];
	let acceptedCount = 0;
	let duplicateCount = 0;
	let warningCount = 0;
	let failedCount = 0;

	for (const item of req.items) {
		try {
			const res = await withDbTransaction((tx) =>
				executeCheckoutSaleTx(
					tx,
					session,
					{
						clientTxId: item.clientTxId,
						shiftId: item.payload.shiftId,
						customerId: item.payload.customerId ?? null,
						pricingTier: item.payload.pricingTier,
						paymentMethod: item.payload.paymentMethod,
						cashAmountIdr: BigInt(item.payload.cashAmountIdr),
						qrisAmountIdr: BigInt(item.payload.qrisAmountIdr),
						kasbonAmountIdr: BigInt(item.payload.kasbonAmountIdr),
						discountIdr: BigInt(item.payload.discountIdr),
						cashReceivedIdr: BigInt(item.payload.cashReceivedIdr),
						occurredAt: new Date(item.occurredAt),
						items: item.payload.items.map((li) => ({
							productId: li.productId,
							productUnitId: li.productUnitId,
							isBulkRupiah: li.isBulkRupiah,
							qtyUnitMilli: BigInt(li.qtyUnitMilli),
							customRupiahIdr: li.customRupiahIdr
								? BigInt(li.customRupiahIdr)
								: undefined,
						})),
					},
					{ allowNegativeStock: true },
				),
			);

			if (res.duplicate) {
				duplicateCount += 1;
				results.push({
					clientTxId: item.clientTxId,
					status: "DUPLICATE",
					serverId: res.saleId,
					receiptNo: res.receiptNo,
				});
			} else {
				acceptedCount += 1;
				if (res.stockWarning) warningCount += 1;
				results.push({
					clientTxId: item.clientTxId,
					status: "ACCEPTED",
					serverId: res.saleId,
					receiptNo: res.receiptNo,
					stockWarning: res.stockWarning,
				});
			}
		} catch (err) {
			failedCount += 1;
			results.push({
				clientTxId: item.clientTxId,
				status: "FAILED",
				error: err instanceof Error ? err.message : "Gagal sinkronisasi item",
			});
		}
	}

	await withDb(async (db) => {
		await db
			.insert(offlineSyncBatches)
			.values({
				storeId: session.storeId,
				batchClientId: req.batchClientId,
				deviceId: req.deviceId,
				userId: session.userId,
				itemCount: req.items.length,
				acceptedCount,
				duplicateCount,
				warningCount,
				summaryJson: { results },
			})
			.onConflictDoNothing();
	});

	return {
		batchClientId: req.batchClientId,
		acceptedCount,
		duplicateCount,
		warningCount,
		failedCount,
		results,
	};
}
