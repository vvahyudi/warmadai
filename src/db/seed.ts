import { eq } from "drizzle-orm";
import { calculateMonthlyRentIdr } from "../domain/contract";
import { mulDivRound } from "../domain/money";
import { QTY_SCALE } from "../domain/uom";
import { hashPin } from "../server/auth";
import { withDbTransaction } from "./index";
import {
	accountingPeriods,
	customers,
	productCategories,
	products,
	productUnits,
	quickPadItems,
	rentContracts,
	stores,
	suppliers,
	users,
	wallets,
} from "./schema";

interface SeedUnit {
	tierOrder: number;
	unitName: string;
	conversionMilli: bigint;
	onHandPackQty: bigint;
	priceRegularIdr: bigint;
	priceMemberIdr: bigint | null;
	barcode?: string;
}

interface SeedProduct {
	category: string;
	skuCode: string;
	barcode?: string;
	name: string;
	productType: "DISCRETE_MULTI_UOM" | "BULK_CURAH" | "DIGITAL";
	baseUnitName: string;
	hppPerBaseIdr: bigint;
	minStockMilli: bigint;
	units: SeedUnit[];
	quickPads: Array<{
		unitName: string;
		label: string;
		presetMode: "UNIT_QTY" | "BULK_RUPIAH";
		presetQtyMilli?: bigint;
		presetRupiahIdr?: bigint;
	}>;
}

