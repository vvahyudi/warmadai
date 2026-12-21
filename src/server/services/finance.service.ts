import { and, asc, desc, eq, ne } from "drizzle-orm";
import { withDb, withDbTransaction } from "#/db";
import {
	accountingPeriods,
	auditLogs,
	customerReceivables,
	customers,
	keeperAdvances,
	products,
	productUnits,
	purchaseItems,
	purchases,
	receiptAttachments,
	rentContracts,
	shifts,
	spoilageLogs,
	stockMovements,
	stores,
	supplierPayables,
	suppliers,
	users,
	wallets,
	walletTransactions,
} from "#/db/schema";
import {
	calculateMonthlyRentIdr,
	evaluateContractAlert,
} from "#/domain/contract";
import { calculateDeductionCost, calculateRestockHpp } from "#/domain/hpp";
import {
	type ExpenseCategory,
	validateTransferPair,
	type WalletCode,
} from "#/domain/ledger";
import { assertCanPaySupplierFromWallet } from "#/domain/permissions";
import {
	addStockToTiers,
	deductStockWithAutoBreak,
	formatQtyMilli,
	toBaseMilli,
} from "#/domain/uom";
import { type AuthSession, hashPin } from "#/server/auth";
import {
	generateDocNo,
	getActivePeriodOrThrow,
	getWalletByCodeOrThrow,
	getWalletByIdOrThrow,
	postWalletEntry,
	recordAuditLog,
} from "./shared";

export async function getWalletsAndLedger(
	storeId: string,
	walletCode?: WalletCode,
) {
	return withDb(async (db) => {
		const walletList = await db
			.select()
			.from(wallets)
			.where(eq(wallets.storeId, storeId))
			.orderBy(asc(wallets.code));

		const walletById = new Map(walletList.map((w) => [w.id, w]));
		const selectedWallet = walletCode
			? walletList.find((w) => w.code === walletCode)
			: undefined;

		const txs = await db
			.select({
				id: walletTransactions.id,
				walletId: walletTransactions.walletId,
				txType: walletTransactions.txType,
				amountSignedIdr: walletTransactions.amountSignedIdr,
				balanceAfterIdr: walletTransactions.balanceAfterIdr,
				transferStatus: walletTransactions.transferStatus,
				transferGroupId: walletTransactions.transferGroupId,
				expenseCategory: walletTransactions.expenseCategory,
				notes: walletTransactions.notes,
				occurredAt: walletTransactions.occurredAt,
				actorName: users.displayName,
			})
			.from(walletTransactions)
			.innerJoin(users, eq(users.id, walletTransactions.actorUserId))
			.where(
				selectedWallet
					? and(
							eq(walletTransactions.storeId, storeId),
							eq(walletTransactions.walletId, selectedWallet.id),
						)
					: eq(walletTransactions.storeId, storeId),
			)
			.orderBy(desc(walletTransactions.occurredAt))
			.limit(120);

		const pendingTransitoris = txs.filter(
			(t) =>
				t.transferStatus === "PENDING_CONFIRMATION" &&
				walletById.get(t.walletId)?.code === "TRANSITORIS" &&
				t.amountSignedIdr > 0n,
		);

		return {
			wallets: walletList.map((w) => ({
				id: w.id,
				code: w.code,
				name: w.name,
				balanceIdr: w.balanceIdr.toString(),
			})),
			pendingTransitoris: pendingTransitoris.map((t) => ({
				id: t.id,
				amountIdr: t.amountSignedIdr.toString(),
				notes: t.notes,
				actorName: t.actorName,
				occurredAt: t.occurredAt.toISOString(),
			})),
			transactions: txs.map((t) => ({
				id: t.id,
				walletCode: walletById.get(t.walletId)?.code ?? "KAS_LACI",
				walletName: walletById.get(t.walletId)?.name ?? "Dompet",
				txType: t.txType,
				amountSignedIdr: t.amountSignedIdr.toString(),
				balanceAfterIdr: t.balanceAfterIdr.toString(),
				transferStatus: t.transferStatus,
				expenseCategory: t.expenseCategory,
				notes: t.notes,
				actorName: t.actorName,
				occurredAt: t.occurredAt.toISOString(),
			})),
		};
	});
}

export async function createInternalTransfer(
	session: AuthSession,
	input: {
		fromWalletCode: WalletCode;
		toWalletCode: WalletCode;
		amountIdr: bigint;
		notes?: string;
	},
) {
	validateTransferPair(
		input.fromWalletCode,
		input.toWalletCode,
		input.amountIdr,
	);

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		const fromWallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.fromWalletCode,
		);
		const toWallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.toWalletCode,
		);

		const transferGroupId = crypto.randomUUID();
		const isPendingTransitoris = input.toWalletCode === "TRANSITORIS";
		const noteText =
			input.notes?.trim() ||
			`Mutasi internal ${fromWallet.name} ke ${toWallet.name}`;

		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: openShift?.id ?? null,
			walletId: fromWallet.id,
			transferGroupId,
			txType: "INTERNAL_TRANSFER_OUT",
			amountSignedIdr: -input.amountIdr,
			transferStatus: "CONFIRMED",
			refType: "INTERNAL_TRANSFER",
			refId: transferGroupId,
			actorUserId: session.userId,
			notes: noteText,
		});

		const { entry: inEntry } = await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: openShift?.id ?? null,
			walletId: toWallet.id,
			transferGroupId,
			txType: "INTERNAL_TRANSFER_IN",
			amountSignedIdr: input.amountIdr,
			transferStatus: isPendingTransitoris
				? "PENDING_CONFIRMATION"
				: "CONFIRMED",
			refType: "INTERNAL_TRANSFER",
			refId: transferGroupId,
			actorUserId: session.userId,
			notes: noteText,
		});

		return { transferGroupId, entryId: inEntry.id };
	});
}

export async function confirmTransitorisTransfer(
	session: AuthSession,
	input: {
		transactionId: string;
		targetWalletCode?: WalletCode;
		notes?: string;
	},
) {
	return withDbTransaction(async (tx) => {
		// Atomic claim prevents double confirmation under concurrent requests.
		const [claimed] = await tx
			.update(walletTransactions)
			.set({
				transferStatus: "CONFIRMED",
				confirmedByUserId: session.userId,
				confirmedAt: new Date(),
			})
			.where(
				and(
					eq(walletTransactions.id, input.transactionId),
					eq(walletTransactions.storeId, session.storeId),
					eq(walletTransactions.transferStatus, "PENDING_CONFIRMATION"),
				),
			)
			.returning();

		if (!claimed) {
			throw new Error(
				"Setoran transitoris tidak ditemukan atau sudah dikonfirmasi.",
			);
		}

		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const transitoris = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			"TRANSITORIS",
		);
		const targetCode = input.targetWalletCode ?? "REKENING_JURAGAN";
		if (targetCode === "TRANSITORIS") {
			throw new Error("Dompet tujuan konfirmasi harus selain Transitoris.");
		}
		const targetWallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			targetCode,
		);
		const transferGroupId = crypto.randomUUID();
		const noteText =
			input.notes?.trim() ||
			`Konfirmasi setoran diterima di ${targetWallet.name}`;

		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			walletId: transitoris.id,
			transferGroupId,
			txType: "INTERNAL_TRANSFER_OUT",
			amountSignedIdr: -claimed.amountSignedIdr,
			refType: "CONFIRM_TRANSITORIS",
			refId: claimed.id,
			actorUserId: session.userId,
			notes: noteText,
		});

		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			walletId: targetWallet.id,
			transferGroupId,
			txType: "INTERNAL_TRANSFER_IN",
			amountSignedIdr: claimed.amountSignedIdr,
			refType: "CONFIRM_TRANSITORIS",
			refId: claimed.id,
			actorUserId: session.userId,
			notes: noteText,
		});

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "WALLET_TRANSACTION",
			entityId: claimed.id,
			action: "CONFIRM_TRANSFER",
			actorUserId: session.userId,
			afterSnapshot: {
				targetCode,
				amountIdr: claimed.amountSignedIdr.toString(),
			},
		});

		return { confirmedId: claimed.id };
	});
}

