import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { EXPENSE_CATEGORIES, WALLET_CODES } from "#/domain/ledger";
import { requireJuragan, requireSession } from "#/server/auth";
import {
	confirmTransitorisTransfer,
	createInternalTransfer,
	createQuickPurchase,
	getDebtsAndAdvancesOverview,
	getSettingsAndUsers,
	getWalletsAndLedger,
	itemizePurchase,
	listPurchasesAndSpoilage,
	listRecentAuditLogs,
	listRentContracts,
	payCustomerKasbon,
	paySupplierDebt,
	recordCapitalAdjustment,
	recordKeeperAdvanceCash,
	recordKeeperAdvanceGoods,
	recordOperationalExpense,
	recordSpoilage,
	updateStoreSettings,
	upsertCustomer,
	upsertRentContract,
	upsertSupplier,
	upsertUserAccount,
	writeOffCustomerBadDebt,
} from "#/server/services/finance.service";

const idrString = z.string().regex(/^\d+$/);
const milliString = z.string().regex(/^\d+$/);
const walletCodeSchema = z.enum(WALLET_CODES);
const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES);

export const getWalletsLedgerFn = createServerFn({ method: "GET" })
	.validator(z.object({ walletCode: walletCodeSchema.optional() }).optional())
	.handler(async ({ data }) => {
		const session = await requireSession();
		return getWalletsAndLedger(session.storeId, data?.walletCode);
	});

export const createInternalTransferFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			fromWalletCode: walletCodeSchema,
			toWalletCode: walletCodeSchema,
			amountIdr: idrString,
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return createInternalTransfer(session, {
			...data,
			amountIdr: BigInt(data.amountIdr),
		});
	});

export const confirmTransitorisFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			transactionId: z.string().uuid(),
			targetWalletCode: walletCodeSchema.optional(),
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return confirmTransitorisTransfer(session, data);
	});

export const recordExpenseFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			walletCode: walletCodeSchema,
			expenseCategory: expenseCategorySchema,
			amountIdr: idrString,
			notes: z.string().min(2).max(300),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return recordOperationalExpense(session, {
			...data,
			amountIdr: BigInt(data.amountIdr),
		});
	});

export const recordCapitalAdjustmentFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			direction: z.enum(["INJECTION", "WITHDRAWAL"]),
			walletCode: walletCodeSchema,
			amountIdr: idrString,
			notes: z.string().min(2).max(300),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return recordCapitalAdjustment(session, {
			...data,
			amountIdr: BigInt(data.amountIdr),
		});
	});

export const listPurchasesSpoilageFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const session = await requireSession();
	return listPurchasesAndSpoilage(session.storeId);
});

export const createQuickPurchaseFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			invoiceNo: z.string().max(60).optional(),
			supplierId: z.string().uuid().nullable().optional(),
			paymentType: z.enum(["CASH_WALLET", "CREDIT_SUPPLIER"]),
			walletCode: walletCodeSchema.optional(),
			totalInvoiceIdr: idrString,
			dueDate: z.string().nullable().optional(),
			receiptDataUrl: z.string().max(400_000).nullable().optional(),
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return createQuickPurchase(session, {
			...data,
			totalInvoiceIdr: BigInt(data.totalInvoiceIdr),
		});
	});

export const itemizePurchaseFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			purchaseId: z.string().uuid(),
			extraFeeOpexIdr: idrString.default("0"),
			items: z
				.array(
					z.object({
						productId: z.string().uuid(),
						productUnitId: z.string().uuid(),
						qtyUnitMilli: milliString,
						lineTotalIdr: idrString,
					}),
				)
				.min(1),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return itemizePurchase(session, {
			purchaseId: data.purchaseId,
			extraFeeOpexIdr: BigInt(data.extraFeeOpexIdr),
			items: data.items.map((i) => ({
				productId: i.productId,
				productUnitId: i.productUnitId,
				qtyUnitMilli: BigInt(i.qtyUnitMilli),
				lineTotalIdr: BigInt(i.lineTotalIdr),
			})),
		});
	});

export const recordSpoilageFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			productId: z.string().uuid(),
			productUnitId: z.string().uuid(),
			qtyUnitMilli: milliString,
			reason: z.enum([
				"PECAH",
				"KADALUARSA",
				"SUSUT_ALAMI",
				"BOCOR",
				"LAINNYA",
			]),
			photoDataUrl: z.string().max(400_000).nullable().optional(),
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return recordSpoilage(session, {
			...data,
			qtyUnitMilli: BigInt(data.qtyUnitMilli),
		});
	});

export const getDebtsAdvancesFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireSession();
		return getDebtsAndAdvancesOverview(session.storeId);
	},
);

export const upsertCustomerFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid().optional(),
			name: z.string().min(2).max(100),
			phone: z.string().max(30).optional(),
			addressNote: z.string().max(200).optional(),
			isSubscriber: z.boolean().default(false),
			creditLimitIdr: idrString.nullable().optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return upsertCustomer(session, {
			...data,
			creditLimitIdr: data.creditLimitIdr ? BigInt(data.creditLimitIdr) : null,
		});
	});

