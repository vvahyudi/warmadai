import { describe, expect, test } from "bun:test";
import {
	addStockToTiers,
	bulkRupiahToBaseMilli,
	calculateOpnameFromMultiUnits,
	computeTotalBaseMilli,
	deductStockWithAutoBreak,
	formatTierBreakdown,
	type ProductUnitTier,
} from "#/domain/uom";

const createRokokTiers = (
	slops: bigint,
	packs: bigint,
	sticksMilli: bigint,
): ProductUnitTier[] => [
	{
		id: "u-btg",
		tierOrder: 0,
		unitName: "Batang",
		conversionMilli: 1_000n,
		onHandPackQty: sticksMilli,
		priceRegularIdr: 2_500n,
		priceMemberIdr: 2_500n,
	},
	{
		id: "u-bks",
		tierOrder: 1,
		unitName: "Bungkus",
		conversionMilli: 12_000n,
		onHandPackQty: packs,
		priceRegularIdr: 26_000n,
		priceMemberIdr: 25_000n,
	},
	{
		id: "u-slp",
		tierOrder: 2,
		unitName: "Slop",
		conversionMilli: 120_000n,
		onHandPackQty: slops,
		priceRegularIdr: 252_000n,
		priceMemberIdr: 248_000n,
	},
];

describe("Modul A & F: Multi-Satuan, Auto-Break Stock Rekursif, Curah, & Opname", () => {
	test("Auto-Break bertingkat: 2 Slop + 0 Bungkus + 2 Batang jual 5 Batang -> pecah 1 Slop & 1 Bungkus", () => {
		const initial = createRokokTiers(2n, 0n, 2_000n);
		expect(computeTotalBaseMilli(initial)).toBe(242_000n);

		const res = deductStockWithAutoBreak({
			tiers: initial,
			unitId: "u-btg",
			qtyUnitMilli: 5_000n,
		});

		expect(res.newTotalBaseMilli).toBe(237_000n);
		expect(res.autoBreakEvents.length).toBe(2);
		expect(res.autoBreakEvents[0].fromUnitName).toBe("Slop");
		expect(res.autoBreakEvents[1].fromUnitName).toBe("Bungkus");
		expect(formatTierBreakdown(res.updatedTiers, "Batang")).toBe(
			"1 Slop + 9 Bungkus + 9 Batang",
		);
	});

	test("Penjualan curah nominal Rupiah (Bensin Rp 10.000 @ Rp 12.000/L)", () => {
		const qtyBaseMilli = bulkRupiahToBaseMilli(10_000n, 12_000n);
		expect(qtyBaseMilli).toBe(833n);
	});

	test("Kalkulator Input Opname Multi-Satuan: 3 Slop + 4 Bungkus + 6 Batang = 414 Batang", () => {
		const tiers = createRokokTiers(0n, 0n, 0n);
		const res = calculateOpnameFromMultiUnits({
			tiers,
			inputs: [
				{
					unitId: "u-slp",
					unitName: "Slop",
					conversionMilli: 120_000n,
					qtyInputMilli: 3_000n,
				},
				{
					unitId: "u-bks",
					unitName: "Bungkus",
					conversionMilli: 12_000n,
					qtyInputMilli: 4_000n,
				},
				{
					unitId: "u-btg",
					unitName: "Batang",
					conversionMilli: 1_000n,
					qtyInputMilli: 6_000n,
				},
			],
			hppPerBaseIdr: 2_000n,
		});

		expect(res.physicalBaseMilli).toBe(414_000n);
		expect(res.physicalValueIdr).toBe(828_000n);
		expect(formatTierBreakdown(res.updatedTiers, "Batang")).toBe(
			"3 Slop + 4 Bungkus + 6 Batang",
		);
	});

	test("Restock menambah kemasan di tier yang sesuai tanpa merusak total base", () => {
		const tiers = createRokokTiers(1n, 2n, 3_000n);
		const res = addStockToTiers({
			tiers,
			unitId: "u-slp",
			qtyUnitMilli: 2_000n,
		});
		expect(res.addedBaseMilli).toBe(240_000n);
		expect(res.newTotalBaseMilli).toBe(387_000n);
		expect(formatTierBreakdown(res.updatedTiers, "Batang")).toBe(
			"3 Slop + 2 Bungkus + 3 Batang",
		);
	});
});