export async function recordOperationalExpense(
	session: AuthSession,
	input: {
		walletCode: WalletCode;
		expenseCategory: ExpenseCategory;
		amountIdr: bigint;
		notes: string;
	},
) {
	if (input.amountIdr <= 0n) {
		throw new Error("Nominal biaya operasional harus lebih dari 0.");
	}
	if (input.walletCode === "TRANSITORIS") {
		throw new Error(
			"Biaya operasional tidak dapat diambil dari akun Transitoris.",
		);
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		const wallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.walletCode,
		);
		const txType =
			input.expenseCategory === "UANG_MAKAN"
				? "MEAL_ALLOWANCE"
				: "OPERATIONAL_EXPENSE";

		const { entry } = await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: openShift?.id ?? null,
			walletId: wallet.id,
			txType,
			amountSignedIdr: -input.amountIdr,
			expenseCategory: input.expenseCategory,
			refType: txType,
			actorUserId: session.userId,
			notes: input.notes.trim() || "Biaya operasional",
		});

		return { id: entry.id };
	});
}

export async function recordCapitalAdjustment(
	session: AuthSession,
	input: {
		direction: "INJECTION" | "WITHDRAWAL";
		walletCode: WalletCode;
		amountIdr: bigint;
		notes: string;
	},
) {
	if (input.amountIdr <= 0n) {
		throw new Error("Nominal penyesuaian modal harus lebih dari 0.");
	}
	if (input.walletCode === "TRANSITORIS") {
		throw new Error("Penyesuaian modal tidak bisa melalui akun Transitoris.");
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const wallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.walletCode,
		);
		const signed =
			input.direction === "INJECTION" ? input.amountIdr : -input.amountIdr;

		const { entry } = await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			walletId: wallet.id,
			txType:
				input.direction === "INJECTION"
					? "CAPITAL_INJECTION"
					: "CAPITAL_WITHDRAWAL",
			amountSignedIdr: signed,
			refType: "CAPITAL_ADJUSTMENT",
			refId: period.id,
			actorUserId: session.userId,
			notes: input.notes.trim() || "Penyesuaian modal kerja Juragan",
		});

		await tx
			.update(accountingPeriods)
			.set({ capitalAdjustmentsIdr: period.capitalAdjustmentsIdr + signed })
			.where(eq(accountingPeriods.id, period.id));

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "ACCOUNTING_PERIOD",
			entityId: period.id,
			action: "UPDATE",
			actorUserId: session.userId,
			reason: input.notes.trim(),
			afterSnapshot: {
				direction: input.direction,
				signedAmountIdr: signed.toString(),
			},
		});

		return { id: entry.id };
	});
}

export async function listPurchasesAndSpoilage(storeId: string) {
	return withDb(async (db) => {
		const purchaseRows = await db
			.select({
				id: purchases.id,
				invoiceNo: purchases.invoiceNo,
				paymentType: purchases.paymentType,
				walletId: purchases.walletId,
				supplierId: purchases.supplierId,
				supplierName: suppliers.name,
				totalInvoiceIdr: purchases.totalInvoiceIdr,
				itemizedTotalIdr: purchases.itemizedTotalIdr,
				extraFeeOpexIdr: purchases.extraFeeOpexIdr,
				unitemizedRemainingIdr: purchases.unitemizedRemainingIdr,
				status: purchases.status,
				dueDate: purchases.dueDate,
				notes: purchases.notes,
				purchasedAt: purchases.purchasedAt,
				actorName: users.displayName,
				receiptUrl: receiptAttachments.publicUrl,
			})
			.from(purchases)
			.innerJoin(users, eq(users.id, purchases.actorUserId))
			.leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
			.leftJoin(
				receiptAttachments,
				eq(receiptAttachments.id, purchases.receiptAttachmentId),
			)
			.where(eq(purchases.storeId, storeId))
			.orderBy(desc(purchases.purchasedAt))
			.limit(80);

		const spoilageRows = await db
			.select({
				id: spoilageLogs.id,
				productId: spoilageLogs.productId,
				productName: products.name,
				baseUnitName: products.baseUnitName,
				qtyBaseMilli: spoilageLogs.qtyBaseMilli,
				hppLossIdr: spoilageLogs.hppLossIdr,
				reason: spoilageLogs.reason,
				notes: spoilageLogs.notes,
				status: spoilageLogs.status,
				occurredAt: spoilageLogs.occurredAt,
				actorName: users.displayName,
				photoUrl: receiptAttachments.publicUrl,
			})
			.from(spoilageLogs)
			.innerJoin(products, eq(products.id, spoilageLogs.productId))
			.innerJoin(users, eq(users.id, spoilageLogs.actorUserId))
			.leftJoin(
				receiptAttachments,
				eq(receiptAttachments.id, spoilageLogs.attachmentId),
			)
			.where(eq(spoilageLogs.storeId, storeId))
			.orderBy(desc(spoilageLogs.occurredAt))
			.limit(80);

		return {
			purchases: purchaseRows.map((p) => ({
				id: p.id,
				invoiceNo: p.invoiceNo,
				paymentType: p.paymentType,
				supplierId: p.supplierId,
				supplierName: p.supplierName ?? "Belanja Grosir Umum",
				totalInvoiceIdr: p.totalInvoiceIdr.toString(),
				itemizedTotalIdr: p.itemizedTotalIdr.toString(),
				extraFeeOpexIdr: p.extraFeeOpexIdr.toString(),
				unitemizedRemainingIdr: p.unitemizedRemainingIdr.toString(),
				status: p.status,
				dueDate: p.dueDate,
				notes: p.notes,
				purchasedAt: p.purchasedAt.toISOString(),
				actorName: p.actorName,
				receiptUrl: p.receiptUrl,
			})),
			spoilages: spoilageRows.map((s) => ({
				id: s.id,
				productId: s.productId,
				productName: s.productName,
				qtyDisplay: `${formatQtyMilli(s.qtyBaseMilli)} ${s.baseUnitName}`,
				hppLossIdr: s.hppLossIdr.toString(),
				reason: s.reason,
				notes: s.notes,
				status: s.status,
				occurredAt: s.occurredAt.toISOString(),
				actorName: s.actorName,
				photoUrl: s.photoUrl,
			})),
		};
	});
}

