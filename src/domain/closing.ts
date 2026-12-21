import { BPS_BASE, calcRateBps, splitByWeights } from "./money";

export type DistributionMode = "PROFIT_SHARE" | "FIXED_SALARY" | "HYBRID";
export type LossPolicy = "OWNER_ABSORBS" | "SHARE_LOSS";

export interface WalletBalances {
	kasLaciIdr: bigint;
	rekeningJuraganIdr: bigint;
	celenganIdr: bigint;
	transitorisIdr: bigint;
}

export interface DualViewInput {
	openingCapitalIdr: bigint;
	capitalAdjustmentsIdr: bigint;

	// Method 1: POS P&L inputs
	totalSalesIdr: bigint;
	totalHppIdr: bigint;
	totalOpexInclMealIdr: bigint;
	totalSpoilageIdr: bigint;
	rentAmortizationIdr: bigint;
	hppRevaluationIdr: bigint;

	// Method 2: Book & Real Asset inputs
	physicalInventoryIdr: bigint;
	pendingUnitemizedPurchaseIdr: bigint;
	physicalWallets: WalletBalances;
	goodReceivablesIdr: bigint;
	totalKeeperAdvancesIdr: bigint;
	supplierPayablesIdr: bigint;

	// Explicit field reconciliation deltas recorded in period
	stockOpnameVarianceIdr: bigint;
	cashVarianceIdr: bigint;
	badDebtWriteoffIdr: bigint;
}

export interface DualViewResult {
	effectiveOpeningCapitalIdr: bigint;
	posNetProfitIdr: bigint;
	totalLiquidWalletsIdr: bigint;
	realNetAssetsEndingIdr: bigint;
	realNetProfitIdr: bigint;
	theoreticalNetAssetsEndingIdr: bigint;
	theoreticalNetProfitIdr: bigint;

	// Zero-Diff check: theoreticalNetProfitIdr - posNetProfitIdr MUST equal 0n
	zeroDiffGapIdr: bigint;
	isZeroDiffValid: boolean;

	// Real vs POS breakdown: totalDiff === stock + cash + badDebt
	totalProfitDiffIdr: bigint;
	stockVarianceIdr: bigint;
	cashVarianceIdr: bigint;
	badDebtWriteoffIdr: bigint;
	unexplainedVarianceIdr: bigint;

	totalLeakageIdr: bigint;
	shrinkageRateBps: number;
	totalLossInclSpoilageBps: number;
}

export interface KeeperSettlementInput {
	keeperUserId: string;
	keeperName: string;
	shareWeightBps: number;
	fixedSalaryIdr: bigint;
	totalBonIdr: bigint;
}

export interface DistributionInput {
	dualView: DualViewResult;
	rentReimbursementToJuraganIdr: bigint;
	distributionMode: DistributionMode;
	ownerRatioBps: number;
	keeperRatioBps: number;
	lossPolicy: LossPolicy;
	keepers: readonly KeeperSettlementInput[];
	juraganRealizedWithdrawalIdr: bigint;
}

export interface KeeperSettlementOutput {
	keeperUserId: string;
	keeperName: string;
	shareWeightBps: number;
	baseSalaryIdr: bigint;
	profitShareIdr: bigint;
	grossEntitlementIdr: bigint;
	totalBonIdr: bigint;
	netCashPayoutIdr: bigint;
	carryoverDebtIdr: bigint;
}

export interface DistributionAndRolloverResult {
	keeperSettlements: KeeperSettlementOutput[];
	totalKeeperGrossEntitlementIdr: bigint;
	totalKeeperCashPayoutIdr: bigint;
	totalKeeperCarryoverDebtIdr: bigint;

	juraganProfitShareIdr: bigint;
	rentReimbursementToJuraganIdr: bigint;
	juraganEntitlementIdr: bigint;

	availableCashAfterKeepersIdr: bigint;
	hasLiquidityDeficit: boolean;
	juraganRealizedWithdrawalIdr: bigint;
	retainedEarningsAdditionIdr: bigint;

	nextOpeningCapitalIdr: bigint;
	remainingWalletsTotalIdr: bigint;
	remainingPhysicalNetAssetsIdr: bigint;
	rolloverBalanceDiffIdr: bigint;
	isRolloverBalanced: boolean;
}

export function sumWallets(wallets: WalletBalances): bigint {
	return (
		wallets.kasLaciIdr +
		wallets.rekeningJuraganIdr +
		wallets.celenganIdr +
		wallets.transitorisIdr
	);
}

