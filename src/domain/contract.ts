import { mulDivRound } from "./money";

export type RentCostAllocation = "SHARED_PROFIT_DEDUCTION" | "OWNER_FULL";
export type RentPaidBy = "JURAGAN" | "STORE_WALLET";

export interface RentContractData {
	totalRentIdr: bigint;
	startDate: Date;
	endDate: Date;
	durationMonths: number;
	paidBy: RentPaidBy;
	costAllocation: RentCostAllocation;
	reminderDaysBefore: number;
	accumulatedAmortizedIdr: bigint;
}

export interface PeriodAmortizationResult {
	coveredDays: number;
	totalContractDays: number;
	rawAmortizedIdr: bigint;
	profitDeductionIdr: bigint;
	reimbursableToJuraganIdr: bigint;
}

export interface ContractAlertStatus {
	remainingDays: number;
	totalDays: number;
	elapsedDays: number;
	progressPercent: number;
	isExpiringSoon: boolean;
	isExpired: boolean;
}

const MS_PER_DAY = 86_400_000;

function toUtcMidnightMs(date: Date): number {
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function calculateMonthlyRentIdr(
	totalRentIdr: bigint,
	durationMonths: number,
): bigint {
	if (durationMonths <= 0) {
		throw new Error("Durasi kontrak harus minimal 1 bulan");
	}
	return mulDivRound(totalRentIdr, 1n, BigInt(durationMonths));
}

export function calculateRentAmortizationForPeriod(
	contract: RentContractData,
	periodStart: Date,
	periodEnd: Date,
): PeriodAmortizationResult {
	const cStart = toUtcMidnightMs(contract.startDate);
	const cEnd = toUtcMidnightMs(contract.endDate);
	const pStart = toUtcMidnightMs(periodStart);
	const pEnd = toUtcMidnightMs(periodEnd);

	const totalContractDays = Math.max(
		1,
		Math.round((cEnd - cStart) / MS_PER_DAY) + 1,
	);
	const overlapStart = Math.max(cStart, pStart);
	const overlapEnd = Math.min(cEnd, pEnd);

	if (overlapEnd < overlapStart) {
		return {
			coveredDays: 0,
			totalContractDays,
			rawAmortizedIdr: 0n,
			profitDeductionIdr: 0n,
			reimbursableToJuraganIdr: 0n,
		};
	}

	const coveredDays = Math.round((overlapEnd - overlapStart) / MS_PER_DAY) + 1;
	const remainingUnamortized =
		contract.totalRentIdr > contract.accumulatedAmortizedIdr
			? contract.totalRentIdr - contract.accumulatedAmortizedIdr
			: 0n;

	const computed = mulDivRound(
		contract.totalRentIdr,
		BigInt(coveredDays),
		BigInt(totalContractDays),
	);
	const rawAmortizedIdr =
		computed > remainingUnamortized ? remainingUnamortized : computed;

	const profitDeductionIdr =
		contract.costAllocation === "SHARED_PROFIT_DEDUCTION"
			? rawAmortizedIdr
			: 0n;
	const reimbursableToJuraganIdr =
		contract.costAllocation === "SHARED_PROFIT_DEDUCTION" &&
		contract.paidBy === "JURAGAN"
			? profitDeductionIdr
			: 0n;

	return {
		coveredDays,
		totalContractDays,
		rawAmortizedIdr,
		profitDeductionIdr,
		reimbursableToJuraganIdr,
	};
}

export function evaluateContractAlert(
	contract: Pick<
		RentContractData,
		"startDate" | "endDate" | "reminderDaysBefore"
	>,
	referenceDate: Date = new Date(),
): ContractAlertStatus {
	const startMs = toUtcMidnightMs(contract.startDate);
	const endMs = toUtcMidnightMs(contract.endDate);
	const nowMs = toUtcMidnightMs(referenceDate);

	const totalDays = Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY) + 1);
	const remainingDays = Math.ceil((endMs - nowMs) / MS_PER_DAY);
	const elapsedDays = Math.min(
		totalDays,
		Math.max(0, Math.round((nowMs - startMs) / MS_PER_DAY)),
	);
	const progressPercent = Math.min(
		100,
		Math.max(0, Math.round((elapsedDays * 100) / totalDays)),
	);

	return {
		remainingDays,
		totalDays,
		elapsedDays,
		progressPercent,
		isExpiringSoon:
			remainingDays > 0 && remainingDays <= contract.reminderDaysBefore,
		isExpired: remainingDays <= 0,
	};
}
