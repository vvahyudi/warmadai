import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { offlineSyncPushRequestSchema } from "#/domain/offline-sync";
import { requireSession } from "#/server/auth";
import {
	checkoutSale,
	closeShift,
	getActiveShiftSummary,
	openShift,
	syncOfflineBatch,
	voidSale,
} from "#/server/services/pos.service";

const idrString = z.string().regex(/^\d+$/);
const milliString = z.string().regex(/^\d+$/);

export const getActiveShiftFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireSession();
		return getActiveShiftSummary(session.storeId);
	},
);

export const openShiftFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			shiftLabel: z.enum(["PAGI_SORE", "MALAM_SUBUH", "KUSTOM"]),
			openingCashIdr: idrString,
			notes: z.string().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return openShift(session, {
			shiftLabel: data.shiftLabel,
			openingCashIdr: BigInt(data.openingCashIdr),
			notes: data.notes,
		});
	});

export const closeShiftFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			shiftId: z.string().uuid(),
			actualClosingCashIdr: idrString,
			handoverNotes: z.string().max(400).optional(),
			nextKeeperUserId: z.string().uuid().nullable().optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return closeShift(session, {
			shiftId: data.shiftId,
			actualClosingCashIdr: BigInt(data.actualClosingCashIdr),
			handoverNotes: data.handoverNotes,
			nextKeeperUserId: data.nextKeeperUserId,
		});
	});

export const checkoutSaleFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			clientTxId: z.string().uuid(),
			shiftId: z.string().uuid().optional(),
			customerId: z.string().uuid().nullable().optional(),
			pricingTier: z.enum(["REGULAR", "MEMBER"]).default("REGULAR"),
			paymentMethod: z.enum(["CASH", "QRIS_TRANSFER", "KASBON", "MIXED"]),
			cashAmountIdr: idrString,
			qrisAmountIdr: idrString,
			kasbonAmountIdr: idrString,
			discountIdr: idrString.default("0"),
			cashReceivedIdr: idrString.default("0"),
			items: z
				.array(
					z.object({
						productId: z.string().uuid(),
						productUnitId: z.string().uuid(),
						isBulkRupiah: z.boolean().optional(),
						qtyUnitMilli: milliString,
						customRupiahIdr: idrString.optional(),
					}),
				)
				.min(1),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return checkoutSale(session, {
			clientTxId: data.clientTxId,
			shiftId: data.shiftId,
			customerId: data.customerId,
			pricingTier: data.pricingTier,
			paymentMethod: data.paymentMethod,
			cashAmountIdr: BigInt(data.cashAmountIdr),
			qrisAmountIdr: BigInt(data.qrisAmountIdr),
			kasbonAmountIdr: BigInt(data.kasbonAmountIdr),
			discountIdr: BigInt(data.discountIdr),
			cashReceivedIdr: BigInt(data.cashReceivedIdr),
			items: data.items.map((i) => ({
				productId: i.productId,
				productUnitId: i.productUnitId,
				isBulkRupiah: i.isBulkRupiah,
				qtyUnitMilli: BigInt(i.qtyUnitMilli),
				customRupiahIdr: i.customRupiahIdr
					? BigInt(i.customRupiahIdr)
					: undefined,
			})),
		});
	});

export const voidSaleFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			saleId: z.string().uuid(),
			reason: z.string().min(3).max(300),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return voidSale(session, data);
	});

export const syncOfflineBatchFn = createServerFn({ method: "POST" })
	.validator(offlineSyncPushRequestSchema)
	.handler(async ({ data }) => {
		const session = await requireSession();
		return syncOfflineBatch(session, data);
	});
