import { z } from "zod";

export const offlineSaleItemSchema = z.object({
	productId: z.string().uuid(),
	productUnitId: z.string().uuid(),
	isBulkRupiah: z.boolean().default(false),
	qtyUnitMilli: z.string().regex(/^\d+$/),
	customRupiahIdr: z.string().regex(/^\d+$/).optional(),
});

export const offlineSaleCheckoutPayloadSchema = z.object({
	shiftId: z.string().uuid().optional(),
	customerId: z.string().uuid().nullable().optional(),
	pricingTier: z.enum(["REGULAR", "MEMBER"]).default("REGULAR"),
	paymentMethod: z.enum(["CASH", "QRIS_TRANSFER", "KASBON", "MIXED"]),
	cashAmountIdr: z.string().regex(/^\d+$/),
	qrisAmountIdr: z.string().regex(/^\d+$/),
	kasbonAmountIdr: z.string().regex(/^\d+$/),
	discountIdr: z.string().regex(/^\d+$/).default("0"),
	cashReceivedIdr: z.string().regex(/^\d+$/).default("0"),
	items: z.array(offlineSaleItemSchema).min(1),
});

export const offlineQueueItemSchema = z.object({
	clientTxId: z.string().uuid(),
	type: z.enum(["SALE_CHECKOUT"]),
	occurredAt: z.string().datetime(),
	payload: offlineSaleCheckoutPayloadSchema,
});

export const offlineSyncPushRequestSchema = z.object({
	batchClientId: z.string().uuid(),
	deviceId: z.string().min(3).max(128),
	items: z.array(offlineQueueItemSchema).max(200),
});

export type OfflineSaleItem = z.infer<typeof offlineSaleItemSchema>;
export type OfflineSaleCheckoutPayload = z.infer<
	typeof offlineSaleCheckoutPayloadSchema
>;
export type OfflineQueueItem = z.infer<typeof offlineQueueItemSchema>;
export type OfflineSyncPushRequest = z.infer<
	typeof offlineSyncPushRequestSchema
>;

export interface OfflineSyncItemResult {
	clientTxId: string;
	status: "ACCEPTED" | "DUPLICATE" | "FAILED";
	serverId?: string;
	receiptNo?: string;
	stockWarning?: boolean;
	error?: string;
}

export interface OfflineSyncPushResponse {
	batchClientId: string;
	acceptedCount: number;
	duplicateCount: number;
	warningCount: number;
	failedCount: number;
	results: OfflineSyncItemResult[];
}