export async function createQuickPurchase(
	session: AuthSession,
	input: {
		invoiceNo?: string;
		supplierId?: string | null;
		paymentType: "CASH_WALLET" | "CREDIT_SUPPLIER";
		walletCode?: WalletCode;
		totalInvoiceIdr: bigint;
		dueDate?: string | null;
		receiptDataUrl?: string | null;
		notes?: string;
	},
) {
	if (input.totalInvoiceIdr <= 0n) {
		throw new Error("Total nota kulakan harus lebih dari 0.");
	}
	if (input.paymentType === "CREDIT_SUPPLIER" && !input.supplierId) {
		throw new Error("Pilih supplier untuk belanja kulakan bertempo (utang).");
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		let attachmentId: string | null = null;
		if (input.receiptDataUrl?.startsWith("data:image/")) {
			const [att] = await tx
				.insert(receiptAttachments)
				.values({
					storeId: session.storeId,
					storageKey: `receipt/${session.storeId}/${crypto.randomUUID()}`,
					publicUrl: input.receiptDataUrl,
					mimeType: "image/webp",
					sizeBytes: input.receiptDataUrl.length,
					uploadedByUserId: session.userId,
				})
				.returning();
			attachmentId = att.id;
		}

		let walletId: string | null = null;
		if (input.paymentType === "CASH_WALLET") {
			const w = await getWalletByCodeOrThrow(
				tx,
				session.storeId,
				input.walletCode ?? "KAS_LACI",
			);
			walletId = w.id;
		}

		const invoiceNo = input.invoiceNo?.trim() || generateDocNo("KLK");
		const [created] = await tx
			.insert(purchases)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				shiftId: openShift?.id ?? null,
				supplierId: input.supplierId ?? null,
				invoiceNo,
				paymentType: input.paymentType,
				walletId,
				totalInvoiceIdr: input.totalInvoiceIdr,
				itemizedTotalIdr: 0n,
				extraFeeOpexIdr: 0n,
				unitemizedRemainingIdr: input.totalInvoiceIdr,
				status: "PENDING_ITEMIZATION",
				receiptAttachmentId: attachmentId,
				dueDate: input.dueDate ?? null,
				actorUserId: session.userId,
				notes: input.notes?.trim() ?? "",
			})
			.returning();

		if (input.paymentType === "CASH_WALLET" && walletId) {
			await postWalletEntry(tx, {
				storeId: session.storeId,
				periodId: period.id,
				shiftId: openShift?.id ?? null,
				walletId,
				txType: "RESTOCK_CASH_OUT",
				amountSignedIdr: -input.totalInvoiceIdr,
				refType: "PURCHASE",
				refId: created.id,
				actorUserId: session.userId,
				notes: `Kulakan cepat ${invoiceNo}`,
			});
		} else if (input.supplierId) {
			const [sup] = await tx
				.select()
				.from(suppliers)
				.where(
					and(
						eq(suppliers.id, input.supplierId),
						eq(suppliers.storeId, session.storeId),
					),
				)
				.limit(1);
			if (!sup) {
				throw new Error("Supplier tidak ditemukan.");
			}
			const nextPayable = sup.outstandingPayableIdr + input.totalInvoiceIdr;
			await tx
				.update(suppliers)
				.set({ outstandingPayableIdr: nextPayable, updatedAt: new Date() })
				.where(eq(suppliers.id, sup.id));

			await tx.insert(supplierPayables).values({
				storeId: session.storeId,
				periodId: period.id,
				supplierId: sup.id,
				purchaseId: created.id,
				entryType: "PURCHASE_CREDIT",
				amountSignedIdr: input.totalInvoiceIdr,
				balanceAfterIdr: nextPayable,
				dueDate: input.dueDate ?? null,
				actorUserId: session.userId,
				notes: `Kulakan tempo ${invoiceNo}`,
			});
		}

		return { id: created.id, invoiceNo };
	});
}

export async function itemizePurchase(
	session: AuthSession,
	input: {
		purchaseId: string;
		extraFeeOpexIdr: bigint;
		items: Array<{
			productId: string;
			productUnitId: string;
			qtyUnitMilli: bigint;
			lineTotalIdr: bigint;
		}>;
	},
) {
	if (input.items.length === 0) {
		throw new Error(
			"Minimal 1 item SKU harus dimasukkan saat merinci kulakan.",
		);
	}
	if (input.extraFeeOpexIdr < 0n) {
		throw new Error("Ongkir/biaya tambahan tidak boleh negatif.");
	}

	return withDbTransaction(async (tx) => {
		const [purchase] = await tx
			.select()
			.from(purchases)
			.where(
				and(
					eq(purchases.id, input.purchaseId),
					eq(purchases.storeId, session.storeId),
				),
			)
			.limit(1);

		if (!purchase) {
			throw new Error("Nota kulakan tidak ditemukan.");
		}
		if (purchase.status !== "PENDING_ITEMIZATION") {
			throw new Error(
				"Nota kulakan ini sudah selesai dirinci atau dibatalkan.",
			);
		}

		const [store] = await tx
			.select()
			.from(stores)
			.where(eq(stores.id, session.storeId))
			.limit(1);
		const hppMethod = store?.hppMethod ?? "MOVING_AVERAGE";

		const itemsSumIdr = input.items.reduce((s, i) => s + i.lineTotalIdr, 0n);
		const newItemizedTotal = purchase.itemizedTotalIdr + itemsSumIdr;
		const newExtraFee = purchase.extraFeeOpexIdr + input.extraFeeOpexIdr;
		const remaining = purchase.totalInvoiceIdr - newItemizedTotal - newExtraFee;

		if (remaining < 0n) {
			throw new Error(
				`Total rincian SKU + ongkir (${(newItemizedTotal + newExtraFee).toString()}) melebihi total nota (${purchase.totalInvoiceIdr.toString()}).`,
			);
		}

		for (const line of input.items) {
			const [prod] = await tx
				.select()
				.from(products)
				.where(
					and(
						eq(products.id, line.productId),
						eq(products.storeId, session.storeId),
					),
				)
				.limit(1);
			if (!prod) {
				throw new Error("Produk rincian kulakan tidak ditemukan.");
			}
			const tiers = await tx
				.select()
				.from(productUnits)
				.where(eq(productUnits.productId, prod.id))
				.orderBy(asc(productUnits.tierOrder));
			const unit = tiers.find((u) => u.id === line.productUnitId);
			if (!unit) {
				throw new Error(`Satuan untuk ${prod.name} tidak ditemukan.`);
			}

			const addedBaseMilli = toBaseMilli(
				line.qtyUnitMilli,
				unit.conversionMilli,
			);
			const unitBuyPriceIdr =
				line.qtyUnitMilli > 0n
					? (line.lineTotalIdr * 1_000n) / line.qtyUnitMilli
					: 0n;

			const added = addStockToTiers({
				tiers,
				unitId: unit.id,
				qtyUnitMilli: line.qtyUnitMilli,
			});

			const hppCalc = calculateRestockHpp({
				hppMethod,
				oldQtyBaseMilli: prod.stockQtyMilli,
				oldTotalCostIdr: prod.stockTotalCostIdr,
				addedQtyBaseMilli: addedBaseMilli,
				purchaseTotalCostIdr: line.lineTotalIdr,
			});

			await tx.insert(purchaseItems).values({
				purchaseId: purchase.id,
				productId: prod.id,
				productUnitId: unit.id,
				qtyUnitMilli: line.qtyUnitMilli,
				qtyBaseMilli: addedBaseMilli,
				unitBuyPriceIdr,
				lineTotalIdr: line.lineTotalIdr,
			});

			await tx
				.update(products)
				.set({
					stockQtyMilli: hppCalc.newQtyBaseMilli,
					stockTotalCostIdr: hppCalc.newTotalCostIdr,
					currentHppPerBaseIdr: hppCalc.newHppPerBaseIdr,
					lastPurchaseCostPerBaseIdr: hppCalc.lastPurchaseCostPerBaseIdr,
					updatedAt: new Date(),
				})
				.where(eq(products.id, prod.id));

			for (const t of added.updatedTiers) {
				await tx
					.update(productUnits)
					.set({ onHandPackQty: t.onHandPackQty })
					.where(eq(productUnits.id, t.id));
			}

			if (hppCalc.revaluationDeltaIdr !== 0n) {
				await tx.insert(stockMovements).values({
					storeId: session.storeId,
					periodId: purchase.periodId,
					productId: prod.id,
					movementType: "HPP_REVALUATION",
					qtyMilliDelta: 0n,
					unitCostIdr: hppCalc.newHppPerBaseIdr,
					totalCostIdr: hppCalc.revaluationDeltaIdr,
					stockQtyMilliAfter: prod.stockQtyMilli,
					stockTotalCostIdrAfter:
						prod.stockTotalCostIdr + hppCalc.revaluationDeltaIdr,
					refType: "PURCHASE_REVAL",
					refId: purchase.id,
					actorUserId: session.userId,
					notes: `Revaluasi HPP harga kulakan terakhir (${purchase.invoiceNo})`,
				});
			}

			await tx.insert(stockMovements).values({
				storeId: session.storeId,
				periodId: purchase.periodId,
				productId: prod.id,
				movementType: "RESTOCK",
				qtyMilliDelta: addedBaseMilli,
				unitCostIdr: hppCalc.lastPurchaseCostPerBaseIdr,
				totalCostIdr: line.lineTotalIdr,
				stockQtyMilliAfter: hppCalc.newQtyBaseMilli,
				stockTotalCostIdrAfter: hppCalc.newTotalCostIdr,
				refType: "PURCHASE",
				refId: purchase.id,
				actorUserId: session.userId,
				notes: `Kulakan ${purchase.invoiceNo}`,
			});
		}

		// If extra shipping/parking fee was separated from the invoice, reclassify it into opex without touching wallet balance again.
		if (input.extraFeeOpexIdr > 0n) {
			const wallet = purchase.walletId
				? await getWalletByIdOrThrow(tx, session.storeId, purchase.walletId)
				: await getWalletByCodeOrThrow(tx, session.storeId, "KAS_LACI");

			await tx.insert(walletTransactions).values({
				storeId: session.storeId,
				periodId: purchase.periodId,
				shiftId: purchase.shiftId,
				walletId: wallet.id,
				txType: "OPERATIONAL_EXPENSE",
				amountSignedIdr: -input.extraFeeOpexIdr,
				balanceAfterIdr: wallet.balanceIdr,
				expenseCategory: "ONGKIR_KULAKAN",
				refType: "PURCHASE_EXTRA_FEE",
				refId: purchase.id,
				actorUserId: session.userId,
				notes: `Biaya ongkir/parkir dari nota ${purchase.invoiceNo}`,
			});
		}

		const nextStatus = remaining === 0n ? "ITEMIZED" : "PENDING_ITEMIZATION";
		await tx
			.update(purchases)
			.set({
				itemizedTotalIdr: newItemizedTotal,
				extraFeeOpexIdr: newExtraFee,
				unitemizedRemainingIdr: remaining,
				status: nextStatus,
			})
			.where(eq(purchases.id, purchase.id));

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "PURCHASE_ITEMIZE",
			entityId: purchase.id,
			action: "UPDATE",
			actorUserId: session.userId,
			reason: `Rinci SKU nota ${purchase.invoiceNo} (${input.items.length} baris, status ${nextStatus})`,
			afterSnapshot: {
				invoiceNo: purchase.invoiceNo,
				itemCount: input.items.length,
				itemsSumIdr: itemsSumIdr.toString(),
				extraFeeOpexIdr: input.extraFeeOpexIdr.toString(),
				remainingIdr: remaining.toString(),
				status: nextStatus,
			},
		});

		return {
			id: purchase.id,
			status: nextStatus,
			unitemizedRemainingIdr: remaining.toString(),
		};
	});
}

