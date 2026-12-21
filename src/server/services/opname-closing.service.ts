import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { withDb, withDbTransaction } from "#/db";
import {
	accountingPeriods,
	customerReceivables,
	customers,
	keeperAdvances,
	periodClosingDistributions,
	productCategories,
	products,
	productUnits,
	purchases,
	rentAmortizationEntries,
	rentContracts,
	sales,
	shifts,
	spoilageLogs,
	stockMovements,
	stockOpnameLines,
	stockOpnames,
	stores,
	suppliers,
	users,
	wallets,
	walletTransactions,
} from "#/db/schema";
import {
	calculateDistributionAndRollover,
	calculateDualViewReconciliation,
	type DistributionMode,
	type LossPolicy,
	type WalletBalances,
} from "#/domain/closing";
import {
	calculateRentAmortizationForPeriod,
	evaluateContractAlert,
} from "#/domain/contract";
import { isProfitReducingOpex, type WalletCode } from "#/domain/ledger";
import { type JsonValue, toJsonSafe } from "#/domain/money";
import {
	assertCanCancelOpname,
	formatEmergencyOpnameNotes,
	isEmergencyOpnameNotes,
	validateOpnamePostAuthorization,
} from "#/domain/permissions";
import {
	calculateOpnameFromMultiUnits,
	formatQtyMilli,
	type OpnameTierInput,
} from "#/domain/uom";
import type { AuthSession } from "#/server/auth";
import {
	type DbTx,
	getActivePeriodOrThrow,
	getWalletByCodeOrThrow,
	postWalletEntry,
	recordAuditLog,
} from "./shared";

// Module F: Stock Opname (Cycle Count & Full Stock Opname)

export async function listOpnames(storeId: string) {
	return withDb(async (db) => {
		const userList = await db
			.select({
				id: users.id,
				displayName: users.displayName,
				role: users.role,
			})
			.from(users)
			.where(eq(users.storeId, storeId));
		const userMap = new Map(userList.map((u) => [u.id, u]));

		const rows = await db
			.select({
				id: stockOpnames.id,
				opnameMode: stockOpnames.opnameMode,
				status: stockOpnames.status,
				totalTheoreticalValueIdr: stockOpnames.totalTheoreticalValueIdr,
				totalPhysicalValueIdr: stockOpnames.totalPhysicalValueIdr,
				totalVarianceIdr: stockOpnames.totalVarianceIdr,
				startedAt: stockOpnames.startedAt,
				postedAt: stockOpnames.postedAt,
				startedByUserId: stockOpnames.startedByUserId,
				postedByUserId: stockOpnames.postedByUserId,
				notes: stockOpnames.notes,
			})
			.from(stockOpnames)
			.where(eq(stockOpnames.storeId, storeId))
			.orderBy(desc(stockOpnames.startedAt))
			.limit(30);

		return rows.map((r) => {
			const starter = userMap.get(r.startedByUserId);
			const poster = r.postedByUserId
				? userMap.get(r.postedByUserId)
				: undefined;
			return {
				id: r.id,
				opnameMode: r.opnameMode,
				status: r.status,
				totalTheoreticalValueIdr: r.totalTheoreticalValueIdr.toString(),
				totalPhysicalValueIdr: r.totalPhysicalValueIdr.toString(),
				totalVarianceIdr: r.totalVarianceIdr.toString(),
				startedAt: r.startedAt.toISOString(),
				postedAt: r.postedAt ? r.postedAt.toISOString() : null,
				notes: r.notes,
				startedByUserId: r.startedByUserId,
				startedByName: starter?.displayName ?? "Pengguna",
				postedByName: poster?.displayName ?? null,
				postedByRole: poster?.role ?? null,
				isEmergencyPost: isEmergencyOpnameNotes(r.notes),
			};
		});
	});
}

export async function getOpnameDetail(storeId: string, opnameId: string) {
	return withDb(async (db) => {
		const [opname] = await db
			.select()
			.from(stockOpnames)
			.where(
				and(eq(stockOpnames.id, opnameId), eq(stockOpnames.storeId, storeId)),
			)
			.limit(1);
		if (!opname) {
			throw new Error("Sesi opname tidak ditemukan.");
		}

		const actorIds = [
			opname.startedByUserId,
			...(opname.postedByUserId ? [opname.postedByUserId] : []),
		];
		const actorRows = await db
			.select({
				id: users.id,
				displayName: users.displayName,
				role: users.role,
			})
			.from(users)
			.where(inArray(users.id, actorIds));
		const actorMap = new Map(actorRows.map((u) => [u.id, u]));
		const starter = actorMap.get(opname.startedByUserId);
		const poster = opname.postedByUserId
			? actorMap.get(opname.postedByUserId)
			: undefined;

		const lines = await db
			.select({
				id: stockOpnameLines.id,
				productId: stockOpnameLines.productId,
				productName: products.name,
				skuCode: products.skuCode,
				baseUnitName: products.baseUnitName,
				categoryName: productCategories.name,
				theoreticalQtyMilli: stockOpnameLines.theoreticalQtyMilli,
				theoreticalHppPerBaseIdr: stockOpnameLines.theoreticalHppPerBaseIdr,
				theoreticalValueIdr: stockOpnameLines.theoreticalValueIdr,
				physicalTierInputsJson: stockOpnameLines.physicalTierInputsJson,
				physicalQtyMilli: stockOpnameLines.physicalQtyMilli,
				physicalValueIdr: stockOpnameLines.physicalValueIdr,
				varianceQtyMilli: stockOpnameLines.varianceQtyMilli,
				varianceValueIdr: stockOpnameLines.varianceValueIdr,
				isCounted: stockOpnameLines.isCounted,
				notes: stockOpnameLines.notes,
			})
			.from(stockOpnameLines)
			.innerJoin(products, eq(products.id, stockOpnameLines.productId))
			.innerJoin(
				productCategories,
				eq(productCategories.id, products.categoryId),
			)
			.where(eq(stockOpnameLines.opnameId, opname.id))
			.orderBy(asc(productCategories.sortOrder), asc(products.name));

		const productIds = lines.map((l) => l.productId);
		const units =
			productIds.length > 0
				? await db
						.select()
						.from(productUnits)
						.where(inArray(productUnits.productId, productIds))
						.orderBy(desc(productUnits.tierOrder))
				: [];

		const unitsByProduct = new Map<string, typeof units>();
		for (const u of units) {
			if (u.tierOrder > 0 && u.conversionMilli < 1_000n) continue;
			const list = unitsByProduct.get(u.productId) ?? [];
			list.push(u);
			unitsByProduct.set(u.productId, list);
		}

		return {
			id: opname.id,
			opnameMode: opname.opnameMode,
			status: opname.status,
			totalTheoreticalValueIdr: opname.totalTheoreticalValueIdr.toString(),
			totalPhysicalValueIdr: opname.totalPhysicalValueIdr.toString(),
			totalVarianceIdr: opname.totalVarianceIdr.toString(),
			startedAt: opname.startedAt.toISOString(),
			postedAt: opname.postedAt ? opname.postedAt.toISOString() : null,
			startedByUserId: opname.startedByUserId,
			startedByName: starter?.displayName ?? "Pengguna",
			postedByName: poster?.displayName ?? null,
			postedByRole: poster?.role ?? null,
			isEmergencyPost: isEmergencyOpnameNotes(opname.notes),
			notes: opname.notes,
			lines: lines.map((l) => ({
				id: l.id,
				productId: l.productId,
				productName: l.productName,
				skuCode: l.skuCode,
				baseUnitName: l.baseUnitName,
				categoryName: l.categoryName,
				theoreticalQtyMilli: l.theoreticalQtyMilli.toString(),
				theoreticalQtyDisplay: `${formatQtyMilli(l.theoreticalQtyMilli)} ${l.baseUnitName}`,
				theoreticalHppPerBaseIdr: l.theoreticalHppPerBaseIdr.toString(),
				theoreticalValueIdr: l.theoreticalValueIdr.toString(),
				physicalTierInputsJson: l.physicalTierInputsJson as Array<{
					unitId: string;
					unitName: string;
					conversionMilli: string;
					qtyInputMilli: string;
				}>,
				physicalQtyMilli: l.physicalQtyMilli.toString(),
				physicalQtyDisplay: `${formatQtyMilli(l.physicalQtyMilli)} ${l.baseUnitName}`,
				physicalValueIdr: l.physicalValueIdr.toString(),
				varianceQtyMilli: l.varianceQtyMilli.toString(),
				varianceQtyDisplay: `${formatQtyMilli(l.varianceQtyMilli)} ${l.baseUnitName}`,
				varianceValueIdr: l.varianceValueIdr.toString(),
				isCounted: l.isCounted,
				notes: l.notes,
				units: (unitsByProduct.get(l.productId) ?? []).map((u) => ({
					id: u.id,
					tierOrder: u.tierOrder,
					unitName: u.unitName,
					conversionMilli: u.conversionMilli.toString(),
					onHandPackQty: u.onHandPackQty.toString(),
				})),
			})),
		};
	});
}

