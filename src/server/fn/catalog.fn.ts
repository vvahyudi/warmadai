import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireJuragan, requireSession } from "#/server/auth";
import {
	getCatalogBundle,
	listProductStockMovements,
	saveQuickPadLayout,
	upsertCategory,
	upsertProductWithUnits,
} from "#/server/services/catalog.service";

const idrString = z.string().regex(/^-?\d+$/, "Nominal Rupiah tidak valid");
const milliString = z.string().regex(/^-?\d+$/, "Kuantitas tidak valid");

export const getCatalogBundleFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await requireSession();
		return getCatalogBundle(session.storeId);
	},
);

export const upsertCategoryFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid().optional(),
			name: z.string().min(2).max(80),
			isHighRiskCycleCount: z.boolean().default(false),
			sortOrder: z.number().int().min(0).max(999).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return upsertCategory(session, data);
	});

export const upsertProductFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid().optional(),
			categoryId: z.string().uuid(),
			skuCode: z.string().min(2).max(40),
			barcode: z.string().max(64).nullable().optional(),
			name: z.string().min(2).max(120),
			productType: z.enum(["DISCRETE_MULTI_UOM", "BULK_CURAH", "DIGITAL"]),
			baseUnitName: z.string().min(1).max(30),
			hppPerBaseIdr: idrString,
			minStockMilli: milliString,
			isActive: z.boolean().optional(),
			units: z
				.array(
					z.object({
						id: z.string().uuid().optional(),
						tierOrder: z.number().int().min(0).max(10),
						unitName: z.string().min(1).max(40),
						conversionMilli: milliString,
						initialOnHandPackQty: milliString.optional(),
						priceRegularIdr: idrString,
						priceMemberIdr: idrString.nullable(),
						barcode: z.string().max(64).nullable().optional(),
						isSellable: z.boolean().optional(),
						isPurchasable: z.boolean().optional(),
					}),
				)
				.min(1),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return upsertProductWithUnits(session, {
			...data,
			hppPerBaseIdr: BigInt(data.hppPerBaseIdr),
			minStockMilli: BigInt(data.minStockMilli),
			units: data.units.map((u) => ({
				...u,
				conversionMilli: BigInt(u.conversionMilli),
				initialOnHandPackQty: u.initialOnHandPackQty
					? BigInt(u.initialOnHandPackQty)
					: undefined,
				priceRegularIdr: BigInt(u.priceRegularIdr),
				priceMemberIdr: u.priceMemberIdr ? BigInt(u.priceMemberIdr) : null,
			})),
		});
	});

export const saveQuickPadFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			items: z
				.array(
					z.object({
						productId: z.string().uuid(),
						productUnitId: z.string().uuid(),
						label: z.string().min(1).max(40),
						presetMode: z.enum(["UNIT_QTY", "BULK_RUPIAH"]),
						presetQtyMilli: milliString.default("1000"),
						presetRupiahIdr: idrString.nullable().optional(),
					}),
				)
				.max(30),
		}),
	)
	.handler(async ({ data }) => {
		const session = await requireJuragan();
		return saveQuickPadLayout(
			session,
			data.items.map((i) => ({
				...i,
				presetQtyMilli: BigInt(i.presetQtyMilli),
				presetRupiahIdr: i.presetRupiahIdr ? BigInt(i.presetRupiahIdr) : null,
			})),
		);
	});

export const listProductMovementsFn = createServerFn({ method: "GET" })
	.validator(z.object({ productId: z.string().uuid() }))
	.handler(async ({ data }) => {
		const session = await requireSession();
		return listProductStockMovements(session.storeId, data.productId);
	});