export async function recordSpoilage(
	session: AuthSession,
	input: {
		productId: string;
		productUnitId: string;
		qtyUnitMilli: bigint;
		reason: "PECAH" | "KADALUARSA" | "SUSUT_ALAMI" | "BOCOR" | "LAINNYA";
		photoDataUrl?: string | null;
		notes?: string;
	},
) {
	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		const [prod] = await tx
			.select()
			.from(products)
			.where(
				and(
					eq(products.id, input.productId),
					eq(products.storeId, session.storeId),
				),
			)
			.limit(1);
		if (!prod) {
			throw new Error("Produk tidak ditemukan.");
		}

		const tiers = await tx
			.select()
			.from(productUnits)
			.where(eq(productUnits.productId, prod.id))
			.orderBy(asc(productUnits.tierOrder));
		const unit = tiers.find((u) => u.id === input.productUnitId);
		if (!unit) {
			throw new Error("Satuan produk tidak valid.");
		}

		const qtyBaseMilli = toBaseMilli(input.qtyUnitMilli, unit.conversionMilli);
		const deduction = deductStockWithAutoBreak({
			tiers,
			unitId: unit.id,
			qtyUnitMilli: input.qtyUnitMilli,
			allowNegativeStock: false,
		});
		const hppCalc = calculateDeductionCost({
			currentQtyBaseMilli: prod.stockQtyMilli,
			currentTotalCostIdr: prod.stockTotalCostIdr,
			currentHppPerBaseIdr: prod.currentHppPerBaseIdr,
			deductQtyBaseMilli: qtyBaseMilli,
		});

		let attachmentId: string | null = null;
		if (input.photoDataUrl?.startsWith("data:image/")) {
			const [att] = await tx
				.insert(receiptAttachments)
				.values({
					storeId: session.storeId,
					storageKey: `spoilage/${session.storeId}/${crypto.randomUUID()}`,
					publicUrl: input.photoDataUrl,
					mimeType: "image/webp",
					sizeBytes: input.photoDataUrl.length,
					uploadedByUserId: session.userId,
				})
				.returning();
			attachmentId = att.id;
		}

		const [created] = await tx
			.insert(spoilageLogs)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				shiftId: openShift?.id ?? null,
				productId: prod.id,
				productUnitId: unit.id,
				qtyUnitMilli: input.qtyUnitMilli,
				qtyBaseMilli,
				hppLossIdr: hppCalc.deductedCostIdr,
				reason: input.reason,
				attachmentId,
				notes: input.notes?.trim() ?? "",
				actorUserId: session.userId,
			})
			.returning();

		await tx
			.update(products)
			.set({
				stockQtyMilli: hppCalc.newQtyBaseMilli,
				stockTotalCostIdr: hppCalc.newTotalCostIdr,
				currentHppPerBaseIdr: hppCalc.newHppPerBaseIdr,
				updatedAt: new Date(),
			})
			.where(eq(products.id, prod.id));

		for (const t of deduction.updatedTiers) {
			await tx
				.update(productUnits)
				.set({ onHandPackQty: t.onHandPackQty })
				.where(eq(productUnits.id, t.id));
		}

		await tx.insert(stockMovements).values({
			storeId: session.storeId,
			periodId: period.id,
			productId: prod.id,
			movementType: "SPOILAGE",
			qtyMilliDelta: -qtyBaseMilli,
			unitCostIdr: prod.currentHppPerBaseIdr,
			totalCostIdr: -hppCalc.deductedCostIdr,
			stockQtyMilliAfter: hppCalc.newQtyBaseMilli,
			stockTotalCostIdrAfter: hppCalc.newTotalCostIdr,
			refType: "SPOILAGE",
			refId: created.id,
			actorUserId: session.userId,
			notes: `Spoilage (${input.reason}): ${input.notes?.trim() || "-"}`,
		});

		return { id: created.id, hppLossIdr: hppCalc.deductedCostIdr.toString() };
	});
}