export function calculateDualViewReconciliation(
	input: DualViewInput,
): DualViewResult {
	const effectiveOpeningCapitalIdr =
		input.openingCapitalIdr + input.capitalAdjustmentsIdr;

	const posNetProfitIdr =
		input.totalSalesIdr -
		input.totalHppIdr -
		input.totalOpexInclMealIdr -
		input.totalSpoilageIdr -
		input.rentAmortizationIdr +
		input.hppRevaluationIdr;

	const totalLiquidWalletsIdr = sumWallets(input.physicalWallets);

	// Hard Constraint #2: Keeper advances are added back to ending assets before distribution.
	const realNetAssetsEndingIdr =
		input.physicalInventoryIdr +
		input.pendingUnitemizedPurchaseIdr +
		totalLiquidWalletsIdr +
		input.goodReceivablesIdr +
		input.totalKeeperAdvancesIdr -
		input.supplierPayablesIdr;

	const realNetProfitIdr =
		realNetAssetsEndingIdr -
		effectiveOpeningCapitalIdr -
		input.rentAmortizationIdr;

	// Reconstruct pre-opname/pre-variance theoretical assets for Zero-Diff verification.
	const explainedVarianceSum =
		input.stockOpnameVarianceIdr +
		input.cashVarianceIdr +
		input.badDebtWriteoffIdr;

	const theoreticalNetAssetsEndingIdr =
		realNetAssetsEndingIdr - explainedVarianceSum;
	const theoreticalNetProfitIdr =
		theoreticalNetAssetsEndingIdr -
		effectiveOpeningCapitalIdr -
		input.rentAmortizationIdr;

	const zeroDiffGapIdr = theoreticalNetProfitIdr - posNetProfitIdr;
	const totalProfitDiffIdr = realNetProfitIdr - posNetProfitIdr;
	const unexplainedVarianceIdr = totalProfitDiffIdr - explainedVarianceSum;

	const negativeVarianceLeakage =
		explainedVarianceSum < 0n ? -explainedVarianceSum : 0n;
	const shrinkageRateBps = calcRateBps(
		negativeVarianceLeakage,
		input.totalSalesIdr,
	);
	const totalLossInclSpoilageBps = calcRateBps(
		negativeVarianceLeakage + input.totalSpoilageIdr,
		input.totalSalesIdr,
	);

	return {
		effectiveOpeningCapitalIdr,
		posNetProfitIdr,
		totalLiquidWalletsIdr,
		realNetAssetsEndingIdr,
		realNetProfitIdr,
		theoreticalNetAssetsEndingIdr,
		theoreticalNetProfitIdr,
		zeroDiffGapIdr,
		isZeroDiffValid: zeroDiffGapIdr === 0n,
		totalProfitDiffIdr,
		stockVarianceIdr: input.stockOpnameVarianceIdr,
		cashVarianceIdr: input.cashVarianceIdr,
		badDebtWriteoffIdr: input.badDebtWriteoffIdr,
		unexplainedVarianceIdr,
		totalLeakageIdr: negativeVarianceLeakage,
		shrinkageRateBps,
		totalLossInclSpoilageBps,
	};
}