export async function startOpname(
	session: AuthSession,
	input: {
		opnameMode: "CYCLE_COUNT" | "FULL_OPNAME";
		categoryIds?: string[];
		notes?: string;
	},
) {
	return withDbTransaction(async (tx) => {
		const [active] = await tx
			.select()
			.from(stockOpnames)
			.where(
				and(
					eq(stockOpnames.storeId, session.storeId),
					inArray(stockOpnames.status, ["DRAFT", "IN_PROGRESS"]),
				),
			)
			.limit(1);
		if (active) {
			throw new Error(
				"Masih ada sesi Stock Opname yang belum diposting. Selesaikan atau batalkan dulu.",
			);
		}

		const period = await getActivePeriodOrThrow(tx, session.storeId);

		let filterCatIds: string[] | null = null;
		if (input.opnameMode === "CYCLE_COUNT") {
			if (input.categoryIds && input.categoryIds.length > 0) {
				filterCatIds = input.categoryIds;
			} else {
				const highRiskCats = await tx
					.select()
					.from(productCategories)
					.where(
						and(
							eq(productCategories.storeId, session.storeId),
							eq(productCategories.isHighRiskCycleCount, true),
						),
					);
				filterCatIds = highRiskCats.map((c) => c.id);
			}
		}

		const targetProducts = await tx
			.select()
			.from(products)
			.where(
				filterCatIds && filterCatIds.length > 0
					? and(
							eq(products.storeId, session.storeId),
							eq(products.isActive, true),
							inArray(products.categoryId, filterCatIds),
						)
					: and(
							eq(products.storeId, session.storeId),
							eq(products.isActive, true),
						),
			)
			.orderBy(asc(products.name));

		if (targetProducts.length === 0) {
			throw new Error("Tidak ada produk aktif yang cocok untuk opname.");
		}

		const productIds = targetProducts.map((p) => p.id);
		const allUnits = await tx
			.select()
			.from(productUnits)
			.where(inArray(productUnits.productId, productIds))
			.orderBy(desc(productUnits.tierOrder));

		const unitsByProduct = new Map<string, typeof allUnits>();
		for (const u of allUnits) {
			const arr = unitsByProduct.get(u.productId) ?? [];
			arr.push(u);
			unitsByProduct.set(u.productId, arr);
		}

		let totalTheoreticalValueIdr = 0n;
		for (const p of targetProducts) {
			totalTheoreticalValueIdr += p.stockTotalCostIdr;
		}

		const [opname] = await tx
			.insert(stockOpnames)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				opnameMode: input.opnameMode,
				status: "IN_PROGRESS",
				categoryFilterIds: filterCatIds,
				totalTheoreticalValueIdr,
				totalPhysicalValueIdr: totalTheoreticalValueIdr,
				totalVarianceIdr: 0n,
				startedByUserId: session.userId,
				notes: input.notes?.trim() ?? "",
			})
			.returning();

		for (const prod of targetProducts) {
			const pUnits = (unitsByProduct.get(prod.id) ?? []).filter(
				(u) => u.tierOrder === 0 || u.conversionMilli >= 1_000n,
			);
			const defaultInputs = pUnits.map((u) => ({
				unitId: u.id,
				unitName: u.unitName,
				conversionMilli: u.conversionMilli.toString(),
				qtyInputMilli:
					u.tierOrder === 0
						? u.onHandPackQty.toString()
						: (u.onHandPackQty * 1_000n).toString(),
			}));

			await tx.insert(stockOpnameLines).values({
				opnameId: opname.id,
				productId: prod.id,
				theoreticalQtyMilli: prod.stockQtyMilli,
				theoreticalHppPerBaseIdr: prod.currentHppPerBaseIdr,
				theoreticalValueIdr: prod.stockTotalCostIdr,
				physicalTierInputsJson: defaultInputs,
				physicalQtyMilli: prod.stockQtyMilli,
				physicalValueIdr: prod.stockTotalCostIdr,
				varianceQtyMilli: 0n,
				varianceValueIdr: 0n,
				isCounted: false,
			});
		}

		return { id: opname.id };
	});
}