// Module D: Customers (Kasbon), Keeper Advances (Bon/Prive), & Suppliers

export async function getDebtsAndAdvancesOverview(storeId: string) {
	return withDb(async (db) => {
		const period = await withDbTransaction((tx) =>
			getActivePeriodOrThrow(tx, storeId),
		);

		const customerList = await db
			.select()
			.from(customers)
			.where(and(eq(customers.storeId, storeId), eq(customers.isActive, true)))
			.orderBy(desc(customers.outstandingDebtIdr), asc(customers.name));

		const receivableHistory = await db
			.select({
				id: customerReceivables.id,
				customerId: customerReceivables.customerId,
				customerName: customers.name,
				entryType: customerReceivables.entryType,
				amountSignedIdr: customerReceivables.amountSignedIdr,
				balanceAfterIdr: customerReceivables.balanceAfterIdr,
				notes: customerReceivables.notes,
				occurredAt: customerReceivables.occurredAt,
				actorName: users.displayName,
			})
			.from(customerReceivables)
			.innerJoin(customers, eq(customers.id, customerReceivables.customerId))
			.innerJoin(users, eq(users.id, customerReceivables.actorUserId))
			.where(eq(customerReceivables.storeId, storeId))
			.orderBy(desc(customerReceivables.occurredAt))
			.limit(80);

		const keepers = await db
			.select({
				id: users.id,
				displayName: users.displayName,
				username: users.username,
				role: users.role,
			})
			.from(users)
			.where(
				and(
					eq(users.storeId, storeId),
					eq(users.role, "PENJAGA"),
					eq(users.isActive, true),
				),
			)
			.orderBy(asc(users.displayName));

		const advances = await db
			.select({
				id: keeperAdvances.id,
				keeperUserId: keeperAdvances.keeperUserId,
				keeperName: users.displayName,
				advanceType: keeperAdvances.advanceType,
				productId: keeperAdvances.productId,
				productName: products.name,
				qtyBaseMilli: keeperAdvances.qtyBaseMilli,
				amountSignedIdr: keeperAdvances.amountSignedIdr,
				status: keeperAdvances.status,
				notes: keeperAdvances.notes,
				occurredAt: keeperAdvances.occurredAt,
			})
			.from(keeperAdvances)
			.innerJoin(users, eq(users.id, keeperAdvances.keeperUserId))
			.leftJoin(products, eq(products.id, keeperAdvances.productId))
			.where(
				and(
					eq(keeperAdvances.storeId, storeId),
					eq(keeperAdvances.periodId, period.id),
				),
			)
			.orderBy(desc(keeperAdvances.occurredAt))
			.limit(100);

		const bonByKeeper = new Map<string, bigint>();
		for (const a of advances) {
			if (a.status !== "POSTED") continue;
			bonByKeeper.set(
				a.keeperUserId,
				(bonByKeeper.get(a.keeperUserId) ?? 0n) + a.amountSignedIdr,
			);
		}

		const supplierList = await db
			.select()
			.from(suppliers)
			.where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)))
			.orderBy(desc(suppliers.outstandingPayableIdr), asc(suppliers.name));

		const payableHistory = await db
			.select({
				id: supplierPayables.id,
				supplierId: supplierPayables.supplierId,
				supplierName: suppliers.name,
				entryType: supplierPayables.entryType,
				amountSignedIdr: supplierPayables.amountSignedIdr,
				balanceAfterIdr: supplierPayables.balanceAfterIdr,
				dueDate: supplierPayables.dueDate,
				notes: supplierPayables.notes,
				occurredAt: supplierPayables.occurredAt,
				actorName: users.displayName,
			})
			.from(supplierPayables)
			.innerJoin(suppliers, eq(suppliers.id, supplierPayables.supplierId))
			.innerJoin(users, eq(users.id, supplierPayables.actorUserId))
			.where(eq(supplierPayables.storeId, storeId))
			.orderBy(desc(supplierPayables.occurredAt))
			.limit(80);

		return {
			activePeriodCode: period.periodCode,
			customers: customerList.map((c) => ({
				id: c.id,
				name: c.name,
				phone: c.phone,
				addressNote: c.addressNote,
				isSubscriber: c.isSubscriber,
				creditLimitIdr: c.creditLimitIdr?.toString() ?? null,
				outstandingDebtIdr: c.outstandingDebtIdr.toString(),
				collectibilityStatus: c.collectibilityStatus,
			})),
			receivableHistory: receivableHistory.map((r) => ({
				...r,
				amountSignedIdr: r.amountSignedIdr.toString(),
				balanceAfterIdr: r.balanceAfterIdr.toString(),
				occurredAt: r.occurredAt.toISOString(),
			})),
			keepers: keepers.map((k) => ({
				id: k.id,
				displayName: k.displayName,
				username: k.username,
				totalBonPeriodIdr: (bonByKeeper.get(k.id) ?? 0n).toString(),
			})),
			keeperAdvances: advances.map((a) => ({
				id: a.id,
				keeperUserId: a.keeperUserId,
				keeperName: a.keeperName,
				advanceType: a.advanceType,
				productName: a.productName,
				qtyDisplay: a.qtyBaseMilli ? formatQtyMilli(a.qtyBaseMilli) : null,
				amountSignedIdr: a.amountSignedIdr.toString(),
				status: a.status,
				notes: a.notes,
				occurredAt: a.occurredAt.toISOString(),
			})),
			suppliers: supplierList.map((s) => ({
				id: s.id,
				name: s.name,
				salesRepName: s.salesRepName,
				phone: s.phone,
				defaultTermDays: s.defaultTermDays,
				outstandingPayableIdr: s.outstandingPayableIdr.toString(),
			})),
			payableHistory: payableHistory.map((p) => ({
				...p,
				amountSignedIdr: p.amountSignedIdr.toString(),
				balanceAfterIdr: p.balanceAfterIdr.toString(),
				occurredAt: p.occurredAt.toISOString(),
			})),
		};
	});
}

export async function upsertCustomer(
	session: AuthSession,
	input: {
		id?: string;
		name: string;
		phone?: string;
		addressNote?: string;
		isSubscriber: boolean;
		creditLimitIdr?: bigint | null;
	},
) {
	return withDbTransaction(async (tx) => {
		if (input.id) {
			const [updated] = await tx
				.update(customers)
				.set({
					name: input.name.trim(),
					phone: input.phone?.trim() ?? "",
					addressNote: input.addressNote?.trim() ?? "",
					isSubscriber: input.isSubscriber,
					creditLimitIdr: input.creditLimitIdr ?? null,
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(customers.id, input.id),
						eq(customers.storeId, session.storeId),
					),
				)
				.returning();
			return { id: updated.id };
		}
		const [created] = await tx
			.insert(customers)
			.values({
				storeId: session.storeId,
				name: input.name.trim(),
				phone: input.phone?.trim() ?? "",
				addressNote: input.addressNote?.trim() ?? "",
				isSubscriber: input.isSubscriber,
				creditLimitIdr: input.creditLimitIdr ?? null,
			})
			.returning();
		return { id: created.id };
	});
}