export function calculateDistributionAndRollover(
	input: DistributionInput,
): DistributionAndRolloverResult {
	if (input.ownerRatioBps + input.keeperRatioBps !== Number(BPS_BASE)) {
		throw new Error(
			"Total rasio bagi hasil Juragan dan Penjaga harus tepat 100%",
		);
	}
	if (input.juraganRealizedWithdrawalIdr < 0n) {
		throw new Error("Realisasi penarikan tunai Juragan tidak boleh negatif");
	}

	const { dualView, keepers } = input;
	const realProfit = dualView.realNetProfitIdr;
	const weights = keepers.map((k) => Math.max(1, k.shareWeightBps));

	let keeperSettlements: KeeperSettlementOutput[] = [];

	if (input.distributionMode === "FIXED_SALARY") {
		keeperSettlements = keepers.map((k) => {
			const gross = k.fixedSalaryIdr;
			const net = gross - k.totalBonIdr;
			return {
				keeperUserId: k.keeperUserId,
				keeperName: k.keeperName,
				shareWeightBps: k.shareWeightBps,
				baseSalaryIdr: k.fixedSalaryIdr,
				profitShareIdr: 0n,
				grossEntitlementIdr: gross,
				totalBonIdr: k.totalBonIdr,
				netCashPayoutIdr: net >= 0n ? net : 0n,
				carryoverDebtIdr: net < 0n ? -net : 0n,
			};
		});
	} else if (input.distributionMode === "HYBRID") {
		const totalBaseSalary = keepers.reduce((s, k) => s + k.fixedSalaryIdr, 0n);
		const residualForSplit = realProfit - totalBaseSalary;
		const keeperBonusPool =
			residualForSplit > 0n
				? (residualForSplit * BigInt(input.keeperRatioBps)) / BPS_BASE
				: 0n;
		const bonusShares = splitByWeights(keeperBonusPool, weights);

		keeperSettlements = keepers.map((k, idx) => {
			const profitShare = bonusShares[idx] ?? 0n;
			const gross = k.fixedSalaryIdr + profitShare;
			const net = gross - k.totalBonIdr;
			return {
				keeperUserId: k.keeperUserId,
				keeperName: k.keeperName,
				shareWeightBps: k.shareWeightBps,
				baseSalaryIdr: k.fixedSalaryIdr,
				profitShareIdr: profitShare,
				grossEntitlementIdr: gross,
				totalBonIdr: k.totalBonIdr,
				netCashPayoutIdr: net >= 0n ? net : 0n,
				carryoverDebtIdr: net < 0n ? -net : 0n,
			};
		});
	} else {
		const distributableProfit =
			realProfit > 0n
				? realProfit
				: input.lossPolicy === "SHARE_LOSS"
					? realProfit
					: 0n;
		const keeperPool =
			(distributableProfit * BigInt(input.keeperRatioBps)) / BPS_BASE;
		const profitShares = splitByWeights(keeperPool, weights);

		keeperSettlements = keepers.map((k, idx) => {
			const profitShare = profitShares[idx] ?? 0n;
			const net = profitShare - k.totalBonIdr;
			return {
				keeperUserId: k.keeperUserId,
				keeperName: k.keeperName,
				shareWeightBps: k.shareWeightBps,
				baseSalaryIdr: 0n,
				profitShareIdr: profitShare,
				grossEntitlementIdr: profitShare,
				totalBonIdr: k.totalBonIdr,
				netCashPayoutIdr: net >= 0n ? net : 0n,
				carryoverDebtIdr: net < 0n ? -net : 0n,
			};
		});
	}

	const totalKeeperGrossEntitlementIdr = keeperSettlements.reduce(
		(sum, k) => sum + k.grossEntitlementIdr,
		0n,
	);
	const totalKeeperCashPayoutIdr = keeperSettlements.reduce(
		(sum, k) => sum + k.netCashPayoutIdr,
		0n,
	);
	const totalKeeperCarryoverDebtIdr = keeperSettlements.reduce(
		(sum, k) => sum + k.carryoverDebtIdr,
		0n,
	);
	const totalKeeperBonIdr = keeperSettlements.reduce(
		(sum, k) => sum + k.totalBonIdr,
		0n,
	);

	// Juragan receives exact residual of real profit so sum of entitlements === realProfit.
	const juraganProfitShareIdr = realProfit - totalKeeperGrossEntitlementIdr;
	const juraganEntitlementIdr =
		juraganProfitShareIdr + input.rentReimbursementToJuraganIdr;

	const availableCashAfterKeepersIdr =
		dualView.totalLiquidWalletsIdr - totalKeeperCashPayoutIdr;
	const hasLiquidityDeficit =
		juraganEntitlementIdr > availableCashAfterKeepersIdr;

	const retainedEarningsAdditionIdr =
		juraganEntitlementIdr - input.juraganRealizedWithdrawalIdr;
	const nextOpeningCapitalIdr =
		dualView.effectiveOpeningCapitalIdr + retainedEarningsAdditionIdr;

	const remainingWalletsTotalIdr =
		dualView.totalLiquidWalletsIdr -
		totalKeeperCashPayoutIdr -
		input.juraganRealizedWithdrawalIdr;

	// Remaining physical net assets = ending real assets minus old Bon add-back, minus payouts, plus carryover keeper debt.
	const remainingPhysicalNetAssetsIdr =
		dualView.realNetAssetsEndingIdr -
		totalKeeperBonIdr -
		totalKeeperCashPayoutIdr -
		input.juraganRealizedWithdrawalIdr +
		totalKeeperCarryoverDebtIdr;

	const rolloverBalanceDiffIdr =
		nextOpeningCapitalIdr - remainingPhysicalNetAssetsIdr;

	return {
		keeperSettlements,
		totalKeeperGrossEntitlementIdr,
		totalKeeperCashPayoutIdr,
		totalKeeperCarryoverDebtIdr,
		juraganProfitShareIdr,
		rentReimbursementToJuraganIdr: input.rentReimbursementToJuraganIdr,
		juraganEntitlementIdr,
		availableCashAfterKeepersIdr,
		hasLiquidityDeficit,
		juraganRealizedWithdrawalIdr: input.juraganRealizedWithdrawalIdr,
		retainedEarningsAdditionIdr,
		nextOpeningCapitalIdr,
		remainingWalletsTotalIdr,
		remainingPhysicalNetAssetsIdr,
		rolloverBalanceDiffIdr,
		isRolloverBalanced: rolloverBalanceDiffIdr === 0n,
	};
}
