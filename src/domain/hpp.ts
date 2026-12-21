import { mulDivRound } from "./money";
import { QTY_SCALE } from "./uom";

export type HppMethod = "MOVING_AVERAGE" | "LAST_PURCHASE_PRICE";

export interface RestockHppInput {
	hppMethod: HppMethod;
	oldQtyBaseMilli: bigint;
	oldTotalCostIdr: bigint;
	addedQtyBaseMilli: bigint;
	purchaseTotalCostIdr: bigint;
}

export interface RestockHppResult {
	newQtyBaseMilli: bigint;
	newTotalCostIdr: bigint;
	newHppPerBaseIdr: bigint;
	lastPurchaseCostPerBaseIdr: bigint;
	revaluationDeltaIdr: bigint;
}

export function calculateRestockHpp(input: RestockHppInput): RestockHppResult {
	if (input.addedQtyBaseMilli <= 0n) {
		throw new Error("Kuantitas kulakan harus lebih dari 0");
	}
	if (input.purchaseTotalCostIdr < 0n) {
		throw new Error("Total harga kulakan tidak boleh negatif");
	}

	const lastPurchaseCostPerBaseIdr = mulDivRound(
		input.purchaseTotalCostIdr,
		QTY_SCALE,
		input.addedQtyBaseMilli,
	);
	const newQtyBaseMilli = input.oldQtyBaseMilli + input.addedQtyBaseMilli;

	if (input.hppMethod === "LAST_PURCHASE_PRICE") {
		const revaluedOldStockIdr =
			input.oldQtyBaseMilli > 0n
				? mulDivRound(
						input.oldQtyBaseMilli,
						lastPurchaseCostPerBaseIdr,
						QTY_SCALE,
					)
				: 0n;
		const revaluationDeltaIdr = revaluedOldStockIdr - input.oldTotalCostIdr;
		const newTotalCostIdr = revaluedOldStockIdr + input.purchaseTotalCostIdr;

		return {
			newQtyBaseMilli,
			newTotalCostIdr,
			newHppPerBaseIdr: lastPurchaseCostPerBaseIdr,
			lastPurchaseCostPerBaseIdr,
			revaluationDeltaIdr,
		};
	}

	const newTotalCostIdr = input.oldTotalCostIdr + input.purchaseTotalCostIdr;
	const newHppPerBaseIdr =
		newQtyBaseMilli > 0n
			? mulDivRound(newTotalCostIdr, QTY_SCALE, newQtyBaseMilli)
			: lastPurchaseCostPerBaseIdr;

	return {
		newQtyBaseMilli,
		newTotalCostIdr,
		newHppPerBaseIdr,
		lastPurchaseCostPerBaseIdr,
		revaluationDeltaIdr: 0n,
	};
}

// Absorbs exact remaining cost pool when stock hits zero to prevent 1-Rupiah rounding drift.
export function calculateDeductionCost(params: {
	currentQtyBaseMilli: bigint;
	currentTotalCostIdr: bigint;
	currentHppPerBaseIdr: bigint;
	deductQtyBaseMilli: bigint;
}): {
	deductedCostIdr: bigint;
	newQtyBaseMilli: bigint;
	newTotalCostIdr: bigint;
	newHppPerBaseIdr: bigint;
} {
	const {
		currentQtyBaseMilli,
		currentTotalCostIdr,
		currentHppPerBaseIdr,
		deductQtyBaseMilli,
	} = params;

	if (deductQtyBaseMilli <= 0n) {
		throw new Error("Kuantitas potongan stok harus lebih dari 0");
	}

	const newQtyBaseMilli = currentQtyBaseMilli - deductQtyBaseMilli;

	if (currentQtyBaseMilli > 0n && newQtyBaseMilli === 0n) {
		return {
			deductedCostIdr: currentTotalCostIdr,
			newQtyBaseMilli: 0n,
			newTotalCostIdr: 0n,
			newHppPerBaseIdr: currentHppPerBaseIdr,
		};
	}

	const effectiveUnitCost =
		currentQtyBaseMilli > 0n && currentTotalCostIdr > 0n
			? mulDivRound(currentTotalCostIdr, QTY_SCALE, currentQtyBaseMilli)
			: currentHppPerBaseIdr;

	const deductedCostIdr = mulDivRound(
		deductQtyBaseMilli,
		effectiveUnitCost,
		QTY_SCALE,
	);
	const newTotalCostIdr = currentTotalCostIdr - deductedCostIdr;
	const newHppPerBaseIdr =
		newQtyBaseMilli > 0n
			? mulDivRound(newTotalCostIdr, QTY_SCALE, newQtyBaseMilli)
			: currentHppPerBaseIdr;

	return {
		deductedCostIdr,
		newQtyBaseMilli,
		newTotalCostIdr,
		newHppPerBaseIdr,
	};
}