export async function saveOpnameLine(
	session: AuthSession,
	input: {
		opnameId: string;
		productId: string;
		tierInputs: Array<{ unitId: string; qtyInputMilli: bigint }>;
		notes?: string;
	},
) {
	return withDbTransaction(async (tx) => {
		const [opname] = await tx
			.select()
			.from(stockOpnames)
			.where(
				and(
					eq(stockOpnames.id, input.opnameId),
					eq(stockOpnames.storeId, session.storeId),
					inArray(stockOpnames.status, ["DRAFT", "IN_PROGRESS"]),
				),
			)
			.limit(1);
		if (!opname) {
			throw new Error("Opname tidak ditemukan atau sudah terkunci.");
		}

		const [line] = await tx
			.select()
			.from(stockOpnameLines)
			.where(
				and(
					eq(stockOpnameLines.opnameId, opname.id),
					eq(stockOpnameLines.productId, input.productId),
				),
			)
			.limit(1);
		if (!line) {
			throw new Error("Baris produk opname tidak ditemukan.");
		}

		const tiers = await tx
			.select()
			.from(productUnits)
			.where(eq(productUnits.productId, input.productId))
			.orderBy(asc(productUnits.tierOrder));
		const tierMap = new Map(tiers.map((t) => [t.id, t]));

		const domainInputs: OpnameTierInput[] = input.tierInputs
			.map((ti) => {
				const t = tierMap.get(ti.unitId);
				if (!t) return null;
				return {
					unitId: t.id,
					unitName: t.unitName,
					conversionMilli: t.conversionMilli,
					qtyInputMilli: ti.qtyInputMilli,
				};
			})
			.filter((x): x is OpnameTierInput => x !== null);

		const calc = calculateOpnameFromMultiUnits({
			tiers,
			inputs: domainInputs,
			hppPerBaseIdr: line.theoreticalHppPerBaseIdr,
		});

		const varianceQtyMilli = calc.physicalBaseMilli - line.theoreticalQtyMilli;
		const physicalValueIdr =
			varianceQtyMilli === 0n
				? line.theoreticalValueIdr
				: calc.physicalValueIdr;
		const varianceValueIdr = physicalValueIdr - line.theoreticalValueIdr;

		await tx
			.update(stockOpnameLines)
			.set({
				physicalTierInputsJson: domainInputs.map((d) => ({
					unitId: d.unitId,
					unitName: d.unitName,
					conversionMilli: d.conversionMilli.toString(),
					qtyInputMilli: d.qtyInputMilli.toString(),
				})),
				physicalQtyMilli: calc.physicalBaseMilli,
				physicalValueIdr,
				varianceQtyMilli,
				varianceValueIdr,
				isCounted: true,
				notes: input.notes?.trim() ?? "",
			})
			.where(eq(stockOpnameLines.id, line.id));

		const allLines = await tx
			.select()
			.from(stockOpnameLines)
			.where(eq(stockOpnameLines.opnameId, opname.id));

		let totalTheo = 0n;
		let totalPhys = 0n;
		let totalVar = 0n;
		for (const l of allLines) {
			totalTheo += l.theoreticalValueIdr;
			totalPhys += l.physicalValueIdr;
			totalVar += l.varianceValueIdr;
		}

		await tx
			.update(stockOpnames)
			.set({
				totalTheoreticalValueIdr: totalTheo,
				totalPhysicalValueIdr: totalPhys,
				totalVarianceIdr: totalVar,
			})
			.where(eq(stockOpnames.id, opname.id));

		return {
			lineId: line.id,
			physicalQtyMilli: calc.physicalBaseMilli.toString(),
			physicalValueIdr: physicalValueIdr.toString(),
			varianceQtyMilli: varianceQtyMilli.toString(),
			varianceValueIdr: varianceValueIdr.toString(),
			totalVarianceIdr: totalVar.toString(),
		};
	});
}

export async function postOpname(
	session: AuthSession,
	input: { opnameId: string; emergencyReason?: string },
) {
	const authDecision = validateOpnamePostAuthorization({
		role: session.role,
		emergencyReason: input.emergencyReason,
	});

	return withDbTransaction(async (tx) => {
		const [opname] = await tx
			.select()
			.from(stockOpnames)
			.where(
				and(
					eq(stockOpnames.id, input.opnameId),
					eq(stockOpnames.storeId, session.storeId),
					inArray(stockOpnames.status, ["DRAFT", "IN_PROGRESS"]),
				),
			)
			.limit(1);
		if (!opname) {
			throw new Error("Sesi opname tidak ditemukan atau sudah diposting.");
		}

		const lines = await tx
			.select()
			.from(stockOpnameLines)
			.where(eq(stockOpnameLines.opnameId, opname.id));

		const movementNoteSuffix = authDecision.isEmergencyPost
			? ` [Darurat Penjaga: ${authDecision.cleanedReason}]`
			: authDecision.cleanedReason
				? ` (${authDecision.cleanedReason})`
				: "";

		for (const line of lines) {
			const [prod] = await tx
				.select()
				.from(products)
				.where(eq(products.id, line.productId))
				.limit(1);
			if (!prod) continue;

			const tiers = await tx
				.select()
				.from(productUnits)
				.where(eq(productUnits.productId, prod.id))
				.orderBy(asc(productUnits.tierOrder));

			const storedInputs = (
				line.physicalTierInputsJson as Array<{
					unitId: string;
					unitName: string;
					conversionMilli: string;
					qtyInputMilli: string;
				}>
			).map((x) => ({
				unitId: x.unitId,
				unitName: x.unitName,
				conversionMilli: BigInt(x.conversionMilli),
				qtyInputMilli: BigInt(x.qtyInputMilli),
			}));

			const calc = calculateOpnameFromMultiUnits({
				tiers,
				inputs: storedInputs,
				hppPerBaseIdr: prod.currentHppPerBaseIdr,
			});

			const qtyDelta = calc.physicalBaseMilli - prod.stockQtyMilli;
			const nextTotalCost =
				qtyDelta === 0n ? prod.stockTotalCostIdr : calc.physicalValueIdr;
			const costDelta = nextTotalCost - prod.stockTotalCostIdr;

			await tx
				.update(products)
				.set({
					stockQtyMilli: calc.physicalBaseMilli,
					stockTotalCostIdr: nextTotalCost,
					updatedAt: new Date(),
				})
				.where(eq(products.id, prod.id));

			for (const t of calc.updatedTiers) {
				await tx
					.update(productUnits)
					.set({ onHandPackQty: t.onHandPackQty })
					.where(eq(productUnits.id, t.id));
			}

			if (qtyDelta !== 0n || costDelta !== 0n) {
				await tx.insert(stockMovements).values({
					storeId: session.storeId,
					periodId: opname.periodId,
					productId: prod.id,
					movementType: "OPNAME_ADJUSTMENT",
					qtyMilliDelta: qtyDelta,
					unitCostIdr: prod.currentHppPerBaseIdr,
					totalCostIdr: costDelta,
					stockQtyMilliAfter: calc.physicalBaseMilli,
					stockTotalCostIdrAfter: nextTotalCost,
					tierDetailJson: line.physicalTierInputsJson,
					refType: "STOCK_OPNAME",
					refId: opname.id,
					actorUserId: session.userId,
					notes: `Penyesuaian ${opname.opnameMode === "FULL_OPNAME" ? "Full Opname" : "Cycle Count"}${movementNoteSuffix}`,
				});
			}
		}

		const finalNotes = authDecision.isEmergencyPost
			? formatEmergencyOpnameNotes(opname.notes, authDecision.cleanedReason)
			: authDecision.cleanedReason
				? opname.notes
					? `${opname.notes} | ${authDecision.cleanedReason}`
					: authDecision.cleanedReason
				: opname.notes;

		const [posted] = await tx
			.update(stockOpnames)
			.set({
				status: "POSTED",
				postedByUserId: session.userId,
				postedAt: new Date(),
				notes: finalNotes,
			})
			.where(eq(stockOpnames.id, opname.id))
			.returning();

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: authDecision.isEmergencyPost
				? "STOCK_OPNAME_EMERGENCY"
				: "STOCK_OPNAME",
			entityId: opname.id,
			action: "FINALIZE",
			actorUserId: session.userId,
			reason: authDecision.isEmergencyPost
				? `Posting Opname Darurat oleh Penjaga: ${authDecision.cleanedReason}`
				: authDecision.cleanedReason || "Posting Opname oleh Juragan",
			beforeSnapshot: opname,
			afterSnapshot: posted,
		});

		return {
			id: posted.id,
			totalVarianceIdr: posted.totalVarianceIdr.toString(),
			isEmergencyPost: authDecision.isEmergencyPost,
		};
	});
}