const STARTER_PRODUCTS: SeedProduct[] = [
	{
		category: "Rokok",
		skuCode: "RKK-SRY16",
		barcode: "8998989100161",
		name: "Gudang Garam Surya 16",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Batang",
		hppPerBaseIdr: 2_050n,
		minStockMilli: 80_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Batang",
				conversionMilli: 1_000n,
				onHandPackQty: 8_000n,
				priceRegularIdr: 2_500n,
				priceMemberIdr: 2_500n,
			},
			{
				tierOrder: 1,
				unitName: "Bungkus",
				conversionMilli: 16_000n,
				onHandPackQty: 4n,
				priceRegularIdr: 35_000n,
				priceMemberIdr: 34_000n,
				barcode: "8998989100162",
			},
			{
				tierOrder: 2,
				unitName: "Slop",
				conversionMilli: 160_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 340_000n,
				priceMemberIdr: 335_000n,
			},
		],
		quickPads: [
			{ unitName: "Batang", label: "Surya 16 (1 Btg)", presetMode: "UNIT_QTY" },
			{
				unitName: "Bungkus",
				label: "Surya 16 (1 Bks)",
				presetMode: "UNIT_QTY",
			},
		],
	},
	{
		category: "Rokok",
		skuCode: "RKK-AML16",
		barcode: "8999909000161",
		name: "Sampoerna A Mild 16",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Batang",
		hppPerBaseIdr: 2_100n,
		minStockMilli: 80_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Batang",
				conversionMilli: 1_000n,
				onHandPackQty: 6_000n,
				priceRegularIdr: 2_500n,
				priceMemberIdr: 2_500n,
			},
			{
				tierOrder: 1,
				unitName: "Bungkus",
				conversionMilli: 16_000n,
				onHandPackQty: 3n,
				priceRegularIdr: 36_000n,
				priceMemberIdr: 35_000n,
			},
			{
				tierOrder: 2,
				unitName: "Slop",
				conversionMilli: 160_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 350_000n,
				priceMemberIdr: 345_000n,
			},
		],
		quickPads: [
			{ unitName: "Batang", label: "A Mild (1 Btg)", presetMode: "UNIT_QTY" },
			{ unitName: "Bungkus", label: "A Mild (1 Bks)", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Rokok",
		skuCode: "RKK-DJS12",
		name: "Djarum Super 12",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Batang",
		hppPerBaseIdr: 2_000n,
		minStockMilli: 60_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Batang",
				conversionMilli: 1_000n,
				onHandPackQty: 4_000n,
				priceRegularIdr: 2_500n,
				priceMemberIdr: 2_500n,
			},
			{
				tierOrder: 1,
				unitName: "Bungkus",
				conversionMilli: 12_000n,
				onHandPackQty: 3n,
				priceRegularIdr: 26_000n,
				priceMemberIdr: 25_000n,
			},
			{
				tierOrder: 2,
				unitName: "Slop",
				conversionMilli: 120_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 252_000n,
				priceMemberIdr: 248_000n,
			},
		],
		quickPads: [
			{ unitName: "Batang", label: "Super 12 (1 Btg)", presetMode: "UNIT_QTY" },
			{
				unitName: "Bungkus",
				label: "Super 12 (1 Bks)",
				presetMode: "UNIT_QTY",
			},
		],
	},
	{
		category: "Gas LPG & Galon",
		skuCode: "GAS-LPG3",
		name: "Gas LPG 3 Kg (Tukar Isi)",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Tabung",
		hppPerBaseIdr: 18_000n,
		minStockMilli: 5_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Tabung",
				conversionMilli: 1_000n,
				onHandPackQty: 20_000n,
				priceRegularIdr: 22_000n,
				priceMemberIdr: 21_000n,
			},
		],
		quickPads: [
			{ unitName: "Tabung", label: "Gas LPG 3 Kg", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Gas LPG & Galon",
		skuCode: "GLN-AQUA19",
		name: "Galon Aqua 19L (Tukar)",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Galon",
		hppPerBaseIdr: 17_000n,
		minStockMilli: 5_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Galon",
				conversionMilli: 1_000n,
				onHandPackQty: 18_000n,
				priceRegularIdr: 21_000n,
				priceMemberIdr: 20_000n,
			},
		],
		quickPads: [
			{ unitName: "Galon", label: "Tukar Galon Aqua", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Bensin Eceran",
		skuCode: "BNS-PRTL",
		name: "Bensin Eceran Pertalite",
		productType: "BULK_CURAH",
		baseUnitName: "Liter",
		hppPerBaseIdr: 10_500n,
		minStockMilli: 15_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Liter",
				conversionMilli: 1_000n,
				onHandPackQty: 60_000n,
				priceRegularIdr: 12_000n,
				priceMemberIdr: 12_000n,
			},
		],
		quickPads: [
			{
				unitName: "Liter",
				label: "Bensin Rp 10rb",
				presetMode: "BULK_RUPIAH",
				presetRupiahIdr: 10_000n,
			},
			{
				unitName: "Liter",
				label: "Bensin Rp 15rb",
				presetMode: "BULK_RUPIAH",
				presetRupiahIdr: 15_000n,
			},
			{
				unitName: "Liter",
				label: "Bensin Rp 20rb",
				presetMode: "BULK_RUPIAH",
				presetRupiahIdr: 20_000n,
			},
		],
	},
	{
		category: "Sembako & Curah",
		skuCode: "SMB-BRS01",
		name: "Beras Pulen Medium",
		productType: "BULK_CURAH",
		baseUnitName: "Kg",
		hppPerBaseIdr: 12_800n,
		minStockMilli: 15_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Kg",
				conversionMilli: 1_000n,
				onHandPackQty: 12_000n,
				priceRegularIdr: 14_500n,
				priceMemberIdr: 14_000n,
			},
			{
				tierOrder: 1,
				unitName: "1/4 Kg",
				conversionMilli: 250n,
				onHandPackQty: 0n,
				priceRegularIdr: 4_000n,
				priceMemberIdr: 3_750n,
			},
			{
				tierOrder: 2,
				unitName: "1/2 Kg",
				conversionMilli: 500n,
				onHandPackQty: 0n,
				priceRegularIdr: 7_500n,
				priceMemberIdr: 7_000n,
			},
			{
				tierOrder: 3,
				unitName: "Karung 25 Kg",
				conversionMilli: 25_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 350_000n,
				priceMemberIdr: 345_000n,
			},
		],
		quickPads: [
			{ unitName: "Kg", label: "Beras 1 Kg", presetMode: "UNIT_QTY" },
			{ unitName: "1/2 Kg", label: "Beras 1/2 Kg", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Sembako & Curah",
		skuCode: "SMB-TLR01",
		name: "Telur Ayam Negeri",
		productType: "BULK_CURAH",
		baseUnitName: "Kg",
		hppPerBaseIdr: 26_000n,
		minStockMilli: 5_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Kg",
				conversionMilli: 1_000n,
				onHandPackQty: 5_000n,
				priceRegularIdr: 29_000n,
				priceMemberIdr: 28_000n,
			},
			{
				tierOrder: 1,
				unitName: "1/4 Kg",
				conversionMilli: 250n,
				onHandPackQty: 0n,
				priceRegularIdr: 7_500n,
				priceMemberIdr: 7_500n,
			},
			{
				tierOrder: 2,
				unitName: "1/2 Kg",
				conversionMilli: 500n,
				onHandPackQty: 0n,
				priceRegularIdr: 15_000n,
				priceMemberIdr: 14_500n,
			},
			{
				tierOrder: 3,
				unitName: "Peti 15 Kg",
				conversionMilli: 15_000n,
				onHandPackQty: 1n,
				priceRegularIdr: 420_000n,
				priceMemberIdr: 415_000n,
			},
		],
		quickPads: [
			{ unitName: "1/4 Kg", label: "Telur 1/4 Kg", presetMode: "UNIT_QTY" },
			{ unitName: "1/2 Kg", label: "Telur 1/2 Kg", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Sembako & Curah",
		skuCode: "SMB-MYK1L",
		name: "MinyakKita 1 Liter",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Pouch",
		hppPerBaseIdr: 15_500n,
		minStockMilli: 6_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Pouch",
				conversionMilli: 1_000n,
				onHandPackQty: 6_000n,
				priceRegularIdr: 17_500n,
				priceMemberIdr: 17_000n,
			},
			{
				tierOrder: 1,
				unitName: "Dus 12",
				conversionMilli: 12_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 204_000n,
				priceMemberIdr: 200_000n,
			},
		],
		quickPads: [
			{ unitName: "Pouch", label: "MinyakKita 1L", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Sembako & Curah",
		skuCode: "SMB-GLA01",
		name: "Gula Pasir Curah",
		productType: "BULK_CURAH",
		baseUnitName: "Kg",
		hppPerBaseIdr: 16_000n,
		minStockMilli: 10_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Kg",
				conversionMilli: 1_000n,
				onHandPackQty: 8_000n,
				priceRegularIdr: 18_000n,
				priceMemberIdr: 17_500n,
			},
			{
				tierOrder: 1,
				unitName: "1/4 Kg",
				conversionMilli: 250n,
				onHandPackQty: 0n,
				priceRegularIdr: 5_000n,
				priceMemberIdr: 4_500n,
			},
			{
				tierOrder: 2,
				unitName: "1/2 Kg",
				conversionMilli: 500n,
				onHandPackQty: 0n,
				priceRegularIdr: 9_500n,
				priceMemberIdr: 9_000n,
			},
			{
				tierOrder: 3,
				unitName: "Karung 50 Kg",
				conversionMilli: 50_000n,
				onHandPackQty: 1n,
				priceRegularIdr: 860_000n,
				priceMemberIdr: 850_000n,
			},
		],
		quickPads: [
			{ unitName: "1/2 Kg", label: "Gula 1/2 Kg", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Minuman & Kopi Sachet",
		skuCode: "MNM-KPL01",
		name: "Kopi Kapal Api Mix",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Sachet",
		hppPerBaseIdr: 1_500n,
		minStockMilli: 15_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Sachet",
				conversionMilli: 1_000n,
				onHandPackQty: 6_000n,
				priceRegularIdr: 2_000n,
				priceMemberIdr: 2_000n,
			},
			{
				tierOrder: 1,
				unitName: "Renceng 10",
				conversionMilli: 10_000n,
				onHandPackQty: 5n,
				priceRegularIdr: 18_000n,
				priceMemberIdr: 17_500n,
			},
		],
		quickPads: [
			{ unitName: "Sachet", label: "Kapal Api 1 Sct", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Mie Instan & Snack",
		skuCode: "MIE-IDG01",
		barcode: "089686010947",
		name: "Indomie Goreng Original",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Bungkus",
		hppPerBaseIdr: 2_850n,
		minStockMilli: 20_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Bungkus",
				conversionMilli: 1_000n,
				onHandPackQty: 14_000n,
				priceRegularIdr: 3_500n,
				priceMemberIdr: 3_200n,
			},
			{
				tierOrder: 1,
				unitName: "Dus 40",
				conversionMilli: 40_000n,
				onHandPackQty: 3n,
				priceRegularIdr: 128_000n,
				priceMemberIdr: 125_000n,
			},
		],
		quickPads: [
			{ unitName: "Bungkus", label: "Indomie Goreng", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Minuman & Kopi Sachet",
		skuCode: "MNM-LMN600",
		name: "Le Minerale 600ml",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Botol",
		hppPerBaseIdr: 2_400n,
		minStockMilli: 12_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Botol",
				conversionMilli: 1_000n,
				onHandPackQty: 10_000n,
				priceRegularIdr: 3_500n,
				priceMemberIdr: 3_000n,
			},
			{
				tierOrder: 1,
				unitName: "Dus 24",
				conversionMilli: 24_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 72_000n,
				priceMemberIdr: 70_000n,
			},
		],
		quickPads: [
			{ unitName: "Botol", label: "Le Minerale 600ml", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Minuman & Kopi Sachet",
		skuCode: "MNM-TPC350",
		name: "Teh Pucuk Harum 350ml",
		productType: "DISCRETE_MULTI_UOM",
		baseUnitName: "Botol",
		hppPerBaseIdr: 2_900n,
		minStockMilli: 12_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Botol",
				conversionMilli: 1_000n,
				onHandPackQty: 8_000n,
				priceRegularIdr: 4_000n,
				priceMemberIdr: 3_500n,
			},
			{
				tierOrder: 1,
				unitName: "Dus 24",
				conversionMilli: 24_000n,
				onHandPackQty: 2n,
				priceRegularIdr: 84_000n,
				priceMemberIdr: 82_000n,
			},
		],
		quickPads: [
			{ unitName: "Botol", label: "Teh Pucuk 350ml", presetMode: "UNIT_QTY" },
		],
	},
	{
		category: "Pulsa & Token",
		skuCode: "DGT-TKN20",
		name: "Token Listrik 20rb",
		productType: "DIGITAL",
		baseUnitName: "Transaksi",
		hppPerBaseIdr: 20_500n,
		minStockMilli: 5_000n,
		units: [
			{
				tierOrder: 0,
				unitName: "Transaksi",
				conversionMilli: 1_000n,
				onHandPackQty: 40_000n,
				priceRegularIdr: 23_000n,
				priceMemberIdr: 22_500n,
			},
		],
		quickPads: [
			{
				unitName: "Transaksi",
				label: "Token PLN 20rb",
				presetMode: "UNIT_QTY",
			},
		],
	},
];

