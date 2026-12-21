import { and, asc, desc, eq } from "drizzle-orm";
import { withDb, withDbTransaction } from "#/db";
import {
	accountingPeriods,
	customers,
	productCategories,
	products,
	productUnits,
	quickPadItems,
	stockMovements,
	stores,
	suppliers,
	users,
} from "#/db/schema";
import { type JsonValue, mulDivRound } from "#/domain/money";
import { assertCanSetInitialProductStock } from "#/domain/permissions";
import {
	computeTotalBaseMilli,
	formatQtyMilli,
	formatTierBreakdown,
	QTY_SCALE,
} from "#/domain/uom";
import type { AuthSession } from "#/server/auth";
import { getActivePeriodOrThrow, recordAuditLog } from "./shared";

export interface UpsertProductInput {
	id?: string;
	categoryId: string;
	skuCode: string;
	barcode?: string | null;
	name: string;
	productType: "DISCRETE_MULTI_UOM" | "BULK_CURAH" | "DIGITAL";
	baseUnitName: string;
	hppPerBaseIdr: bigint;
	minStockMilli: bigint;
	isActive?: boolean;
	units: Array<{
		id?: string;
		tierOrder: number;
		unitName: string;
		conversionMilli: bigint;
		initialOnHandPackQty?: bigint;
		priceRegularIdr: bigint;
		priceMemberIdr: bigint | null;
		barcode?: string | null;
		isSellable?: boolean;
		isPurchasable?: boolean;
	}>;
}

export async function getCatalogBundle(storeId: string) {
	return withDb(async (db) => {
		const [store] = await db
			.select()
			.from(stores)
			.where(eq(stores.id, storeId))
			.limit(1);

		const categories = await db
			.select()
			.from(productCategories)
			.where(
				and(
					eq(productCategories.storeId, storeId),
					eq(productCategories.isActive, true),
				),
			)
			.orderBy(asc(productCategories.sortOrder), asc(productCategories.name));

		const allProducts = await db
			.select()
			.from(products)
			.where(eq(products.storeId, storeId))
			.orderBy(asc(products.name));

		const allUnits = await db
			.select()
			.from(productUnits)
			.where(eq(productUnits.storeId, storeId))
			.orderBy(asc(productUnits.tierOrder));

		const unitsByProduct = new Map<string, typeof allUnits>();
		for (const u of allUnits) {
			const list = unitsByProduct.get(u.productId) ?? [];
			list.push(u);
			unitsByProduct.set(u.productId, list);
		}

		const quickPads = await db
			.select()
			.from(quickPadItems)
			.where(
				and(
					eq(quickPadItems.storeId, storeId),
					eq(quickPadItems.isActive, true),
				),
			)
			.orderBy(asc(quickPadItems.sortOrder));

		const customerList = await db
			.select()
			.from(customers)
			.where(and(eq(customers.storeId, storeId), eq(customers.isActive, true)))
			.orderBy(asc(customers.name));

		const supplierList = await db
			.select()
			.from(suppliers)
			.where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)))
			.orderBy(asc(suppliers.name));

		const catNameById = new Map(categories.map((c) => [c.id, c.name]));

		const serializedProducts = allProducts.map((p) => {
			const pUnits = unitsByProduct.get(p.id) ?? [];
			const tierText = formatTierBreakdown(pUnits, p.baseUnitName);
			return {
				id: p.id,
				categoryId: p.categoryId,
				categoryName: catNameById.get(p.categoryId) ?? "Lainnya",
				skuCode: p.skuCode,
				barcode: p.barcode,
				name: p.name,
				productType: p.productType,
				baseUnitName: p.baseUnitName,
				stockQtyMilli: p.stockQtyMilli.toString(),
				stockQtyDisplay: `${formatQtyMilli(p.stockQtyMilli)} ${p.baseUnitName}`,
				tierBreakdownText: tierText,
				stockTotalCostIdr: p.stockTotalCostIdr.toString(),
				currentHppPerBaseIdr: p.currentHppPerBaseIdr.toString(),
				lastPurchaseCostPerBaseIdr: p.lastPurchaseCostPerBaseIdr.toString(),
				minStockMilli: p.minStockMilli.toString(),
				isLowStock: p.stockQtyMilli <= p.minStockMilli,
				isActive: p.isActive,
				units: pUnits.map((u) => ({
					id: u.id,
					tierOrder: u.tierOrder,
					unitName: u.unitName,
					conversionMilli: u.conversionMilli.toString(),
					onHandPackQty: u.onHandPackQty.toString(),
					priceRegularIdr: u.priceRegularIdr.toString(),
					priceMemberIdr: u.priceMemberIdr ? u.priceMemberIdr.toString() : null,
					barcode: u.barcode,
					isSellable: u.isSellable,
					isPurchasable: u.isPurchasable,
				})),
			};
		});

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
			categories: categories.map((c) => ({
				id: c.id,
				name: c.name,
				isHighRiskCycleCount: c.isHighRiskCycleCount,
				sortOrder: c.sortOrder,
			})),
			products: serializedProducts,
			quickPads: quickPads.map((q) => ({
				id: q.id,
				productId: q.productId,
				productUnitId: q.productUnitId,
				label: q.label,
				presetMode: q.presetMode,
				presetQtyMilli: q.presetQtyMilli.toString(),
				presetRupiahIdr: q.presetRupiahIdr
					? q.presetRupiahIdr.toString()
					: null,
				sortOrder: q.sortOrder,
			})),
			customers: customerList.map((c) => ({
				id: c.id,
				name: c.name,
				phone: c.phone,
				addressNote: c.addressNote,
				isSubscriber: c.isSubscriber,
				creditLimitIdr: c.creditLimitIdr ? c.creditLimitIdr.toString() : null,
				outstandingDebtIdr: c.outstandingDebtIdr.toString(),
				collectibilityStatus: c.collectibilityStatus,
			})),
			suppliers: supplierList.map((s) => ({
				id: s.id,
				name: s.name,
				salesRepName: s.salesRepName,
				phone: s.phone,
				defaultTermDays: s.defaultTermDays,
				outstandingPayableIdr: s.outstandingPayableIdr.toString(),
			})),
		};
	});
}