export async function cancelOpname(
	session: AuthSession,
	input: { opnameId: string; reason: string },
) {
	return withDbTransaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(stockOpnames)
			.where(
				and(
					eq(stockOpnames.id, input.opnameId),
					eq(stockOpnames.storeId, session.storeId),
					inArray(stockOpnames.status, ["DRAFT", "IN_PROGRESS"]),
				),
			)
			.limit(1);
		if (!existing) {
			throw new Error("Sesi opname tidak ditemukan atau sudah diposting.");
		}

		const cleanedReason = assertCanCancelOpname({
			role: session.role,
			userId: session.userId,
			startedByUserId: existing.startedByUserId,
			reason: input.reason,
		});

		const [updated] = await tx
			.update(stockOpnames)
			.set({
				status: "CANCELLED",
				notes: existing.notes
					? `${existing.notes} | Dibatalkan: ${cleanedReason}`
					: `Dibatalkan: ${cleanedReason}`,
			})
			.where(eq(stockOpnames.id, existing.id))
			.returning();

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "STOCK_OPNAME",
			entityId: existing.id,
			action: "VOID",
			actorUserId: session.userId,
			reason: cleanedReason,
			beforeSnapshot: existing,
			afterSnapshot: updated,
		});

		return { id: updated.id };
	});
}

// Module G: Period Closing & Profit-Sharing Engine