async function seed() {
	await withDbTransaction(async (tx) => {
		const existingStores = await tx.select().from(stores).limit(1);
		if (existingStores.length > 0) {
			console.log("Database Warmadai sudah terisi. Seed dilewati.");
			return;
		}

		const [store] = await tx
			.insert(stores)
			.values({
				name: "Warung Madura Barokah 24 Jam",
				address: "Jl. Raya Utama No. 12",
				phone: "0812-0000-0000",
				timezone: "Asia/Jakarta",
				hppMethod: "MOVING_AVERAGE",
				defaultClosingCycle: "MONTHLY",
				distributionMode: "PROFIT_SHARE",
				ownerRatioBps: 5000,
				keeperRatioBps: 5000,
				dailyMealAllowanceIdr: 30_000n,
				lossPolicy: "OWNER_ABSORBS",
			})
			.returning();

		const juraganPin = await hashPin("123456");
		const rohmanPin = await hashPin("111111");
		const fajarPin = await hashPin("222222");

		await tx.insert(users).values([
			{
				storeId: store.id,
				username: "juragan",
				displayName: "H. Ahmad (Juragan)",
				role: "JURAGAN",
				pinHash: juraganPin.hashHex,
				pinSalt: juraganPin.saltHex,
				profitShareWeightBps: 0,
				fixedSalaryIdr: 0n,
			},
			{
				storeId: store.id,
				username: "rohman",
				displayName: "Cak Rohman (Penjaga 1)",
				role: "PENJAGA",
				pinHash: rohmanPin.hashHex,
				pinSalt: rohmanPin.saltHex,
				profitShareWeightBps: 5000,
				fixedSalaryIdr: 1_500_000n,
			},
			{
				storeId: store.id,
				username: "fajar",
				displayName: "Cak Fajar (Penjaga 2)",
				role: "PENJAGA",
				pinHash: fajarPin.hashHex,
				pinSalt: fajarPin.saltHex,
				profitShareWeightBps: 5000,
				fixedSalaryIdr: 1_500_000n,
			},
		]);

		const openingWallets = {
			KAS_LACI: 2_000_000n,
			REKENING_JURAGAN: 5_000_000n,
			CELENGAN: 1_000_000n,
			TRANSITORIS: 0n,
		};

		await tx.insert(wallets).values([
			{
				storeId: store.id,
				code: "KAS_LACI",
				name: "Kas Laci",
				balanceIdr: openingWallets.KAS_LACI,
			},
			{
				storeId: store.id,
				code: "REKENING_JURAGAN",
				name: "Rekening Juragan",
				balanceIdr: openingWallets.REKENING_JURAGAN,
			},
			{
				storeId: store.id,
				code: "CELENGAN",
				name: "Celengan / Brankas Toko",
				balanceIdr: openingWallets.CELENGAN,
			},
			{
				storeId: store.id,
				code: "TRANSITORIS",
				name: "Transitoris / Setoran",
				balanceIdr: openingWallets.TRANSITORIS,
			},
		]);

		const categoryDefs = [
			{ name: "Rokok", isHighRiskCycleCount: true, sortOrder: 1 },
			{ name: "Gas LPG & Galon", isHighRiskCycleCount: true, sortOrder: 2 },
			{ name: "Bensin Eceran", isHighRiskCycleCount: true, sortOrder: 3 },
			{ name: "Sembako & Curah", isHighRiskCycleCount: false, sortOrder: 4 },
			{
				name: "Minuman & Kopi Sachet",
				isHighRiskCycleCount: false,
				sortOrder: 5,
			},
			{ name: "Mie Instan & Snack", isHighRiskCycleCount: false, sortOrder: 6 },
			{ name: "Pulsa & Token", isHighRiskCycleCount: false, sortOrder: 7 },
		];

		const insertedCats = await tx
			.insert(productCategories)
			.values(categoryDefs.map((c) => ({ storeId: store.id, ...c })))
			.returning();
		const catMap = new Map(insertedCats.map((c) => [c.name, c.id]));

		let totalOpeningInventoryIdr = 0n;
		let quickPadOrder = 1;

		for (const p of STARTER_PRODUCTS) {
			const categoryId = catMap.get(p.category);
			if (!categoryId) {
				continue;
			}

			const totalBaseMilli = p.units.reduce((sum, u) => {
				if (u.tierOrder === 0) {
					return sum + u.onHandPackQty;
				}
				if (u.conversionMilli < QTY_SCALE) {
					return sum;
				}
				return sum + u.onHandPackQty * u.conversionMilli;
			}, 0n);

			const totalCostIdr = mulDivRound(
				totalBaseMilli,
				p.hppPerBaseIdr,
				QTY_SCALE,
			);
			totalOpeningInventoryIdr += totalCostIdr;

			const [createdProd] = await tx
				.insert(products)
				.values({
					storeId: store.id,
					categoryId,
					skuCode: p.skuCode,
					barcode: p.barcode ?? null,
					name: p.name,
					productType: p.productType,
					baseUnitName: p.baseUnitName,
					stockQtyMilli: totalBaseMilli,
					stockTotalCostIdr: totalCostIdr,
					currentHppPerBaseIdr: p.hppPerBaseIdr,
					lastPurchaseCostPerBaseIdr: p.hppPerBaseIdr,
					minStockMilli: p.minStockMilli,
				})
				.returning();

			const createdUnits = await tx
				.insert(productUnits)
				.values(
					p.units.map((u) => ({
						storeId: store.id,
						productId: createdProd.id,
						tierOrder: u.tierOrder,
						unitName: u.unitName,
						conversionMilli: u.conversionMilli,
						onHandPackQty: u.onHandPackQty,
						priceRegularIdr: u.priceRegularIdr,
						priceMemberIdr: u.priceMemberIdr,
						barcode: u.barcode ?? null,
					})),
				)
				.returning();

			const unitByName = new Map(createdUnits.map((u) => [u.unitName, u]));
			for (const qp of p.quickPads) {
				const unit = unitByName.get(qp.unitName);
				if (!unit) {
					continue;
				}
				await tx.insert(quickPadItems).values({
					storeId: store.id,
					productId: createdProd.id,
					productUnitId: unit.id,
					label: qp.label,
					presetMode: qp.presetMode,
					presetQtyMilli: qp.presetQtyMilli ?? 1000n,
					presetRupiahIdr: qp.presetRupiahIdr ?? null,
					sortOrder: quickPadOrder++,
				});
			}
		}

		const totalWalletsOpening =
			openingWallets.KAS_LACI +
			openingWallets.REKENING_JURAGAN +
			openingWallets.CELENGAN +
			openingWallets.TRANSITORIS;
		const openingCapitalIdr = totalOpeningInventoryIdr + totalWalletsOpening;

		const now = new Date();
		const periodCode = `${now.getFullYear()}-P${String(now.getMonth() + 1).padStart(2, "0")}`;

		await tx.insert(accountingPeriods).values({
			storeId: store.id,
			periodCode,
			periodType: "MONTHLY",
			startAt: now,
			status: "OPEN",
			openingCapitalIdr,
			openingInventoryIdr: totalOpeningInventoryIdr,
			openingWalletsJson: {
				KAS_LACI: openingWallets.KAS_LACI.toString(),
				REKENING_JURAGAN: openingWallets.REKENING_JURAGAN.toString(),
				CELENGAN: openingWallets.CELENGAN.toString(),
				TRANSITORIS: openingWallets.TRANSITORIS.toString(),
			},
			openingReceivablesIdr: 0n,
			openingKeeperCarryoverIdr: 0n,
			openingPayablesIdr: 0n,
			capitalAdjustmentsIdr: 0n,
		});

		await tx.insert(customers).values([
			{
				storeId: store.id,
				name: "Bu Siti (Warung Nasi Sebelah)",
				phone: "0813-1111-2222",
				addressNote: "Sebelah kanan kios",
				isSubscriber: true,
				creditLimitIdr: 500_000n,
			},
			{
				storeId: store.id,
				name: "Pak Bambang (Bengkel)",
				phone: "0815-3333-4444",
				addressNote: "Depan gang RT 03",
				isSubscriber: false,
				creditLimitIdr: 300_000n,
			},
		]);

		await tx.insert(suppliers).values([
			{
				storeId: store.id,
				name: "Grosir Sembako & Rokok Jaya",
				salesRepName: "Mas Hendra",
				phone: "0812-5555-6666",
				defaultTermDays: 7,
			},
			{
				storeId: store.id,
				name: "Pangkalan LPG & Galon Mandiri",
				salesRepName: "Pak Yanto",
				phone: "0812-7777-8888",
				defaultTermDays: 3,
			},
		]);

		const contractStart = new Date(now.getFullYear(), now.getMonth(), 1);
		const contractEnd = new Date(now.getFullYear() + 1, now.getMonth(), 0);
		const totalRent = 24_000_000n;
		await tx.insert(rentContracts).values({
			storeId: store.id,
			landlordName: "H. Mukhlis (Pemilik Kios)",
			propertyNote: "Kios 4x8m pinggir jalan utama",
			totalRentIdr: totalRent,
			startDate: contractStart.toISOString().slice(0, 10),
			endDate: contractEnd.toISOString().slice(0, 10),
			durationMonths: 12,
			monthlyAmortizationIdr: calculateMonthlyRentIdr(totalRent, 12),
			paidBy: "JURAGAN",
			costAllocation: "SHARED_PROFIT_DEDUCTION",
			reminderDaysBefore: 90,
		});

		const checkStore = await tx
			.select()
			.from(stores)
			.where(eq(stores.id, store.id));
		console.log(
			`Seed Warmadai selesai: ${checkStore[0]?.name} | Modal Awal = Rp ${openingCapitalIdr.toString()} (Stok Rp ${totalOpeningInventoryIdr.toString()} + Kas 4 Dompet Rp ${totalWalletsOpening.toString()})`,
		);
	});
}

seed()
	.then(() => process.exit(0))
	.catch((err) => {
		console.error("Gagal seed Warmadai:", err);
		process.exit(1);
	});