export async function upsertCategory(
	session: AuthSession,
	input: {
		id?: string;
		name: string;
		isHighRiskCycleCount: boolean;
		sortOrder?: number;
	},
) {
	return withDbTransaction(async (tx) => {
		if (input.id) {
			const [updated] = await tx
				.update(productCategories)
				.set({
					name: input.name.trim(),
					isHighRiskCycleCount: input.isHighRiskCycleCount,
					sortOrder: input.sortOrder ?? 0,
				})
				.where(
					and(
						eq(productCategories.id, input.id),
						eq(productCategories.storeId, session.storeId),
					),
				)
				.returning();
			await recordAuditLog(tx, {
				storeId: session.storeId,
				entityType: "CATEGORY",
				entityId: updated.id,
				action: "UPDATE",
				actorUserId: session.userId,
				afterSnapshot: updated,
			});
			return updated;
		}
		const [created] = await tx
			.insert(productCategories)
			.values({
				storeId: session.storeId,
				name: input.name.trim(),
				isHighRiskCycleCount: input.isHighRiskCycleCount,
				sortOrder: input.sortOrder ?? 10,
			})
			.returning();
		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "CATEGORY",
			entityId: created.id,
			action: "CREATE",
			actorUserId: session.userId,
			afterSnapshot: created,
		});
		return created;
	});
}