async function assembleClosingContext(
	tx: DbTx,
	storeId: string,
	options?: { closingDate?: Date; physicalLaciCashIdr?: bigint },
) {
	const period = await getActivePeriodOrThrow(tx, storeId);
	const [store] = await tx
		.select()
		.from(stores)
		.where(eq(stores.id, storeId))
		.limit(1);
	if (!store) {
		throw new Error("Konfigurasi warung tidak ditemukan.");
	}

	const closingDate = options?.closingDate ?? new Date();

	// 1. Blocker Guards
	const openShifts = await tx
		.select()
		.from(shifts)
		.where(and(eq(shifts.storeId, storeId), eq(shifts.status, "OPEN")));

	const pendingTransitoris = await tx
		.select()
		.from(walletTransactions)
		.where(
			and(
				eq(walletTransactions.storeId, storeId),
				eq(walletTransactions.transferStatus, "PENDING_CONFIRMATION"),
			),
		);

	const pendingPurchases = await tx
		.select()
		.from(purchases)
		.where(
			and(
				eq(purchases.storeId, storeId),
				eq(purchases.status, "PENDING_ITEMIZATION"),
			),
		);

	const activeOpnames = await tx
		.select()
		.from(stockOpnames)
		.where(
			and(
				eq(stockOpnames.storeId, storeId),
				inArray(stockOpnames.status, ["DRAFT", "IN_PROGRESS"]),
			),
		);

	const postedFullOpnames = await tx
		.select()
		.from(stockOpnames)
		.where(
			and(
				eq(stockOpnames.storeId, storeId),
				eq(stockOpnames.periodId, period.id),
				eq(stockOpnames.opnameMode, "FULL_OPNAME"),
				eq(stockOpnames.status, "POSTED"),
			),
		);

	// 2. Method 1: POS P&L aggregates
	const periodSales = await tx
		.select()
		.from(sales)
		.where(
			and(
				eq(sales.storeId, storeId),
				eq(sales.periodId, period.id),
				eq(sales.status, "POSTED"),
			),
		);

	let totalSalesIdr = 0n;
	let totalHppIdr = 0n;
	for (const s of periodSales) {
		totalSalesIdr += s.totalIdr;
		totalHppIdr += s.totalHppIdr;
	}

	const periodWalletTxs = await tx
		.select()
		.from(walletTransactions)
		.where(
			and(
				eq(walletTransactions.storeId, storeId),
				eq(walletTransactions.periodId, period.id),
			),
		);

	let totalOpexInclMealIdr = 0n;
	let recordedCashVarianceIdr = 0n;
	for (const wt of periodWalletTxs) {
		if (isProfitReducingOpex(wt.txType)) {
			totalOpexInclMealIdr += -wt.amountSignedIdr;
		}
		if (
			wt.txType === "SHIFT_CASH_VARIANCE" ||
			wt.txType === "CLOSING_CASH_VARIANCE"
		) {
			recordedCashVarianceIdr += wt.amountSignedIdr;
		}
	}

	const periodSpoilages = await tx
		.select()
		.from(spoilageLogs)
		.where(
			and(
				eq(spoilageLogs.storeId, storeId),
				eq(spoilageLogs.periodId, period.id),
				eq(spoilageLogs.status, "POSTED"),
			),
		);
	let totalSpoilageIdr = 0n;
	for (const sp of periodSpoilages) {
		totalSpoilageIdr += sp.hppLossIdr;
	}

	const periodMovements = await tx
		.select()
		.from(stockMovements)
		.where(
			and(
				eq(stockMovements.storeId, storeId),
				eq(stockMovements.periodId, period.id),
			),
		);
	let stockOpnameVarianceIdr = 0n;
	let hppRevaluationIdr = 0n;
	for (const mv of periodMovements) {
		if (mv.movementType === "OPNAME_ADJUSTMENT") {
			stockOpnameVarianceIdr += mv.totalCostIdr;
		} else if (mv.movementType === "HPP_REVALUATION") {
			hppRevaluationIdr += mv.totalCostIdr;
		}
	}

	// Rent amortization for active contracts
	const activeContracts = await tx
		.select()
		.from(rentContracts)
		.where(
			and(
				eq(rentContracts.storeId, storeId),
				eq(rentContracts.status, "ACTIVE"),
			),
		);

	let rentAmortizationIdr = 0n;
	let rentReimbursementToJuraganIdr = 0n;
	const rentAllocations: Array<{
		contractId: string;
		landlordName: string;
		coveredDays: number;
		amortizedIdr: bigint;
		reimbursableToJuraganIdr: bigint;
	}> = [];

	for (const c of activeContracts) {
		const res = calculateRentAmortizationForPeriod(
			{
				totalRentIdr: c.totalRentIdr,
				startDate: new Date(`${c.startDate}T00:00:00Z`),
				endDate: new Date(`${c.endDate}T00:00:00Z`),
				durationMonths: c.durationMonths,
				paidBy: c.paidBy,
				costAllocation: c.costAllocation,
				reminderDaysBefore: c.reminderDaysBefore,
				accumulatedAmortizedIdr: c.accumulatedAmortizedIdr,
			},
			period.startAt,
			closingDate,
		);
		if (res.profitDeductionIdr > 0n) {
			rentAmortizationIdr += res.profitDeductionIdr;
			rentReimbursementToJuraganIdr += res.reimbursableToJuraganIdr;
			rentAllocations.push({
				contractId: c.id,
				landlordName: c.landlordName,
				coveredDays: res.coveredDays,
				amortizedIdr: res.profitDeductionIdr,
				reimbursableToJuraganIdr: res.reimbursableToJuraganIdr,
			});
		}
	}

	// 3. Method 2: Real Net Assets snapshot
	const allProducts = await tx
		.select()
		.from(products)
		.where(eq(products.storeId, storeId));
	let physicalInventoryIdr = 0n;
	for (const p of allProducts) {
		physicalInventoryIdr += p.stockTotalCostIdr;
	}

	let pendingUnitemizedPurchaseIdr = 0n;
	for (const pp of pendingPurchases) {
		pendingUnitemizedPurchaseIdr += pp.unitemizedRemainingIdr;
	}

	const walletRows = await tx
		.select()
		.from(wallets)
		.where(eq(wallets.storeId, storeId));
	const wMap = new Map(walletRows.map((w) => [w.code, w.balanceIdr]));

	const bookLaciIdr = wMap.get("KAS_LACI") ?? 0n;
	const finalPhysicalLaciIdr = options?.physicalLaciCashIdr ?? bookLaciIdr;
	const closingCashDiffIdr = finalPhysicalLaciIdr - bookLaciIdr;
	const totalCashVarianceIdr = recordedCashVarianceIdr + closingCashDiffIdr;

	const physicalWallets: WalletBalances = {
		kasLaciIdr: finalPhysicalLaciIdr,
		rekeningJuraganIdr: wMap.get("REKENING_JURAGAN") ?? 0n,
		celenganIdr: wMap.get("CELENGAN") ?? 0n,
		transitorisIdr: wMap.get("TRANSITORIS") ?? 0n,
	};

	const customerRows = await tx
		.select()
		.from(customers)
		.where(eq(customers.storeId, storeId));
	let goodReceivablesIdr = 0n;
	for (const c of customerRows) {
		goodReceivablesIdr += c.outstandingDebtIdr;
	}

	const badDebtEntries = await tx
		.select()
		.from(customerReceivables)
		.where(
			and(
				eq(customerReceivables.storeId, storeId),
				eq(customerReceivables.periodId, period.id),
				eq(customerReceivables.entryType, "BAD_DEBT_WRITEOFF"),
			),
		);
	let badDebtWriteoffIdr = 0n;
	for (const bd of badDebtEntries) {
		badDebtWriteoffIdr += bd.amountSignedIdr;
	}

	const supplierRows = await tx
		.select()
		.from(suppliers)
		.where(eq(suppliers.storeId, storeId));
	let supplierPayablesIdr = 0n;
	for (const s of supplierRows) {
		supplierPayablesIdr += s.outstandingPayableIdr;
	}

	const keeperRows = await tx
		.select()
		.from(users)
		.where(
			and(
				eq(users.storeId, storeId),
				eq(users.role, "PENJAGA"),
				eq(users.isActive, true),
			),
		)
		.orderBy(asc(users.displayName));

	const advanceRows = await tx
		.select()
		.from(keeperAdvances)
		.where(
			and(
				eq(keeperAdvances.storeId, storeId),
				eq(keeperAdvances.periodId, period.id),
				eq(keeperAdvances.status, "POSTED"),
			),
		);

	const bonByKeeper = new Map<string, bigint>();
	let totalKeeperAdvancesIdr = 0n;
	for (const a of advanceRows) {
		totalKeeperAdvancesIdr += a.amountSignedIdr;
		bonByKeeper.set(
			a.keeperUserId,
			(bonByKeeper.get(a.keeperUserId) ?? 0n) + a.amountSignedIdr,
		);
	}

	const dualView = calculateDualViewReconciliation({
		openingCapitalIdr: period.openingCapitalIdr,
		capitalAdjustmentsIdr: period.capitalAdjustmentsIdr,
		totalSalesIdr,
		totalHppIdr,
		totalOpexInclMealIdr,
		totalSpoilageIdr,
		rentAmortizationIdr,
		hppRevaluationIdr,
		physicalInventoryIdr,
		pendingUnitemizedPurchaseIdr,
		physicalWallets,
		goodReceivablesIdr,
		totalKeeperAdvancesIdr,
		supplierPayablesIdr,
		stockOpnameVarianceIdr,
		cashVarianceIdr: totalCashVarianceIdr,
		badDebtWriteoffIdr,
	});

	const blockers: Array<{
		code: string;
		severity: "BLOCK" | "WARN";
		message: string;
	}> = [];
	if (openShifts.length > 0) {
		blockers.push({
			code: "OPEN_SHIFT",
			severity: "BLOCK",
			message:
				"Masih ada shift kasir yang berstatus OPEN. Tutup shift dulu sebelum tutup buku.",
		});
	}
	if (pendingTransitoris.length > 0) {
		blockers.push({
			code: "PENDING_TRANSITORIS",
			severity: "BLOCK",
			message: `Ada ${pendingTransitoris.length} setoran Transitoris belum dikonfirmasi Juragan.`,
		});
	}
	if (pendingPurchases.length > 0) {
		blockers.push({
			code: "PENDING_PURCHASE_ITEMIZATION",
			severity: "BLOCK",
			message: `Ada ${pendingPurchases.length} nota Kulakan Cepat yang rincian SKU-nya belum dilengkapi.`,
		});
	}
	if (activeOpnames.length > 0) {
		blockers.push({
			code: "ACTIVE_OPNAME",
			severity: "BLOCK",
			message: "Ada sesi Stock Opname yang masih berjalan dan belum diposting.",
		});
	}
	if (postedFullOpnames.length === 0) {
		blockers.push({
			code: "NO_FULL_OPNAME",
			severity: "WARN",
			message:
				"Belum ada Full Stock Opname diposting di periode ini (disarankan Cek Barang menyeluruh sebelum bagi hasil).",
		});
	}

	return {
		store,
		period,
		closingDate,
		blockers,
		hasHardBlocker: blockers.some((b) => b.severity === "BLOCK"),
		totalSalesIdr,
		totalHppIdr,
		totalOpexInclMealIdr,
		totalSpoilageIdr,
		rentAmortizationIdr,
		rentReimbursementToJuraganIdr,
		rentAllocations,
		hppRevaluationIdr,
		physicalInventoryIdr,
		pendingUnitemizedPurchaseIdr,
		bookLaciIdr,
		closingCashDiffIdr,
		physicalWallets,
		goodReceivablesIdr,
		totalKeeperAdvancesIdr,
		supplierPayablesIdr,
		keepers: keeperRows.map((k) => ({
			keeperUserId: k.id,
			keeperName: k.displayName,
			shareWeightBps: k.profitShareWeightBps,
			fixedSalaryIdr: k.fixedSalaryIdr,
			totalBonIdr: bonByKeeper.get(k.id) ?? 0n,
		})),
		dualView,
	};
}

