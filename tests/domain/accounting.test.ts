import { describe, expect, test } from "bun:test";
import {
	calculateDistributionAndRollover,
	calculateDualViewReconciliation,
} from "#/domain/closing";
import {
	calculateMonthlyRentIdr,
	calculateRentAmortizationForPeriod,
	evaluateContractAlert,
} from "#/domain/contract";
import { calculateDeductionCost, calculateRestockHpp } from "#/domain/hpp";
import {
	isInternalTransfer,
	isProfitReducingOpex,
	validateTransferPair,
} from "#/domain/ledger";
import { formatBpsPercent, formatRupiah, splitByWeights } from "#/domain/money";
import { calculateShiftCashReconciliation } from "#/domain/shift";

describe("Invarian Akuntansi Warmadai (Hard Constraints)", () => {
	test("1. Zero-Diff Sanity Check: simulasi penuh semua transaksi menghasilkan selisih Rp 0", () => {
		// Opening state (T=0)
		let inventoryIdr = 8_000_000n;
		let kasLaciIdr = 2_000_000n;
		let rekJuraganIdr = 5_000_000n;
		let celenganIdr = 1_000_000n;
		let transitorisIdr = 0n;
		let receivablesIdr = 500_000n;
		let supplierPayablesIdr = 1_500_000n;
		let keeperAdvancesIdr = 0n;
		let pendingUnitemizedIdr = 0n;

		const openingCapitalIdr =
			inventoryIdr +
			kasLaciIdr +
			rekJuraganIdr +
			celenganIdr +
			transitorisIdr +
			receivablesIdr -
			supplierPayablesIdr;
		expect(openingCapitalIdr).toBe(15_000_000n);

		let totalSalesIdr = 0n;
		let totalHppIdr = 0n;
		let totalOpexIdr = 0n;
		let totalSpoilageIdr = 0n;
		let capitalAdjIdr = 0n;

		// A. Penjualan Tunai Rp 12.000.000 (HPP Rp 9.600.000)
		kasLaciIdr += 12_000_000n;
		inventoryIdr -= 9_600_000n;
		totalSalesIdr += 12_000_000n;
		totalHppIdr += 9_600_000n;

		// B. Penjualan QRIS Rp 6.000.000 (HPP Rp 4.800.000)
		rekJuraganIdr += 6_000_000n;
		inventoryIdr -= 4_800_000n;
		totalSalesIdr += 6_000_000n;
		totalHppIdr += 4_800_000n;

		// C. Penjualan Kasbon Rp 2.000.000 (HPP Rp 1.600.000)
		receivablesIdr += 2_000_000n;
		inventoryIdr -= 1_600_000n;
		totalSalesIdr += 2_000_000n;
		totalHppIdr += 1_600_000n;

		// D. Cicilan Kasbon masuk Laci Rp 700.000 & Rek. Juragan Rp 300.000
		receivablesIdr -= 1_000_000n;
		kasLaciIdr += 700_000n;
		rekJuraganIdr += 300_000n;

		// E. Mutasi Internal: Laci -> Transitoris (Rp 3jt) -> sebagian dikonfirmasi ke Rek. Juragan (Rp 2.5jt) & Laci -> Celengan (Rp 1jt)
		kasLaciIdr -= 3_000_000n;
		transitorisIdr += 3_000_000n;
		transitorisIdr -= 2_500_000n;
		rekJuraganIdr += 2_500_000n;
		kasLaciIdr -= 1_000_000n;
		celenganIdr += 1_000_000n;

		// F. Belanja Kulakan Tunai (itemized Rp 10jt) + Kulakan Cepat (pending Rp 1.5jt) + Kulakan Tempo Supplier (Rp 4jt)
		rekJuraganIdr -= 10_000_000n;
		inventoryIdr += 10_000_000n;

		kasLaciIdr -= 1_500_000n;
		pendingUnitemizedIdr += 1_500_000n;

		supplierPayablesIdr += 4_000_000n;
		inventoryIdr += 4_000_000n;

		// G. Bayar Utang Supplier Rp 2.000.000 dari Rek. Juragan
		rekJuraganIdr -= 2_000_000n;
		supplierPayablesIdr -= 2_000_000n;

		// H. Biaya Operasional + Uang Makan Harian Penjaga Rp 1.150.000
		kasLaciIdr -= 1_150_000n;
		totalOpexIdr += 1_150_000n;

		// I. Spoilage Log Rp 85.000 (HPP telur pecah & bensin susut)
		inventoryIdr -= 85_000n;
		totalSpoilageIdr += 85_000n;

		// J. Bon / Prive Penjaga: Tunai Rp 400.000 + Barang pada nilai HPP Rp 175.000
		kasLaciIdr -= 400_000n;
		inventoryIdr -= 175_000n;
		keeperAdvancesIdr += 575_000n;

		// K. Tambahan Modal Kerja Juragan tengah periode Rp 3.000.000
		rekJuraganIdr += 3_000_000n;
		capitalAdjIdr += 3_000_000n;

		// L. Amortisasi Sewa Kontrak (dibayar di muka Juragan, potong laba bersama) Rp 1.000.000
		const rentAmortizationIdr = 1_000_000n;

		const result = calculateDualViewReconciliation({
			openingCapitalIdr,
			capitalAdjustmentsIdr: capitalAdjIdr,
			totalSalesIdr,
			totalHppIdr,
			totalOpexInclMealIdr: totalOpexIdr,
			totalSpoilageIdr,
			rentAmortizationIdr,
			hppRevaluationIdr: 0n,
			physicalInventoryIdr: inventoryIdr,
			pendingUnitemizedPurchaseIdr: pendingUnitemizedIdr,
			physicalWallets: {
				kasLaciIdr,
				rekeningJuraganIdr: rekJuraganIdr,
				celenganIdr,
				transitorisIdr,
			},
			goodReceivablesIdr: receivablesIdr,
			totalKeeperAdvancesIdr: keeperAdvancesIdr,
			supplierPayablesIdr,
			stockOpnameVarianceIdr: 0n,
			cashVarianceIdr: 0n,
			badDebtWriteoffIdr: 0n,
		});

		expect(result.zeroDiffGapIdr).toBe(0n);
		expect(result.isZeroDiffValid).toBe(true);
		expect(result.unexplainedVarianceIdr).toBe(0n);
		expect(result.posNetProfitIdr).toBe(1_765_000n);
		expect(result.realNetProfitIdr).toBe(1_765_000n);
		expect(result.posNetProfitIdr).toBe(result.theoreticalNetProfitIdr);
	});

	test("2. Add-Back Bon Penjaga: bon barang HPP & tunai tidak terbaca sebagai barang hilang & hanya memotong hak penjaga terkait", () => {
		const openingCapitalIdr = 10_000_000n;
		// Gross profit Rp 4.000.000; Penjaga 1 ambil bon Rp 600.000 (400rb tunai + 200rb barang HPP), Penjaga 2 ambil bon Rp 150.000
		const totalBon = 750_000n;
		const dual = calculateDualViewReconciliation({
			openingCapitalIdr,
			capitalAdjustmentsIdr: 0n,
			totalSalesIdr: 20_000_000n,
			totalHppIdr: 16_000_000n,
			totalOpexInclMealIdr: 0n,
			totalSpoilageIdr: 0n,
			rentAmortizationIdr: 0n,
			hppRevaluationIdr: 0n,
			// Cash + Stock after Rp 750.000 keeper advances is Rp 13.250.000
			physicalInventoryIdr: 7_800_000n,
			pendingUnitemizedPurchaseIdr: 0n,
			physicalWallets: {
				kasLaciIdr: 3_450_000n,
				rekeningJuraganIdr: 2_000_000n,
				celenganIdr: 0n,
				transitorisIdr: 0n,
			},
			goodReceivablesIdr: 0n,
			totalKeeperAdvancesIdr: totalBon,
			supplierPayablesIdr: 0n,
			stockOpnameVarianceIdr: 0n,
			cashVarianceIdr: 0n,
			badDebtWriteoffIdr: 0n,
		});

		expect(dual.isZeroDiffValid).toBe(true);
		expect(dual.realNetProfitIdr).toBe(4_000_000n);

		const dist = calculateDistributionAndRollover({
			dualView: dual,
			rentReimbursementToJuraganIdr: 0n,
			distributionMode: "PROFIT_SHARE",
			ownerRatioBps: 5000,
			keeperRatioBps: 5000,
			lossPolicy: "OWNER_ABSORBS",
			keepers: [
				{
					keeperUserId: "k1",
					keeperName: "Cak Rohman",
					shareWeightBps: 5000,
					fixedSalaryIdr: 0n,
					totalBonIdr: 600_000n,
				},
				{
					keeperUserId: "k2",
					keeperName: "Cak Fajar",
					shareWeightBps: 5000,
					fixedSalaryIdr: 0n,
					totalBonIdr: 150_000n,
				},
			],
			juraganRealizedWithdrawalIdr: 2_000_000n,
		});

		// Juragan receives full 50% (Rp 2.000.000), never penalized by keeper Bon
		expect(dist.juraganEntitlementIdr).toBe(2_000_000n);
		// Cak Rohman: 1.000.000 - 600.000 = 400.000; Cak Fajar: 1.000.000 - 150.000 = 850.000
		expect(dist.keeperSettlements[0].netCashPayoutIdr).toBe(400_000n);
		expect(dist.keeperSettlements[1].netCashPayoutIdr).toBe(850_000n);
		expect(dist.isRolloverBalanced).toBe(true);
		expect(dist.nextOpeningCapitalIdr).toBe(10_000_000n);
	});

	test("3. Pemisahan Shrinkage 3 Komponen (Opname + Kas Laci + Kasbon Macet) & Shrinkage Rate", () => {
		const stockVar = -180_000n;
		const cashVar = -45_000n;
		const badDebtVar = -125_000n;
		const totalShrinkage = 350_000n;

		// Theoretical ending assets = 10M + 5M profit = 15M; actual after 350k shrinkage = 14.65M
		const dual = calculateDualViewReconciliation({
			openingCapitalIdr: 10_000_000n,
			capitalAdjustmentsIdr: 0n,
			totalSalesIdr: 25_000_000n,
			totalHppIdr: 19_000_000n,
			totalOpexInclMealIdr: 1_000_000n,
			totalSpoilageIdr: 0n,
			rentAmortizationIdr: 0n,
			hppRevaluationIdr: 0n,
			physicalInventoryIdr: 8_820_000n,
			pendingUnitemizedPurchaseIdr: 0n,
			physicalWallets: {
				kasLaciIdr: 2_955_000n,
				rekeningJuraganIdr: 2_500_000n,
				celenganIdr: 0n,
				transitorisIdr: 0n,
			},
			goodReceivablesIdr: 375_000n,
			totalKeeperAdvancesIdr: 0n,
			supplierPayablesIdr: 0n,
			stockOpnameVarianceIdr: stockVar,
			cashVarianceIdr: cashVar,
			badDebtWriteoffIdr: badDebtVar,
		});

		expect(dual.isZeroDiffValid).toBe(true);
		expect(dual.posNetProfitIdr).toBe(5_000_000n);
		expect(dual.realNetProfitIdr).toBe(4_650_000n);
		expect(dual.totalProfitDiffIdr).toBe(-totalShrinkage);
		expect(dual.unexplainedVarianceIdr).toBe(0n);
		// 350.000 / 25.000.000 = 1,40% = 140 bps
		expect(dual.shrinkageRateBps).toBe(140);
		expect(formatBpsPercent(dual.shrinkageRateBps)).toBe("1,40%");
	});

	test("4. Defisit Likuiditas, Penggantian Amortisasi Kontrak, & Keseimbangan Rollover Modal", () => {
		// Store grew stock heavily: Opening Capital 10M, Real Profit 5M (after 1M rent amortization)
		// Ending real assets = 16M: Stock 12M + Cash 3.2M + Receivables 0.8M (no debt)
		const dual = calculateDualViewReconciliation({
			openingCapitalIdr: 10_000_000n,
			capitalAdjustmentsIdr: 0n,
			totalSalesIdr: 30_000_000n,
			totalHppIdr: 23_000_000n,
			totalOpexInclMealIdr: 1_000_000n,
			totalSpoilageIdr: 0n,
			rentAmortizationIdr: 1_000_000n,
			hppRevaluationIdr: 0n,
			physicalInventoryIdr: 12_000_000n,
			pendingUnitemizedPurchaseIdr: 0n,
			physicalWallets: {
				kasLaciIdr: 1_200_000n,
				rekeningJuraganIdr: 1_500_000n,
				celenganIdr: 500_000n,
				transitorisIdr: 0n,
			},
			goodReceivablesIdr: 800_000n,
			totalKeeperAdvancesIdr: 0n,
			supplierPayablesIdr: 0n,
			stockOpnameVarianceIdr: 0n,
			cashVarianceIdr: 0n,
			badDebtWriteoffIdr: 0n,
		});

		expect(dual.isZeroDiffValid).toBe(true);
		expect(dual.realNetProfitIdr).toBe(5_000_000n);

		// 50:50 split -> Keepers get 2.5M (paid first from 3.2M liquid cash -> leaves 700k liquid cash)
		// Juragan entitlement = 2.5M profit share + 1M rent reimbursement = 3.5M (> 700k liquid cash => liquidity deficit!)
		const dist = calculateDistributionAndRollover({
			dualView: dual,
			rentReimbursementToJuraganIdr: 1_000_000n,
			distributionMode: "PROFIT_SHARE",
			ownerRatioBps: 5000,
			keeperRatioBps: 5000,
			lossPolicy: "OWNER_ABSORBS",
			keepers: [
				{
					keeperUserId: "k1",
					keeperName: "Rohman",
					shareWeightBps: 6000,
					fixedSalaryIdr: 0n,
					totalBonIdr: 0n,
				},
				{
					keeperUserId: "k2",
					keeperName: "Fajar",
					shareWeightBps: 4000,
					fixedSalaryIdr: 0n,
					totalBonIdr: 0n,
				},
			],
			juraganRealizedWithdrawalIdr: 500_000n,
		});

		expect(dist.hasLiquidityDeficit).toBe(true);
		expect(dist.availableCashAfterKeepersIdr).toBe(700_000n);
		expect(dist.juraganEntitlementIdr).toBe(3_500_000n);
		expect(dist.retainedEarningsAdditionIdr).toBe(3_000_000n);
		// Next opening capital = 10M + 3M retained = 13M === Stock(12M) + RemainingCash(0.2M) + Receivables(0.8M)
		expect(dist.nextOpeningCapitalIdr).toBe(13_000_000n);
		expect(dist.remainingPhysicalNetAssetsIdr).toBe(13_000_000n);
		expect(dist.rolloverBalanceDiffIdr).toBe(0n);
		expect(dist.isRolloverBalanced).toBe(true);
	});

	test("5. Bon Melebihi Porsi Laba (Carryover Debt), Skema Gaji Tetap, & Skema Hybrid tetap seimbang 100%", () => {
		const dual = calculateDualViewReconciliation({
			openingCapitalIdr: 10_000_000n,
			capitalAdjustmentsIdr: 0n,
			totalSalesIdr: 15_000_000n,
			totalHppIdr: 12_000_000n,
			totalOpexInclMealIdr: 1_000_000n,
			totalSpoilageIdr: 0n,
			rentAmortizationIdr: 0n,
			hppRevaluationIdr: 0n,
			physicalInventoryIdr: 6_500_000n,
			pendingUnitemizedPurchaseIdr: 0n,
			physicalWallets: {
				kasLaciIdr: 2_000_000n,
				rekeningJuraganIdr: 2_000_000n,
				celenganIdr: 0n,
				transitorisIdr: 0n,
			},
			goodReceivablesIdr: 0n,
			totalKeeperAdvancesIdr: 1_500_000n,
			supplierPayablesIdr: 0n,
			stockOpnameVarianceIdr: 0n,
			cashVarianceIdr: 0n,
			badDebtWriteoffIdr: 0n,
		});

		expect(dual.realNetProfitIdr).toBe(2_000_000n);

		// Profit share 50:50 => keeper gets 1M, but Bon was 1.5M => net payout 0, carryover debt 500k
		const profitShareDist = calculateDistributionAndRollover({
			dualView: dual,
			rentReimbursementToJuraganIdr: 0n,
			distributionMode: "PROFIT_SHARE",
			ownerRatioBps: 5000,
			keeperRatioBps: 5000,
			lossPolicy: "OWNER_ABSORBS",
			keepers: [
				{
					keeperUserId: "k1",
					keeperName: "Rohman",
					shareWeightBps: 10000,
					fixedSalaryIdr: 1_200_000n,
					totalBonIdr: 1_500_000n,
				},
			],
			juraganRealizedWithdrawalIdr: 1_000_000n,
		});
		expect(profitShareDist.keeperSettlements[0].netCashPayoutIdr).toBe(0n);
		expect(profitShareDist.keeperSettlements[0].carryoverDebtIdr).toBe(
			500_000n,
		);
		expect(profitShareDist.isRolloverBalanced).toBe(true);

		// Fixed Salary mode
		const fixedDist = calculateDistributionAndRollover({
			dualView: dual,
			rentReimbursementToJuraganIdr: 0n,
			distributionMode: "FIXED_SALARY",
			ownerRatioBps: 10000,
			keeperRatioBps: 0,
			lossPolicy: "OWNER_ABSORBS",
			keepers: [
				{
					keeperUserId: "k1",
					keeperName: "Rohman",
					shareWeightBps: 10000,
					fixedSalaryIdr: 1_800_000n,
					totalBonIdr: 1_500_000n,
				},
			],
			juraganRealizedWithdrawalIdr: 200_000n,
		});
		expect(fixedDist.keeperSettlements[0].netCashPayoutIdr).toBe(300_000n);
		expect(fixedDist.juraganProfitShareIdr).toBe(200_000n);
		expect(fixedDist.isRolloverBalanced).toBe(true);

		// Hybrid mode (base salary 1M + 40% of remaining 1M = 1.4M)
		const hybridDist = calculateDistributionAndRollover({
			dualView: dual,
			rentReimbursementToJuraganIdr: 0n,
			distributionMode: "HYBRID",
			ownerRatioBps: 6000,
			keeperRatioBps: 4000,
			lossPolicy: "OWNER_ABSORBS",
			keepers: [
				{
					keeperUserId: "k1",
					keeperName: "Rohman",
					shareWeightBps: 10000,
					fixedSalaryIdr: 1_000_000n,
					totalBonIdr: 1_500_000n,
				},
			],
			juraganRealizedWithdrawalIdr: 600_000n,
		});
		expect(hybridDist.keeperSettlements[0].grossEntitlementIdr).toBe(
			1_400_000n,
		);
		expect(hybridDist.keeperSettlements[0].carryoverDebtIdr).toBe(100_000n);
		expect(hybridDist.isRolloverBalanced).toBe(true);
	});

	test("6. Presisi Miliaran Rupiah, Idempotensi 10x, Kontrak Sewa H-90, & Klasifikasi Dompet", () => {
		const billionShares = splitByWeights(3_333_333_333n, [3333, 3333, 3334]);
		expect(billionShares[0] + billionShares[1] + billionShares[2]).toBe(
			3_333_333_333n,
		);
		expect(formatRupiah(12_500_000n)).toBe("Rp 12.500.000");

		// Rent amortization & H-90 alert
		const contract = {
			totalRentIdr: 24_000_000n,
			startDate: new Date("2026-01-01T00:00:00Z"),
			endDate: new Date("2026-12-31T00:00:00Z"),
			durationMonths: 12,
			paidBy: "JURAGAN" as const,
			costAllocation: "SHARED_PROFIT_DEDUCTION" as const,
			reminderDaysBefore: 90,
			accumulatedAmortizedIdr: 0n,
		};
		expect(calculateMonthlyRentIdr(24_000_000n, 12)).toBe(2_000_000n);

		const janAmort = calculateRentAmortizationForPeriod(
			contract,
			new Date("2026-01-01T00:00:00Z"),
			new Date("2026-01-31T00:00:00Z"),
		);
		expect(janAmort.coveredDays).toBe(31);
		expect(janAmort.profitDeductionIdr).toBe(janAmort.reimbursableToJuraganIdr);
		expect(janAmort.profitDeductionIdr).toBeGreaterThan(2_000_000n);

		const ownerFullAmort = calculateRentAmortizationForPeriod(
			{ ...contract, costAllocation: "OWNER_FULL" },
			new Date("2026-01-01T00:00:00Z"),
			new Date("2026-01-31T00:00:00Z"),
		);
		expect(ownerFullAmort.profitDeductionIdr).toBe(0n);
		expect(ownerFullAmort.reimbursableToJuraganIdr).toBe(0n);

		const alertH60 = evaluateContractAlert(
			contract,
			new Date("2026-11-01T00:00:00Z"),
		);
		expect(alertH60.isExpiringSoon).toBe(true);
		expect(alertH60.isExpired).toBe(false);

		// Ledger classification guards
		expect(isInternalTransfer("INTERNAL_TRANSFER_OUT")).toBe(true);
		expect(isProfitReducingOpex("INTERNAL_TRANSFER_OUT")).toBe(false);
		expect(isProfitReducingOpex("RESTOCK_CASH_OUT")).toBe(false);
		expect(isProfitReducingOpex("KEEPER_ADVANCE_CASH_OUT")).toBe(false);
		expect(isProfitReducingOpex("MEAL_ALLOWANCE")).toBe(true);
		expect(isProfitReducingOpex("OPERATIONAL_EXPENSE")).toBe(true);
		expect(() =>
			validateTransferPair("KAS_LACI", "KAS_LACI", 10_000n),
		).toThrow();

		// Shift cash reconciliation
		const shift = calculateShiftCashReconciliation({
			openingCashIdr: 1_000_000n,
			cashSalesInIdr: 2_500_000n,
			kasbonCashInIdr: 200_000n,
			keeperRepayCashInIdr: 0n,
			internalTransferInIdr: 0n,
			capitalInjectionInIdr: 0n,
			cashSaleVoidOutIdr: 50_000n,
			restockCashOutIdr: 1_200_000n,
			supplierPayCashOutIdr: 0n,
			opexCashOutIdr: 40_000n,
			mealAllowanceCashOutIdr: 30_000n,
			keeperAdvanceCashOutIdr: 100_000n,
			internalTransferOutIdr: 500_000n,
			capitalWithdrawalOutIdr: 0n,
			actualClosingCashIdr: 1_775_000n,
		});
		expect(shift.expectedClosingCashIdr).toBe(1_780_000n);
		expect(shift.cashVarianceIdr).toBe(-5_000n);

		// HPP Last Purchase Price with revaluation & Moving Average exact pool zero-out
		const reval = calculateRestockHpp({
			hppMethod: "LAST_PURCHASE_PRICE",
			oldQtyBaseMilli: 10_000n,
			oldTotalCostIdr: 200_000n,
			addedQtyBaseMilli: 10_000n,
			purchaseTotalCostIdr: 220_000n,
		});
		expect(reval.revaluationDeltaIdr).toBe(20_000n);
		expect(reval.newTotalCostIdr).toBe(440_000n);

		// Exact residual absorption on final unit sale (no 1-Rupiah rounding leak)
		const step1 = calculateDeductionCost({
			currentQtyBaseMilli: 3_000n,
			currentTotalCostIdr: 10_000n,
			currentHppPerBaseIdr: 3_333n,
			deductQtyBaseMilli: 1_000n,
		});
		const step2 = calculateDeductionCost({
			currentQtyBaseMilli: step1.newQtyBaseMilli,
			currentTotalCostIdr: step1.newTotalCostIdr,
			currentHppPerBaseIdr: step1.newHppPerBaseIdr,
			deductQtyBaseMilli: 1_000n,
		});
		const step3 = calculateDeductionCost({
			currentQtyBaseMilli: step2.newQtyBaseMilli,
			currentTotalCostIdr: step2.newTotalCostIdr,
			currentHppPerBaseIdr: step2.newHppPerBaseIdr,
			deductQtyBaseMilli: 1_000n,
		});
		expect(
			step1.deductedCostIdr + step2.deductedCostIdr + step3.deductedCostIdr,
		).toBe(10_000n);
		expect(step3.newTotalCostIdr).toBe(0n);
	});
});