export async function payCustomerKasbon(
	session: AuthSession,
	input: {
		customerId: string;
		amountIdr: bigint;
		walletCode: WalletCode;
		notes?: string;
	},
) {
	if (input.amountIdr <= 0n) {
		throw new Error("Nominal cicilan kasbon harus lebih dari 0.");
	}
	if (input.walletCode === "TRANSITORIS") {
		throw new Error("Pembayaran kasbon tidak dapat langsung ke Transitoris.");
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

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
			throw new Error("Pelanggan tidak ditemukan.");
		}
		if (input.amountIdr > cust.outstandingDebtIdr) {
			throw new Error("Pembayaran melebihi sisa kasbon pelanggan.");
		}

		const wallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.walletCode,
		);
		const nextDebt = cust.outstandingDebtIdr - input.amountIdr;

		await tx
			.update(customers)
			.set({
				outstandingDebtIdr: nextDebt,
				collectibilityStatus:
					nextDebt === 0n ? "LANCAR" : cust.collectibilityStatus,
				updatedAt: new Date(),
			})
			.where(eq(customers.id, cust.id));

		const [rec] = await tx
			.insert(customerReceivables)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				shiftId: openShift?.id ?? null,
				customerId: cust.id,
				entryType: "PAYMENT_INSTALLMENT",
				amountSignedIdr: -input.amountIdr,
				balanceAfterIdr: nextDebt,
				walletId: wallet.id,
				actorUserId: session.userId,
				notes: input.notes?.trim() || `Bayar kasbon ${cust.name}`,
			})
			.returning();

		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: openShift?.id ?? null,
			walletId: wallet.id,
			txType: "KASBON_PAYMENT_IN",
			amountSignedIdr: input.amountIdr,
			refType: "CUSTOMER_RECEIVABLE",
			refId: rec.id,
			actorUserId: session.userId,
			notes: `Pelunasan kasbon ${cust.name}`,
		});

		return { id: rec.id, remainingDebtIdr: nextDebt.toString() };
	});
}

export async function writeOffCustomerBadDebt(
	session: AuthSession,
	input: { customerId: string; amountIdr?: bigint; reason: string },
) {
	if (input.reason.trim().length < 3) {
		throw new Error("Alasan hapus buku kasbon macet wajib diisi.");
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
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
		if (!cust || cust.outstandingDebtIdr <= 0n) {
			throw new Error(
				"Pelanggan tidak memiliki saldo kasbon untuk dihapus buku.",
			);
		}

		const writeOffAmount =
			input.amountIdr && input.amountIdr > 0n
				? input.amountIdr
				: cust.outstandingDebtIdr;
		if (writeOffAmount > cust.outstandingDebtIdr) {
			throw new Error("Nominal hapus buku melebihi sisa kasbon.");
		}

		const nextDebt = cust.outstandingDebtIdr - writeOffAmount;
		await tx
			.update(customers)
			.set({
				outstandingDebtIdr: nextDebt,
				collectibilityStatus: "MACET",
				updatedAt: new Date(),
			})
			.where(eq(customers.id, cust.id));

		const [entry] = await tx
			.insert(customerReceivables)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				customerId: cust.id,
				entryType: "BAD_DEBT_WRITEOFF",
				amountSignedIdr: -writeOffAmount,
				balanceAfterIdr: nextDebt,
				actorUserId: session.userId,
				notes: `Hapus buku macet: ${input.reason.trim()}`,
			})
			.returning();

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "CUSTOMER_RECEIVABLE",
			entityId: entry.id,
			action: "UPDATE",
			actorUserId: session.userId,
			reason: input.reason.trim(),
			afterSnapshot: {
				customerName: cust.name,
				writeOffAmountIdr: writeOffAmount.toString(),
			},
		});

		return { id: entry.id, writeOffAmountIdr: writeOffAmount.toString() };
	});
}

export async function recordKeeperAdvanceCash(
	session: AuthSession,
	input: {
		keeperUserId: string;
		walletCode: WalletCode;
		amountIdr: bigint;
		notes?: string;
	},
) {
	if (input.amountIdr <= 0n) {
		throw new Error("Nominal bon tunai penjaga harus lebih dari 0.");
	}
	if (input.walletCode === "TRANSITORIS") {
		throw new Error("Bon tunai penjaga tidak dapat diambil dari Transitoris.");
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		const wallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.walletCode,
		);

		const [adv] = await tx
			.insert(keeperAdvances)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				shiftId: openShift?.id ?? null,
				keeperUserId: input.keeperUserId,
				advanceType: "CASH_DRAW",
				walletId: wallet.id,
				amountSignedIdr: input.amountIdr,
				notes: input.notes?.trim() || "Bon tunai penjaga",
				actorUserId: session.userId,
			})
			.returning();

		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: openShift?.id ?? null,
			walletId: wallet.id,
			txType: "KEEPER_ADVANCE_CASH_OUT",
			amountSignedIdr: -input.amountIdr,
			refType: "KEEPER_ADVANCE",
			refId: adv.id,
			actorUserId: session.userId,
			notes: `Bon/prive tunai penjaga: ${input.notes?.trim() || "-"}`,
		});

		return { id: adv.id };
	});
}

// Hard Rule: Keeper taking store merchandise is booked strictly at HPP cost, never retail price.
export async function recordKeeperAdvanceGoods(
	session: AuthSession,
	input: {
		keeperUserId: string;
		productId: string;
		productUnitId: string;
		qtyUnitMilli: bigint;
		notes?: string;
	},
) {
	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		const [prod] = await tx
			.select()
			.from(products)
			.where(
				and(
					eq(products.id, input.productId),
					eq(products.storeId, session.storeId),
				),
			)
			.limit(1);
		if (!prod) {
			throw new Error("Produk tidak ditemukan.");
		}

		const tiers = await tx
			.select()
			.from(productUnits)
			.where(eq(productUnits.productId, prod.id))
			.orderBy(asc(productUnits.tierOrder));
		const unit = tiers.find((u) => u.id === input.productUnitId);
		if (!unit) {
			throw new Error("Satuan produk tidak valid.");
		}

		const qtyBaseMilli = toBaseMilli(input.qtyUnitMilli, unit.conversionMilli);
		const deduction = deductStockWithAutoBreak({
			tiers,
			unitId: unit.id,
			qtyUnitMilli: input.qtyUnitMilli,
			allowNegativeStock: false,
		});
		const hppCalc = calculateDeductionCost({
			currentQtyBaseMilli: prod.stockQtyMilli,
			currentTotalCostIdr: prod.stockTotalCostIdr,
			currentHppPerBaseIdr: prod.currentHppPerBaseIdr,
			deductQtyBaseMilli: qtyBaseMilli,
		});

		const [adv] = await tx
			.insert(keeperAdvances)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				shiftId: openShift?.id ?? null,
				keeperUserId: input.keeperUserId,
				advanceType: "GOODS_HPP",
				productId: prod.id,
				productUnitId: unit.id,
				qtyBaseMilli,
				amountSignedIdr: hppCalc.deductedCostIdr,
				notes:
					input.notes?.trim() ||
					`Ambil barang (${prod.name}, dihitung HPP bukan harga jual)`,
				actorUserId: session.userId,
			})
			.returning();

		await tx
			.update(products)
			.set({
				stockQtyMilli: hppCalc.newQtyBaseMilli,
				stockTotalCostIdr: hppCalc.newTotalCostIdr,
				currentHppPerBaseIdr: hppCalc.newHppPerBaseIdr,
				updatedAt: new Date(),
			})
			.where(eq(products.id, prod.id));

		for (const t of deduction.updatedTiers) {
			await tx
				.update(productUnits)
				.set({ onHandPackQty: t.onHandPackQty })
				.where(eq(productUnits.id, t.id));
		}

		await tx.insert(stockMovements).values({
			storeId: session.storeId,
			periodId: period.id,
			productId: prod.id,
			movementType: "KEEPER_ADVANCE_GOODS",
			qtyMilliDelta: -qtyBaseMilli,
			unitCostIdr: prod.currentHppPerBaseIdr,
			totalCostIdr: -hppCalc.deductedCostIdr,
			stockQtyMilliAfter: hppCalc.newQtyBaseMilli,
			stockTotalCostIdrAfter: hppCalc.newTotalCostIdr,
			refType: "KEEPER_ADVANCE",
			refId: adv.id,
			actorUserId: session.userId,
			notes: `Bon barang penjaga (HPP): ${prod.name}`,
		});

		return { id: adv.id, hppChargedIdr: hppCalc.deductedCostIdr.toString() };
	});
}