export async function previewClosingPeriod(
	storeId: string,
	params?: {
		closingDateIso?: string;
		physicalLaciCashIdr?: bigint;
		distributionMode?: DistributionMode;
		ownerRatioBps?: number;
		keeperRatioBps?: number;
		lossPolicy?: LossPolicy;
		juraganRealizedWithdrawalIdr?: bigint;
	},
) {
	return withDbTransaction(async (tx) => {
		const ctx = await assembleClosingContext(tx, storeId, {
			closingDate: params?.closingDateIso
				? new Date(params.closingDateIso)
				: new Date(),
			physicalLaciCashIdr: params?.physicalLaciCashIdr,
		});

		const distMode = params?.distributionMode ?? ctx.store.distributionMode;
		const ownerRatioBps = params?.ownerRatioBps ?? ctx.store.ownerRatioBps;
		const keeperRatioBps = params?.keeperRatioBps ?? ctx.store.keeperRatioBps;
		const lossPolicy = params?.lossPolicy ?? ctx.store.lossPolicy;

		// Compute initial distribution with 0 withdrawal to read available cash, then clamp default withdrawal.
		const probe = calculateDistributionAndRollover({
			dualView: ctx.dualView,
			rentReimbursementToJuraganIdr: ctx.rentReimbursementToJuraganIdr,
			distributionMode: distMode,
			ownerRatioBps,
			keeperRatioBps,
			lossPolicy,
			keepers: ctx.keepers,
			juraganRealizedWithdrawalIdr: 0n,
		});

		const defaultWithdrawal =
			probe.juraganEntitlementIdr <= 0n
				? 0n
				: probe.juraganEntitlementIdr > probe.availableCashAfterKeepersIdr
					? probe.availableCashAfterKeepersIdr > 0n
						? probe.availableCashAfterKeepersIdr
						: 0n
					: probe.juraganEntitlementIdr;

		const realizedWithdrawal =
			params?.juraganRealizedWithdrawalIdr ?? defaultWithdrawal;

		const distribution = calculateDistributionAndRollover({
			dualView: ctx.dualView,
			rentReimbursementToJuraganIdr: ctx.rentReimbursementToJuraganIdr,
			distributionMode: distMode,
			ownerRatioBps,
			keeperRatioBps,
			lossPolicy,
			keepers: ctx.keepers,
			juraganRealizedWithdrawalIdr: realizedWithdrawal,
		});

		return toJsonSafe({
			period: {
				id: ctx.period.id,
				periodCode: ctx.period.periodCode,
				periodType: ctx.period.periodType,
				startAt: ctx.period.startAt.toISOString(),
				closingDate: ctx.closingDate.toISOString(),
				openingCapitalIdr: ctx.period.openingCapitalIdr,
				capitalAdjustmentsIdr: ctx.period.capitalAdjustmentsIdr,
			},
			storeDefaults: {
				distributionMode: distMode,
				ownerRatioBps,
				keeperRatioBps,
				lossPolicy,
			},
			blockers: ctx.blockers,
			hasHardBlocker: ctx.hasHardBlocker,
			pnlSummary: {
				totalSalesIdr: ctx.totalSalesIdr,
				totalHppIdr: ctx.totalHppIdr,
				totalOpexInclMealIdr: ctx.totalOpexInclMealIdr,
				totalSpoilageIdr: ctx.totalSpoilageIdr,
				rentAmortizationIdr: ctx.rentAmortizationIdr,
				hppRevaluationIdr: ctx.hppRevaluationIdr,
			},
			assetsSummary: {
				physicalInventoryIdr: ctx.physicalInventoryIdr,
				pendingUnitemizedPurchaseIdr: ctx.pendingUnitemizedPurchaseIdr,
				bookLaciIdr: ctx.bookLaciIdr,
				physicalWallets: ctx.physicalWallets,
				goodReceivablesIdr: ctx.goodReceivablesIdr,
				totalKeeperAdvancesIdr: ctx.totalKeeperAdvancesIdr,
				supplierPayablesIdr: ctx.supplierPayablesIdr,
			},
			rentAllocations: ctx.rentAllocations,
			dualView: ctx.dualView,
			distribution,
		});
	});
}