export async function upsertProductWithUnits(
	session: AuthSession,
	input: UpsertProductInput,
) {
	if (input.units.length === 0) {
		throw new Error("Produk wajib memiliki minimal 1 satuan dasar.");
	}
	const hasBase = input.units.some(
		(u) => u.tierOrder === 0 && u.conversionMilli === QTY_SCALE,
	);
	if (!hasBase) {
		throw new Error(
			"Satuan tier 0 wajib memiliki konversi 1000 milli (1 satuan dasar).",
		);
	}

	return withDbTransaction(async (tx) => {
		const period = await getActivePeriodOrThrow(tx, session.storeId);

		if (input.id) {
			const [existing] = await tx
				.select()
				.from(products)
				.where(
					and(eq(products.id, input.id), eq(products.storeId, session.storeId)),
				)
				.limit(1);
			if (!existing) {
				throw new Error("Produk tidak ditemukan.");
			}

			const [updated] = await tx
				.update(products)
				.set({
					categoryId: input.categoryId,
					skuCode: input.skuCode.trim().toUpperCase(),
					barcode: input.barcode?.trim() || null,
					name: input.name.trim(),
					productType: input.productType,
					baseUnitName: input.baseUnitName.trim(),
					minStockMilli: input.minStockMilli,
					isActive: input.isActive ?? existing.isActive,
					updatedAt: new Date(),
				})
				.where(eq(products.id, existing.id))
				.returning();

			const existingUnits = await tx
				.select()
				.from(productUnits)
				.where(eq(productUnits.productId, existing.id));
			const existingById = new Map(existingUnits.map((u) => [u.id, u]));

			for (const unit of input.units) {
				if (unit.id && existingById.has(unit.id)) {
					await tx
						.update(productUnits)
						.set({
							tierOrder: unit.tierOrder,
							unitName: unit.unitName.trim(),
							conversionMilli: unit.conversionMilli,
							priceRegularIdr: unit.priceRegularIdr,
							priceMemberIdr: unit.priceMemberIdr,
							barcode: unit.barcode?.trim() || null,
							isSellable: unit.isSellable ?? true,
							isPurchasable: unit.isPurchasable ?? true,
						})
						.where(eq(productUnits.id, unit.id));
				} else {
					await tx.insert(productUnits).values({
						storeId: session.storeId,
						productId: existing.id,
						tierOrder: unit.tierOrder,
						unitName: unit.unitName.trim(),
						conversionMilli: unit.conversionMilli,
						onHandPackQty: 0n,
						priceRegularIdr: unit.priceRegularIdr,
						priceMemberIdr: unit.priceMemberIdr,
						barcode: unit.barcode?.trim() || null,
						isSellable: unit.isSellable ?? true,
						isPurchasable: unit.isPurchasable ?? true,
					});
				}
			}

			await recordAuditLog(tx, {
				storeId: session.storeId,
				entityType: "PRODUCT",
				entityId: existing.id,
				action: "UPDATE",
				actorUserId: session.userId,
				beforeSnapshot: existing,
				afterSnapshot: updated,
			});

			return { id: updated.id };
		}

		// New product: initial stock is credited to capitalAdjustmentsIdr to keep Zero-Diff invariant intact.
		const preparedUnits = input.units.map((u) => ({
			...u,
			onHandPackQty: u.initialOnHandPackQty ?? 0n,
		}));
		const initialBaseMilli = computeTotalBaseMilli(
			preparedUnits.map((u) => ({
				id: u.unitName,
				tierOrder: u.tierOrder,
				unitName: u.unitName,
				conversionMilli: u.conversionMilli,
				onHandPackQty: u.onHandPackQty,
				priceRegularIdr: u.priceRegularIdr,
				priceMemberIdr: u.priceMemberIdr,
			})),
		);
		assertCanSetInitialProductStock(session.role, initialBaseMilli);
		const initialCostIdr = mulDivRound(
			initialBaseMilli,
			input.hppPerBaseIdr,
			QTY_SCALE,
		);

		const [created] = await tx
			.insert(products)
			.values({
				storeId: session.storeId,
				categoryId: input.categoryId,
				skuCode: input.skuCode.trim().toUpperCase(),
				barcode: input.barcode?.trim() || null,
				name: input.name.trim(),
				productType: input.productType,
				baseUnitName: input.baseUnitName.trim(),
				stockQtyMilli: initialBaseMilli,
				stockTotalCostIdr: initialCostIdr,
				currentHppPerBaseIdr: input.hppPerBaseIdr,
				lastPurchaseCostPerBaseIdr: input.hppPerBaseIdr,
				minStockMilli: input.minStockMilli,
			})
			.returning();

		await tx.insert(productUnits).values(
			preparedUnits.map((u) => ({
				storeId: session.storeId,
				productId: created.id,
				tierOrder: u.tierOrder,
				unitName: u.unitName.trim(),
				conversionMilli: u.conversionMilli,
				onHandPackQty: u.onHandPackQty,
				priceRegularIdr: u.priceRegularIdr,
				priceMemberIdr: u.priceMemberIdr,
				barcode: u.barcode?.trim() || null,
				isSellable: u.isSellable ?? true,
				isPurchasable: u.isPurchasable ?? true,
			})),
		);

		if (initialBaseMilli > 0n) {
			await tx
				.update(accountingPeriods)
				.set({
					capitalAdjustmentsIdr: period.capitalAdjustmentsIdr + initialCostIdr,
				})
				.where(eq(accountingPeriods.id, period.id));

			await tx.insert(stockMovements).values({
				storeId: session.storeId,
				periodId: period.id,
				productId: created.id,
				movementType: "RESTOCK",
				qtyMilliDelta: initialBaseMilli,
				unitCostIdr: input.hppPerBaseIdr,
				totalCostIdr: initialCostIdr,
				stockQtyMilliAfter: initialBaseMilli,
				stockTotalCostIdrAfter: initialCostIdr,
				refType: "INITIAL_CAPITAL_STOCK",
				refId: created.id,
				actorUserId: session.userId,
				notes: "Stok awal produk baru (penambahan modal barang)",
			});
		}

		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "PRODUCT",
			entityId: created.id,
			action: "CREATE",
			actorUserId: session.userId,
			afterSnapshot: created,
		});

		return { id: created.id };
	});
}