export const payCustomerKasbonFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			customerId: z.string().uuid(),
			amountIdr: idrString,
			walletCode: walletCodeSchema,
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return payCustomerKasbon(session, {
			...data,
			amountIdr: BigInt(data.amountIdr),
		});
	});

export const writeOffBadDebtFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			customerId: z.string().uuid(),
			amountIdr: idrString.optional(),
			reason: z.string().min(3).max(300),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return writeOffCustomerBadDebt(session, {
			customerId: data.customerId,
			amountIdr: data.amountIdr ? BigInt(data.amountIdr) : undefined,
			reason: data.reason,
		});
	});

export const recordKeeperAdvanceCashFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			keeperUserId: z.string().uuid().optional(),
			walletCode: walletCodeSchema,
			amountIdr: idrString,
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		const targetKeeperId =
			session.role === "JURAGAN" && data.keeperUserId
				? data.keeperUserId
				: session.userId;
		return recordKeeperAdvanceCash(session, {
			keeperUserId: targetKeeperId,
			walletCode: data.walletCode,
			amountIdr: BigInt(data.amountIdr),
			notes: data.notes,
		});
	});

export const recordKeeperAdvanceGoodsFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			keeperUserId: z.string().uuid().optional(),
			productId: z.string().uuid(),
			productUnitId: z.string().uuid(),
			qtyUnitMilli: milliString,
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		const targetKeeperId =
			session.role === "JURAGAN" && data.keeperUserId
				? data.keeperUserId
				: session.userId;
		return recordKeeperAdvanceGoods(session, {
			keeperUserId: targetKeeperId,
			productId: data.productId,
			productUnitId: data.productUnitId,
			qtyUnitMilli: BigInt(data.qtyUnitMilli),
			notes: data.notes,
		});
	});

export const upsertSupplierFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid().optional(),
			name: z.string().min(2).max(120),
			salesRepName: z.string().max(80).optional(),
			phone: z.string().max(30).optional(),
			defaultTermDays: z.number().int().min(0).max(180).default(7),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return upsertSupplier(session, data);
	});

export const paySupplierDebtFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			supplierId: z.string().uuid(),
			walletCode: walletCodeSchema,
			amountIdr: idrString,
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return paySupplierDebt(session, {
			...data,
			amountIdr: BigInt(data.amountIdr),
		});
	});

export const listAuditLogsFn = createServerFn({ method: "GET" })
	.validator(
		z
			.object({ limit: z.number().int().min(10).max(100).optional() })
			.optional(),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return listRecentAuditLogs(session.storeId, data?.limit ?? 50);
	});

export const listRentContractsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireJuragan();
		return listRentContracts(session.storeId);
	},
);

export const upsertRentContractFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid().optional(),
			landlordName: z.string().min(2).max(120),
			propertyNote: z.string().max(240).optional(),
			totalRentIdr: idrString,
			startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
			endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
			durationMonths: z.number().int().min(1).max(120),
			paidBy: z.enum(["JURAGAN", "STORE_WALLET"]),
			costAllocation: z.enum(["SHARED_PROFIT_DEDUCTION", "OWNER_FULL"]),
			reminderDaysBefore: z.number().int().min(7).max(365).default(90),
			status: z.enum(["ACTIVE", "EXPIRED", "TERMINATED"]).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return upsertRentContract(session, {
			...data,
			totalRentIdr: BigInt(data.totalRentIdr),
		});
	});

export const getSettingsUsersFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireJuragan();
		return getSettingsAndUsers(session.storeId);
	},
);

export const updateStoreSettingsFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			name: z.string().min(2).max(120),
			address: z.string().max(240),
			phone: z.string().max(40),
			hppMethod: z.enum(["MOVING_AVERAGE", "LAST_PURCHASE_PRICE"]),
			defaultClosingCycle: z.enum([
				"MONTHLY",
				"QUARTERLY",
				"SEMI_ANNUAL",
				"CUSTOM_APLUSAN",
			]),
			distributionMode: z.enum(["PROFIT_SHARE", "FIXED_SALARY", "HYBRID"]),
			ownerRatioBps: z.number().int().min(0).max(10_000),
			keeperRatioBps: z.number().int().min(0).max(10_000),
			dailyMealAllowanceIdr: idrString,
			lossPolicy: z.enum(["OWNER_ABSORBS", "SHARE_LOSS"]),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return updateStoreSettings(session, {
			...data,
			dailyMealAllowanceIdr: BigInt(data.dailyMealAllowanceIdr),
		});
	});

export const upsertUserAccountFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid().optional(),
			username: z.string().min(2).max(40),
			displayName: z.string().min(2).max(100),
			role: z.enum(["JURAGAN", "PENJAGA"]),
			pin: z
				.string()
				.regex(/^\d{6}$/)
				.optional()
				.or(z.literal("")),
			profitShareWeightBps: z.number().int().min(0).max(10_000),
			fixedSalaryIdr: idrString,
			isActive: z.boolean().default(true),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return upsertUserAccount(session, {
			...data,
			pin: data.pin || undefined,
			fixedSalaryIdr: BigInt(data.fixedSalaryIdr),
		});
	});