export async function upsertSupplier(
	session: AuthSession,
	input: {
		id?: string;
		name: string;
		salesRepName?: string;
		phone?: string;
		defaultTermDays: number;
	},
) {
	return withDbTransaction(async (tx) => {
		if (input.id) {
			const [updated] = await tx
				.update(suppliers)
				.set({
					name: input.name.trim(),
					salesRepName: input.salesRepName?.trim() ?? "",
					phone: input.phone?.trim() ?? "",
					defaultTermDays: input.defaultTermDays,
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(suppliers.id, input.id),
						eq(suppliers.storeId, session.storeId),
					),
				)
				.returning();
			await recordAuditLog(tx, {
				storeId: session.storeId,
				entityType: "SUPPLIER",
				entityId: updated.id,
				action: "UPDATE",
				actorUserId: session.userId,
				afterSnapshot: updated,
			});
			return { id: updated.id };
		}
		const [created] = await tx
			.insert(suppliers)
			.values({
				storeId: session.storeId,
				name: input.name.trim(),
				salesRepName: input.salesRepName?.trim() ?? "",
				phone: input.phone?.trim() ?? "",
				defaultTermDays: input.defaultTermDays,
			})
			.returning();
		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "SUPPLIER",
			entityId: created.id,
			action: "CREATE",
			actorUserId: session.userId,
			afterSnapshot: created,
		});
		return { id: created.id };
	});
}

export async function paySupplierDebt(
	session: AuthSession,
	input: {
		supplierId: string;
		walletCode: WalletCode;
		amountIdr: bigint;
		notes?: string;
	},
) {
	if (input.amountIdr <= 0n) {
		throw new Error("Nominal pelunasan utang supplier harus lebih dari 0.");
	}
	assertCanPaySupplierFromWallet(session.role, input.walletCode);

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);
		const [openShift] = await tx
			.select()
			.from(shifts)
			.where(
				and(eq(shifts.storeId, session.storeId), eq(shifts.status, "OPEN")),
			)
			.limit(1);

		const [sup] = await tx
			.select()
			.from(suppliers)
			.where(
				and(
					eq(suppliers.id, input.supplierId),
					eq(suppliers.storeId, session.storeId),
				),
			)
			.limit(1);
		if (!sup) {
			throw new Error("Supplier tidak ditemukan.");
		}
		if (input.amountIdr > sup.outstandingPayableIdr) {
			throw new Error("Nominal pelunasan melebihi sisa utang supplier.");
		}

		const wallet = await getWalletByCodeOrThrow(
			tx,
			session.storeId,
			input.walletCode,
		);
		const nextPayable = sup.outstandingPayableIdr - input.amountIdr;

		await tx
			.update(suppliers)
			.set({ outstandingPayableIdr: nextPayable, updatedAt: new Date() })
			.where(eq(suppliers.id, sup.id));

		const [entry] = await tx
			.insert(supplierPayables)
			.values({
				storeId: session.storeId,
				periodId: period.id,
				supplierId: sup.id,
				entryType: "PAYMENT_INSTALLMENT",
				amountSignedIdr: -input.amountIdr,
				balanceAfterIdr: nextPayable,
				walletId: wallet.id,
				actorUserId: session.userId,
				notes: input.notes?.trim() || `Bayar utang ${sup.name}`,
			})
			.returning();

		await postWalletEntry(tx, {
			storeId: session.storeId,
			periodId: period.id,
			shiftId: openShift?.id ?? null,
			walletId: wallet.id,
			txType: "SUPPLIER_PAYMENT_OUT",
			amountSignedIdr: -input.amountIdr,
			refType: "SUPPLIER_PAYABLE",
			refId: entry.id,
			actorUserId: session.userId,
			notes: `Pelunasan utang supplier ${sup.name}`,
		});

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "SUPPLIER_PAYMENT",
			entityId: entry.id,
			action: "CREATE",
			actorUserId: session.userId,
			reason: `Bayar utang ${sup.name} dari ${input.walletCode}${input.notes?.trim() ? `: ${input.notes.trim()}` : ""}`,
			afterSnapshot: {
				supplierId: sup.id,
				supplierName: sup.name,
				walletCode: input.walletCode,
				amountIdr: input.amountIdr.toString(),
				remainingPayableIdr: nextPayable.toString(),
			},
		});

		return { id: entry.id, remainingPayableIdr: nextPayable.toString() };
	});
}

// Module E: Rent Contracts

export async function listRentContracts(storeId: string) {
	return withDb(async (db) => {
		const rows = await db
			.select()
			.from(rentContracts)
			.where(eq(rentContracts.storeId, storeId))
			.orderBy(desc(rentContracts.startDate));

		const today = new Date();
		return rows.map((c) => {
			const alert = evaluateContractAlert(
				{
					startDate: new Date(`${c.startDate}T00:00:00Z`),
					endDate: new Date(`${c.endDate}T00:00:00Z`),
					reminderDaysBefore: c.reminderDaysBefore,
				},
				today,
			);
			return {
				id: c.id,
				landlordName: c.landlordName,
				propertyNote: c.propertyNote,
				totalRentIdr: c.totalRentIdr.toString(),
				startDate: c.startDate,
				endDate: c.endDate,
				durationMonths: c.durationMonths,
				monthlyAmortizationIdr: c.monthlyAmortizationIdr.toString(),
				paidBy: c.paidBy,
				costAllocation: c.costAllocation,
				reminderDaysBefore: c.reminderDaysBefore,
				accumulatedAmortizedIdr: c.accumulatedAmortizedIdr.toString(),
				status: c.status,
				alert,
			};
		});
	});
}

export async function upsertRentContract(
	session: AuthSession,
	input: {
		id?: string;
		landlordName: string;
		propertyNote?: string;
		totalRentIdr: bigint;
		startDate: string;
		endDate: string;
		durationMonths: number;
		paidBy: "JURAGAN" | "STORE_WALLET";
		costAllocation: "SHARED_PROFIT_DEDUCTION" | "OWNER_FULL";
		reminderDaysBefore: number;
		status?: "ACTIVE" | "EXPIRED" | "TERMINATED";
	},
) {
	const monthlyAmortizationIdr = calculateMonthlyRentIdr(
		input.totalRentIdr,
		input.durationMonths,
	);

	return withDbTransaction(async (tx) => {
		if (input.id) {
			const [updated] = await tx
				.update(rentContracts)
				.set({
					landlordName: input.landlordName.trim(),
					propertyNote: input.propertyNote?.trim() ?? "",
					totalRentIdr: input.totalRentIdr,
					startDate: input.startDate,
					endDate: input.endDate,
					durationMonths: input.durationMonths,
					monthlyAmortizationIdr,
					paidBy: input.paidBy,
					costAllocation: input.costAllocation,
					reminderDaysBefore: input.reminderDaysBefore,
					status: input.status ?? "ACTIVE",
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(rentContracts.id, input.id),
						eq(rentContracts.storeId, session.storeId),
					),
				)
				.returning();
			return { id: updated.id };
		}

		const [created] = await tx
			.insert(rentContracts)
			.values({
				storeId: session.storeId,
				landlordName: input.landlordName.trim(),
				propertyNote: input.propertyNote?.trim() ?? "",
				totalRentIdr: input.totalRentIdr,
				startDate: input.startDate,
				endDate: input.endDate,
				durationMonths: input.durationMonths,
				monthlyAmortizationIdr,
				paidBy: input.paidBy,
				costAllocation: input.costAllocation,
				reminderDaysBefore: input.reminderDaysBefore,
			})
			.returning();
		return { id: created.id };
	});
}