export async function finalizeClosingPeriod(
	session: AuthSession,
	input: {
		nextPeriodType: "MONTHLY" | "QUARTERLY" | "SEMI_ANNUAL" | "CUSTOM_APLUSAN";
		physicalLaciCashIdr: bigint;
		distributionMode: DistributionMode;
		ownerRatioBps: number;
		keeperRatioBps: number;
		lossPolicy: LossPolicy;
		keeperPayoutWalletCode: WalletCode;
		juraganWithdrawalWalletCode: WalletCode;
		juraganRealizedWithdrawalIdr: bigint;
		keeperWeightOverrides?: Array<{
			keeperUserId: string;
			shareWeightBps: number;
		}>;
	},
) {
	return withDbTransaction(async (tx) => {
		const ctx = await assembleClosingContext(tx, session.storeId, {
			closingDate: new Date(),
			physicalLaciCashIdr: input.physicalLaciCashIdr,
		});

		if (ctx.hasHardBlocker) {
			const msg = ctx.blockers
				.filter((b) => b.severity === "BLOCK")
				.map((b) => b.message)
				.join(" ");
			throw new Error(`Tutup buku diblokir: ${msg}`);
		}

		if (!ctx.dualView.isZeroDiffValid) {
			throw new Error(
				`Invarian Zero-Diff gagal (selisih tak terjelaskan Rp ${ctx.dualView.zeroDiffGapIdr.toString()}).`,
			);
		}

		const weightMap = new Map(
			(input.keeperWeightOverrides ?? []).map((o) => [
				o.keeperUserId,
				o.shareWeightBps,
			]),
		);
		const keepersAdjusted = ctx.keepers.map((k) => ({
			...k,
			shareWeightBps: weightMap.get(k.keeperUserId) ?? k.shareWeightBps,
		}));

		const distribution = calculateDistributionAndRollover({
			dualView: ctx.dualView,
			rentReimbursementToJuraganIdr: ctx.rentReimbursementToJuraganIdr,
			distributionMode: input.distributionMode,
			ownerRatioBps: input.ownerRatioBps,
			keeperRatioBps: input.keeperRatioBps,
			lossPolicy: input.lossPolicy,
			keepers: keepersAdjusted,
			juraganRealizedWithdrawalIdr: input.juraganRealizedWithdrawalIdr,
		});

		if (!distribution.isRolloverBalanced) {
			throw new Error(
				`Invarian Rollover Modal tidak seimbang (selisih Rp ${distribution.rolloverBalanceDiffIdr.toString()}).`,
			);
		}

		if (
			input.juraganRealizedWithdrawalIdr >
			distribution.availableCashAfterKeepersIdr
		) {
			throw new Error(
				"Realisasi penarikan tunai Juragan melebihi kas likuid yang tersedia setelah pembayaran hak penjaga.",
			);
		}

		// 1. Post closing drawer cash variance if final physical count differs from book KAS_LACI.
		if (ctx.closingCashDiffIdr !== 0n) {
			const laci = await getWalletByCodeOrThrow(
				tx,
				session.storeId,
				"KAS_LACI",
			);
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: ctx.period.id,
				walletId: laci.id,
				txType: "CLOSING_CASH_VARIANCE",
				amountSignedIdr: ctx.closingCashDiffIdr,
				refType: "PERIOD_CLOSING",
				refId: ctx.period.id,
				actorUserId: session.userId,
				notes: `Selisih hitung fisik laci saat tutup buku ${ctx.period.periodCode}`,
			});
		}

		// 2. Pay keeper settlements and store immutable distribution lines.
		const keeperWallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.keeperPayoutWalletCode,
		);
		for (const ks of distribution.keeperSettlements) {
			if (ks.netCashPayoutIdr > 0n) {
				await postWalletEntry(tx, {
					storeId: session.storeId,
					periodId: ctx.period.id,
					walletId: keeperWallet.id,
					txType: "CLOSING_KEEPER_PAYOUT",
					amountSignedIdr: -ks.netCashPayoutIdr,
					refType: "PERIOD_CLOSING",
					refId: ctx.period.id,
					actorUserId: session.userId,
					notes: `Pembayaran bagi hasil ${ctx.period.periodCode}: ${ks.keeperName}`,
				});
			}

			await tx.insert(periodClosingDistributions).values({
				storeId: session.storeId,
				periodId: ctx.period.id,
				keeperUserId: ks.keeperUserId,
				distributionMode: input.distributionMode,
				shareWeightBps: ks.shareWeightBps,
				baseSalaryIdr: ks.baseSalaryIdr,
				profitShareIdr: ks.profitShareIdr,
				grossEntitlementIdr: ks.grossEntitlementIdr,
				totalBonIdr: ks.totalBonIdr,
				netCashPayoutIdr: ks.netCashPayoutIdr,
				carryoverDebtIdr: ks.carryoverDebtIdr,
				payoutWalletId: ks.netCashPayoutIdr > 0n ? keeperWallet.id : null,
				paidAt: ks.netCashPayoutIdr > 0n ? new Date() : null,
			});
		}

		// 3. Disburse Juragan's realized cash withdrawal.
		if (input.juraganRealizedWithdrawalIdr > 0n) {
			const juraganWallet = await getWalletByCodeOrThrow(
				tx,
				session.storeId,
				input.juraganWithdrawalWalletCode,
			);
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: ctx.period.id,
				walletId: juraganWallet.id,
				txType: "CLOSING_JURAGAN_WITHDRAWAL",
				amountSignedIdr: -input.juraganRealizedWithdrawalIdr,
				refType: "PERIOD_CLOSING",
				refId: ctx.period.id,
				actorUserId: session.userId,
				notes: `Penarikan bagi hasil Juragan periode ${ctx.period.periodCode}`,
			});
		}

		// 4. Finalize rent amortization allocations.
		for (const ra of ctx.rentAllocations) {
			const [contract] = await tx
				.select()
				.from(rentContracts)
				.where(eq(rentContracts.id, ra.contractId))
				.limit(1);
			if (!contract) continue;

			await tx
				.insert(rentAmortizationEntries)
				.values({
					storeId: session.storeId,
					contractId: ra.contractId,
					periodId: ctx.period.id,
					coveredFrom: ctx.period.startAt.toISOString().slice(0, 10),
					coveredTo: ctx.closingDate.toISOString().slice(0, 10),
					coveredDays: ra.coveredDays,
					amortizedIdr: ra.amortizedIdr,
					reimbursableToJuraganIdr: ra.reimbursableToJuraganIdr,
					isFinalized: true,
				})
				.onConflictDoUpdate({
					target: [
						rentAmortizationEntries.contractId,
						rentAmortizationEntries.periodId,
					],
					set: {
						coveredTo: ctx.closingDate.toISOString().slice(0, 10),
						coveredDays: ra.coveredDays,
						amortizedIdr: ra.amortizedIdr,
						reimbursableToJuraganIdr: ra.reimbursableToJuraganIdr,
						isFinalized: true,
					},
				});

			await tx
				.update(rentContracts)
				.set({
					accumulatedAmortizedIdr:
						contract.accumulatedAmortizedIdr + ra.amortizedIdr,
					updatedAt: new Date(),
				})
				.where(eq(rentContracts.id, contract.id));
		}

		// 5. Read exact post-payout wallet balances for the next period's opening snapshot.
		const nextWallets = await tx
			.select()
			.from(wallets)
			.where(eq(wallets.storeId, session.storeId));
		const nextWalletsJson: Record<string, string> = {};
		for (const w of nextWallets) {
			nextWalletsJson[w.code] = w.balanceIdr.toString();
		}

		const immutableSnapshot = toJsonSafe({
			dualView: ctx.dualView,
			distribution,
			rentAllocations: ctx.rentAllocations,
			nextWallets: nextWalletsJson,
		});

		const now = new Date();
		await tx
			.update(accountingPeriods)
			.set({
				status: "FINALIZED",
				endAt: now,
				totalSalesIdr: ctx.totalSalesIdr,
				totalHppIdr: ctx.totalHppIdr,
				totalOpexIdr: ctx.totalOpexInclMealIdr,
				totalSpoilageIdr: ctx.totalSpoilageIdr,
				rentAmortizationIdr: ctx.rentAmortizationIdr,
				hppRevaluationIdr: ctx.hppRevaluationIdr,
				posNetProfitIdr: ctx.dualView.posNetProfitIdr,
				realNetProfitIdr: ctx.dualView.realNetProfitIdr,
				varianceStockIdr: ctx.dualView.stockVarianceIdr,
				varianceCashIdr: ctx.dualView.cashVarianceIdr,
				varianceBadDebtIdr: ctx.dualView.badDebtWriteoffIdr,
				shrinkageRateBps: ctx.dualView.shrinkageRateBps,
				juraganEntitlementIdr: distribution.juraganEntitlementIdr,
				juraganRealizedWithdrawalIdr: input.juraganRealizedWithdrawalIdr,
				retainedEarningsAdditionIdr: distribution.retainedEarningsAdditionIdr,
				nextOpeningCapitalIdr: distribution.nextOpeningCapitalIdr,
				closingSnapshotJson: immutableSnapshot,
				finalizedByUserId: session.userId,
				finalizedAt: now,
			})
			.where(eq(accountingPeriods.id, ctx.period.id));

		// 6. Automatically open the next period with exact rolled-over opening capital.
		const existingPeriodsCount = (
			await tx
				.select({ id: accountingPeriods.id })
				.from(accountingPeriods)
				.where(eq(accountingPeriods.storeId, session.storeId))
		).length;
		const nextPeriodCode = `${now.getFullYear()}-P${String(existingPeriodsCount + 1).padStart(2, "0")}`;

		const [nextPeriod] = await tx
			.insert(accountingPeriods)
			.values({
				storeId: session.storeId,
				periodCode: nextPeriodCode,
				periodType: input.nextPeriodType,
				startAt: now,
				status: "OPEN",
				openingCapitalIdr: distribution.nextOpeningCapitalIdr,
				openingInventoryIdr: ctx.physicalInventoryIdr,
				openingWalletsJson: nextWalletsJson,
				openingReceivablesIdr: ctx.goodReceivablesIdr,
				openingKeeperCarryoverIdr: distribution.totalKeeperCarryoverDebtIdr,
				openingPayablesIdr: ctx.supplierPayablesIdr,
				capitalAdjustmentsIdr: 0n,
			})
			.returning();

		// Carry forward any uncovered keeper Bon deficit into the new period.
		for (const ks of distribution.keeperSettlements) {
			if (ks.carryoverDebtIdr > 0n) {
				await tx.insert(keeperAdvances).values({
					storeId: session.storeId,
					periodId: nextPeriod.id,
					keeperUserId: ks.keeperUserId,
					advanceType: "CARRYOVER_IN",
					amountSignedIdr: ks.carryoverDebtIdr,
					notes: `Sisa bon terbawa dari periode ${ctx.period.periodCode}`,
					actorUserId: session.userId,
				});
			}
		}

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "ACCOUNTING_PERIOD",
			entityId: ctx.period.id,
			action: "FINALIZE",
			actorUserId: session.userId,
			afterSnapshot: {
				closedPeriodCode: ctx.period.periodCode,
				nextPeriodCode,
				nextOpeningCapitalIdr: distribution.nextOpeningCapitalIdr.toString(),
			},
		});

		return {
			closedPeriodId: ctx.period.id,
			closedPeriodCode: ctx.period.periodCode,
			nextPeriodId: nextPeriod.id,
			nextPeriodCode,
			nextOpeningCapitalIdr: distribution.nextOpeningCapitalIdr.toString(),
		};
	});
}

