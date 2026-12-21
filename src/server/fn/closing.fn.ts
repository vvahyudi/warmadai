import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { WALLET_CODES } from "#/domain/ledger";
import { requireJuragan, requireSession } from "#/server/auth";
import {
	cancelOpname,
	finalizeClosingPeriod,
	getExecutiveDashboard,
	getOpnameDetail,
	listClosedPeriods,
	listOpnames,
	postOpname,
	previewClosingPeriod,
	saveOpnameLine,
	startOpname,
} from "#/server/services/opname-closing.service";

const idrString = z.string().regex(/^\d+$/);
const milliString = z.string().regex(/^\d+$/);
const walletCodeSchema = z.enum(WALLET_CODES);

export const getExecutiveDashboardFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const session = await requireJuragan();
	return getExecutiveDashboard(session.storeId);
});

export const listOpnamesFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireSession();
		return listOpnames(session.storeId);
	},
);

export const getOpnameDetailFn = createServerFn({ method: "GET" })
	.validator(z.object({ opnameId: z.string().uuid() }))
	.handler(async ({ data }) => {
		const session = await requireSession();
		return getOpnameDetail(session.storeId, data.opnameId);
	});

export const startOpnameFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			opnameMode: z.enum(["CYCLE_COUNT", "FULL_OPNAME"]),
			categoryIds: z.array(z.string().uuid()).optional(),
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return startOpname(session, data);
	});

export const saveOpnameLineFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			opnameId: z.string().uuid(),
			productId: z.string().uuid(),
			tierInputs: z.array(
				z.object({
					unitId: z.string().uuid(),
					qtyInputMilli: milliString,
				}),
			),
			notes: z.string().max(240).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return saveOpnameLine(session, {
			opnameId: data.opnameId,
			productId: data.productId,
			tierInputs: data.tierInputs.map((ti) => ({
				unitId: ti.unitId,
				qtyInputMilli: BigInt(ti.qtyInputMilli),
			})),
			notes: data.notes,
		});
	});

export const postOpnameFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			opnameId: z.string().uuid(),
			emergencyReason: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return postOpname(session, data);
	});

export const cancelOpnameFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			opnameId: z.string().uuid(),
			reason: z.string().max(300).default(""),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return cancelOpname(session, data);
	});

export const previewClosingFn = createServerFn({ method: "POST" })
	.validator(
		z
			.object({
				closingDateIso: z.string().optional(),
				physicalLaciCashIdr: idrString.optional(),
				distributionMode: z
					.enum(["PROFIT_SHARE", "FIXED_SALARY", "HYBRID"])
					.optional(),
				ownerRatioBps: z.number().int().min(0).max(10_000).optional(),
				keeperRatioBps: z.number().int().min(0).max(10_000).optional(),
				lossPolicy: z.enum(["OWNER_ABSORBS", "SHARE_LOSS"]).optional(),
				juraganRealizedWithdrawalIdr: idrString.optional(),
			})
			.optional(),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return previewClosingPeriod(session.storeId, {
			closingDateIso: data?.closingDateIso,
			physicalLaciCashIdr: data?.physicalLaciCashIdr
				? BigInt(data.physicalLaciCashIdr)
				: undefined,
			distributionMode: data?.distributionMode,
			ownerRatioBps: data?.ownerRatioBps,
			keeperRatioBps: data?.keeperRatioBps,
			lossPolicy: data?.lossPolicy,
			juraganRealizedWithdrawalIdr: data?.juraganRealizedWithdrawalIdr
				? BigInt(data.juraganRealizedWithdrawalIdr)
				: undefined,
		});
	});

export const finalizeClosingFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			nextPeriodType: z.enum([
				"MONTHLY",
				"QUARTERLY",
				"SEMI_ANNUAL",
				"CUSTOM_APLUSAN",
			]),
			physicalLaciCashIdr: idrString,
			distributionMode: z.enum(["PROFIT_SHARE", "FIXED_SALARY", "HYBRID"]),
			ownerRatioBps: z.number().int().min(0).max(10_000),
			keeperRatioBps: z.number().int().min(0).max(10_000),
			lossPolicy: z.enum(["OWNER_ABSORBS", "SHARE_LOSS"]),
			keeperPayoutWalletCode: walletCodeSchema,
			juraganWithdrawalWalletCode: walletCodeSchema,
			juraganRealizedWithdrawalIdr: idrString,
			keeperWeightOverrides: z
				.array(
					z.object({
						keeperUserId: z.string().uuid(),
						shareWeightBps: z.number().int().min(0).max(10_000),
					}),
				)
				.optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return finalizeClosingPeriod(session, {
			...data,
			physicalLaciCashIdr: BigInt(data.physicalLaciCashIdr),
			juraganRealizedWithdrawalIdr: BigInt(data.juraganRealizedWithdrawalIdr),
		});
	});

export const listClosedPeriodsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireJuragan();
		return listClosedPeriods(session.storeId);
	},
);