// Store Settings & Users Management

export async function getSettingsAndUsers(storeId: string) {
	return withDb(async (db) => {
		const [store] = await db
			.select()
			.from(stores)
			.where(eq(stores.id, storeId))
			.limit(1);
		const userRows = await db
			.select({
				id: users.id,
				username: users.username,
				displayName: users.displayName,
				role: users.role,
				profitShareWeightBps: users.profitShareWeightBps,
				fixedSalaryIdr: users.fixedSalaryIdr,
				isActive: users.isActive,
			})
			.from(users)
			.where(eq(users.storeId, storeId))
			.orderBy(asc(users.role), asc(users.displayName));

		return {
			store: store
				? {
						id: store.id,
						name: store.name,
						address: store.address,
						phone: store.phone,
						hppMethod: store.hppMethod,
						defaultClosingCycle: store.defaultClosingCycle,
						distributionMode: store.distributionMode,
						ownerRatioBps: store.ownerRatioBps,
						keeperRatioBps: store.keeperRatioBps,
						dailyMealAllowanceIdr: store.dailyMealAllowanceIdr.toString(),
						lossPolicy: store.lossPolicy,
					}
				: null,
			users: userRows.map((u) => ({
				...u,
				fixedSalaryIdr: u.fixedSalaryIdr.toString(),
			})),
		};
	});
}

export async function updateStoreSettings(
	session: AuthSession,
	input: {
		name: string;
		address: string;
		phone: string;
		hppMethod: "MOVING_AVERAGE" | "LAST_PURCHASE_PRICE";
		defaultClosingCycle:
			| "MONTHLY"
			| "QUARTERLY"
			| "SEMI_ANNUAL"
			| "CUSTOM_APLUSAN";
		distributionMode: "PROFIT_SHARE" | "FIXED_SALARY" | "HYBRID";
		ownerRatioBps: number;
		keeperRatioBps: number;
		dailyMealAllowanceIdr: bigint;
		lossPolicy: "OWNER_ABSORBS" | "SHARE_LOSS";
	},
) {
	if (input.ownerRatioBps + input.keeperRatioBps !== 10_000) {
		throw new Error("Total rasio Juragan + Penjaga harus tepat 100%.");
	}

	return withDbTransaction(async (tx) => {
		const [before] = await tx
			.select()
			.from(stores)
			.where(eq(stores.id, session.storeId))
			.limit(1);

		const [updated] = await tx
			.update(stores)
			.set({
				name: input.name.trim(),
				address: input.address.trim(),
				phone: input.phone.trim(),
				hppMethod: input.hppMethod,
				defaultClosingCycle: input.defaultClosingCycle,
				distributionMode: input.distributionMode,
				ownerRatioBps: input.ownerRatioBps,
				keeperRatioBps: input.keeperRatioBps,
				dailyMealAllowanceIdr: input.dailyMealAllowanceIdr,
				lossPolicy: input.lossPolicy,
				updatedAt: new Date(),
			})
			.where(eq(stores.id, session.storeId))
			.returning();

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "STORE",
			entityId: session.storeId,
			action: "CONFIG_CHANGE",
			actorUserId: session.userId,
			beforeSnapshot: before,
			afterSnapshot: updated,
		});

		return { id: updated.id };
	});
}

export async function upsertUserAccount(
	session: AuthSession,
	input: {
		id?: string;
		username: string;
		displayName: string;
		role: "JURAGAN" | "PENJAGA";
		pin?: string;
		profitShareWeightBps: number;
		fixedSalaryIdr: bigint;
		isActive: boolean;
	},
) {
	return withDbTransaction(async (tx) => {
		if (input.id) {
			const [existing] = await tx
				.select()
				.from(users)
				.where(and(eq(users.id, input.id), eq(users.storeId, session.storeId)))
				.limit(1);
			if (!existing) {
				throw new Error("Akun pengguna tidak ditemukan.");
			}
			// Prevent Juragan from locking themselves out as the last active Juragan.
			if (
				existing.role === "JURAGAN" &&
				(!input.isActive || input.role !== "JURAGAN")
			) {
				const otherJuragan = await tx
					.select()
					.from(users)
					.where(
						and(
							eq(users.storeId, session.storeId),
							eq(users.role, "JURAGAN"),
							eq(users.isActive, true),
							ne(users.id, existing.id),
						),
					);
				if (otherJuragan.length === 0) {
					throw new Error("Minimal 1 akun Juragan harus tetap aktif.");
				}
			}

			let pinUpdate: Partial<typeof users.$inferInsert> = {};
			if (input.pin && /^\d{6}$/.test(input.pin)) {
				const hashed = await hashPin(input.pin);
				pinUpdate = {
					pinHash: hashed.hashHex,
					pinSalt: hashed.saltHex,
					pinVersion: existing.pinVersion + 1,
				};
			}

			const [updated] = await tx
				.update(users)
				.set({
					username: input.username.trim().toLowerCase(),
					displayName: input.displayName.trim(),
					role: input.role,
					profitShareWeightBps: input.profitShareWeightBps,
					fixedSalaryIdr: input.fixedSalaryIdr,
					isActive: input.isActive,
					updatedAt: new Date(),
					...pinUpdate,
				})
				.where(eq(users.id, existing.id))
				.returning();
			return { id: updated.id };
		}

		if (!input.pin || !/^\d{6}$/.test(input.pin)) {
			throw new Error("PIN baru wajib tepat 6 digit angka.");
		}
		const hashed = await hashPin(input.pin);
		const [created] = await tx
			.insert(users)
			.values({
				storeId: session.storeId,
				username: input.username.trim().toLowerCase(),
				displayName: input.displayName.trim(),
				role: input.role,
				pinHash: hashed.hashHex,
				pinSalt: hashed.saltHex,
				profitShareWeightBps: input.profitShareWeightBps,
				fixedSalaryIdr: input.fixedSalaryIdr,
				isActive: input.isActive,
			})
			.returning();
		return { id: created.id };
	});
}

export async function listRecentAuditLogs(storeId: string, limit = 50) {
	return withDb(async (db) => {
		const rows = await db
			.select({
				id: auditLogs.id,
				entityType: auditLogs.entityType,
				entityId: auditLogs.entityId,
				action: auditLogs.action,
				reason: auditLogs.reason,
				createdAt: auditLogs.createdAt,
				actorName: users.displayName,
				actorRole: users.role,
			})
			.from(auditLogs)
			.innerJoin(users, eq(users.id, auditLogs.actorUserId))
			.where(eq(auditLogs.storeId, storeId))
			.orderBy(desc(auditLogs.createdAt))
			.limit(limit);

		return rows.map((r) => ({
			id: r.id,
			entityType: r.entityType,
			entityId: r.entityId,
			action: r.action,
			reason: r.reason,
			createdAt: r.createdAt.toISOString(),
			actorName: r.actorName,
			actorRole: r.actorRole,
		}));
	});
}