export async function listClosedPeriods(storeId: string) {
	return withDb(async (db) => {
		const rows = await db
			.select()
			.from(accountingPeriods)
			.where(
				and(
					eq(accountingPeriods.storeId, storeId),
					eq(accountingPeriods.status, "FINALIZED"),
				),
			)
			.orderBy(desc(accountingPeriods.finalizedAt))
			.limit(24);

		return rows.map((p) => ({
			id: p.id,
			periodCode: p.periodCode,
			periodType: p.periodType,
			startAt: p.startAt.toISOString(),
			endAt: p.endAt?.toISOString() ?? null,
			openingCapitalIdr: p.openingCapitalIdr.toString(),
			totalSalesIdr: p.totalSalesIdr?.toString() ?? "0",
			posNetProfitIdr: p.posNetProfitIdr?.toString() ?? "0",
			realNetProfitIdr: p.realNetProfitIdr?.toString() ?? "0",
			shrinkageRateBps: p.shrinkageRateBps ?? 0,
			juraganEntitlementIdr: p.juraganEntitlementIdr?.toString() ?? "0",
			juraganRealizedWithdrawalIdr:
				p.juraganRealizedWithdrawalIdr?.toString() ?? "0",
			retainedEarningsAdditionIdr:
				p.retainedEarningsAdditionIdr?.toString() ?? "0",
			nextOpeningCapitalIdr: p.nextOpeningCapitalIdr?.toString() ?? "0",
			closingSnapshotJson: p.closingSnapshotJson as JsonValue | null,
		}));
	});
}

export async function getExecutiveDashboard(storeId: string) {
	return withDbTransaction(async (tx) => {
		const ctx = await assembleClosingContext(tx, storeId);
		const contracts = await tx
			.select()
			.from(rentContracts)
			.where(
				and(
					eq(rentContracts.storeId, storeId),
					eq(rentContracts.status, "ACTIVE"),
				),
			);

		const contractAlerts = contracts
			.map((c) => ({
				id: c.id,
				landlordName: c.landlordName,
				endDate: c.endDate,
				...evaluateContractAlert({
					startDate: new Date(`${c.startDate}T00:00:00Z`),
					endDate: new Date(`${c.endDate}T00:00:00Z`),
					reminderDaysBefore: c.reminderDaysBefore,
				}),
			}))
			.filter((a) => a.isExpiringSoon || a.isExpired);

		const [openShift] = await tx
			.select({
				id: shifts.id,
				shiftLabel: shifts.shiftLabel,
				openedAt: shifts.openedAt,
				keeperName: users.displayName,
			})
			.from(shifts)
			.innerJoin(users, eq(users.id, shifts.keeperUserId))
			.where(and(eq(shifts.storeId, storeId), eq(shifts.status, "OPEN")))
			.limit(1);

		const lowStockRows = await tx
			.select({
				id: products.id,
				name: products.name,
				baseUnitName: products.baseUnitName,
				stockQtyMilli: products.stockQtyMilli,
				minStockMilli: products.minStockMilli,
			})
			.from(products)
			.where(and(eq(products.storeId, storeId), eq(products.isActive, true)));

		const lowStockProducts = lowStockRows
			.filter((p) => p.stockQtyMilli <= p.minStockMilli)
			.slice(0, 8)
			.map((p) => ({
				id: p.id,
				name: p.name,
				stockDisplay: `${formatQtyMilli(p.stockQtyMilli)} ${p.baseUnitName}`,
				minDisplay: `${formatQtyMilli(p.minStockMilli)} ${p.baseUnitName}`,
			}));

		const postedOpnames = await tx
			.select({
				id: stockOpnames.id,
				postedAt: stockOpnames.postedAt,
				totalVarianceIdr: stockOpnames.totalVarianceIdr,
				notes: stockOpnames.notes,
				actorName: users.displayName,
			})
			.from(stockOpnames)
			.innerJoin(users, eq(users.id, stockOpnames.postedByUserId))
			.where(
				and(
					eq(stockOpnames.storeId, storeId),
					eq(stockOpnames.periodId, ctx.period.id),
					eq(stockOpnames.status, "POSTED"),
				),
			)
			.orderBy(desc(stockOpnames.postedAt))
			.limit(10);

		const emergencyOpnames = postedOpnames
			.filter((o) => isEmergencyOpnameNotes(o.notes))
			.map((o) => ({
				id: o.id,
				postedAt: o.postedAt?.toISOString() ?? null,
				totalVarianceIdr: o.totalVarianceIdr.toString(),
				actorName: o.actorName,
				notes: o.notes,
			}));

		return toJsonSafe({
			storeName: ctx.store.name,
			periodCode: ctx.period.periodCode,
			periodStartAt: ctx.period.startAt.toISOString(),
			openingCapitalIdr: ctx.period.openingCapitalIdr,
			wallets: ctx.physicalWallets,
			totalLiquidWalletsIdr: ctx.dualView.totalLiquidWalletsIdr,
			physicalInventoryIdr: ctx.physicalInventoryIdr,
			pendingUnitemizedPurchaseIdr: ctx.pendingUnitemizedPurchaseIdr,
			goodReceivablesIdr: ctx.goodReceivablesIdr,
			totalKeeperAdvancesIdr: ctx.totalKeeperAdvancesIdr,
			supplierPayablesIdr: ctx.supplierPayablesIdr,
			totalSalesIdr: ctx.totalSalesIdr,
			posNetProfitIdr: ctx.dualView.posNetProfitIdr,
			realNetProfitIdr: ctx.dualView.realNetProfitIdr,
			isZeroDiffValid: ctx.dualView.isZeroDiffValid,
			shrinkageRateBps: ctx.dualView.shrinkageRateBps,
			blockers: ctx.blockers,
			contractAlerts,
			emergencyOpnames,
			openShift: openShift
				? {
						id: openShift.id,
						shiftLabel: openShift.shiftLabel,
						openedAt: openShift.openedAt.toISOString(),
						keeperName: openShift.keeperName,
					}
				: null,
			lowStockProducts,
		});
	});
}