export async function saveQuickPadLayout(
	session: AuthSession,
	items: Array<{
		productId: string;
		productUnitId: string;
		label: string;
		presetMode: "UNIT_QTY" | "BULK_RUPIAH";
		presetQtyMilli: bigint;
		presetRupiahIdr: bigint | null;
	}>,
) {
	if (items.length > 30) {
		throw new Error("Quick-Pad dibatasi maksimal 30 tombol agar tetap cepat.");
	}

	return withDbTransaction(async (tx) => {
		await tx
			.update(quickPadItems)
			.set({ isActive: false })
			.where(eq(quickPadItems.storeId, session.storeId));

		if (items.length > 0) {
			await tx.insert(quickPadItems).values(
				items.map((item, idx) => ({
					storeId: session.storeId,
					productId: item.productId,
					productUnitId: item.productUnitId,
					label: item.label.trim(),
					presetMode: item.presetMode,
					presetQtyMilli: item.presetQtyMilli,
					presetRupiahIdr: item.presetRupiahIdr,
					sortOrder: idx + 1,
					isActive: true,
				})),
			);
		}
		await recordAuditLog(tx, {
			storeId: session.storeId,
			entityType: "QUICK_PAD",
			entityId: session.storeId,
			action: "UPDATE",
			actorUserId: session.userId,
			reason: `Pembaruan susunan Quick-Pad (${items.length} tombol)`,
			afterSnapshot: { count: items.length },
		});
		return { count: items.length };
	});
}

export async function listProductStockMovements(
	storeId: string,
	productId: string,
) {
	return withDb(async (db) => {
		const rows = await db
			.select({
				id: stockMovements.id,
				movementType: stockMovements.movementType,
				qtyMilliDelta: stockMovements.qtyMilliDelta,
				unitCostIdr: stockMovements.unitCostIdr,
				totalCostIdr: stockMovements.totalCostIdr,
				stockQtyMilliAfter: stockMovements.stockQtyMilliAfter,
				stockTotalCostIdrAfter: stockMovements.stockTotalCostIdrAfter,
				tierDetailJson: stockMovements.tierDetailJson,
				notes: stockMovements.notes,
				occurredAt: stockMovements.occurredAt,
				actorName: users.displayName,
			})
			.from(stockMovements)
			.innerJoin(users, eq(users.id, stockMovements.actorUserId))
			.where(
				and(
					eq(stockMovements.storeId, storeId),
					eq(stockMovements.productId, productId),
				),
			)
			.orderBy(desc(stockMovements.occurredAt))
			.limit(80);

		return rows.map((r) => ({
			id: r.id,
			movementType: r.movementType,
			qtyMilliDelta: r.qtyMilliDelta.toString(),
			qtyDeltaDisplay: formatQtyMilli(r.qtyMilliDelta),
			unitCostIdr: r.unitCostIdr.toString(),
			totalCostIdr: r.totalCostIdr.toString(),
			stockQtyMilliAfter: r.stockQtyMilliAfter.toString(),
			stockAfterDisplay: formatQtyMilli(r.stockQtyMilliAfter),
			stockTotalCostIdrAfter: r.stockTotalCostIdrAfter.toString(),
			tierDetailJson: r.tierDetailJson as JsonValue | null,
			notes: r.notes,
			occurredAt: r.occurredAt.toISOString(),
			actorName: r.actorName,
		}));
	});
}
