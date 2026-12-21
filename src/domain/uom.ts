import { mulDivRound } from "./money";

export const QTY_SCALE = 1_000n;

export interface ProductUnitTier {
	id: string;
	tierOrder: number;
	unitName: string;
	conversionMilli: bigint;
	onHandPackQty: bigint;
	priceRegularIdr: bigint;
	priceMemberIdr: bigint | null;
}

export interface AutoBreakEvent {
	fromUnitId: string;
	fromUnitName: string;
	packsBroken: bigint;
	toUnitId: string;
	toUnitName: string;
	addedQty: bigint;
}

export interface DeductionResult {
	updatedTiers: ProductUnitTier[];
	newTotalBaseMilli: bigint;
	autoBreakEvents: AutoBreakEvent[];
	negativeStockWarning: boolean;
}

export interface OpnameTierInput {
	unitId: string;
	unitName: string;
	conversionMilli: bigint;
	qtyInputMilli: bigint;
}

export function toBaseMilli(
	qtyUnitMilli: bigint,
	conversionMilli: bigint,
): bigint {
	return mulDivRound(qtyUnitMilli, conversionMilli, QTY_SCALE);
}

export function bulkRupiahToBaseMilli(
	rupiahIdr: bigint,
	pricePerBaseIdr: bigint,
): bigint {
	if (pricePerBaseIdr <= 0n) {
		throw new Error(
			"Harga satuan dasar harus lebih dari 0 untuk penjualan curah",
		);
	}
	return mulDivRound(rupiahIdr, QTY_SCALE, pricePerBaseIdr);
}

export function getUnitPriceIdr(
	unit: Pick<ProductUnitTier, "priceRegularIdr" | "priceMemberIdr">,
	pricingTier: "REGULAR" | "MEMBER",
): bigint {
	if (pricingTier === "MEMBER" && unit.priceMemberIdr !== null) {
		return unit.priceMemberIdr;
	}
	return unit.priceRegularIdr;
}

export function computeTotalBaseMilli(
	tiers: readonly ProductUnitTier[],
): bigint {
	return tiers.reduce((sum, tier) => {
		if (tier.tierOrder === 0) {
			return sum + tier.onHandPackQty;
		}
		if (tier.conversionMilli < QTY_SCALE) {
			return sum;
		}
		return sum + tier.onHandPackQty * tier.conversionMilli;
	}, 0n);
}

function cloneSortedTiers(
	tiers: readonly ProductUnitTier[],
): ProductUnitTier[] {
	return tiers.map((t) => ({ ...t })).sort((a, b) => a.tierOrder - b.tierOrder);
}

// Ensures targetTierIndex has at least requiredQty by breaking higher sealed tiers recursively.
function ensureTierAvailability(
	tiers: ProductUnitTier[],
	targetIdx: number,
	requiredQty: bigint,
	events: AutoBreakEvent[],
): boolean {
	const target = tiers[targetIdx];
	if (target.onHandPackQty >= requiredQty) {
		return true;
	}

	const deficit = requiredQty - target.onHandPackQty;
	const parentIdx = tiers.findIndex(
		(t, idx) => idx > targetIdx && t.conversionMilli > target.conversionMilli,
	);
	if (parentIdx === -1) {
		return false;
	}

	const parent = tiers[parentIdx];
	const yieldPerParentPack =
		target.tierOrder === 0
			? parent.conversionMilli
			: parent.conversionMilli / target.conversionMilli;
	if (yieldPerParentPack <= 0n) {
		return false;
	}

	const packsNeeded = (deficit + yieldPerParentPack - 1n) / yieldPerParentPack;
	if (parent.onHandPackQty < packsNeeded) {
		ensureTierAvailability(tiers, parentIdx, packsNeeded, events);
	}

	const packsToBreak =
		parent.onHandPackQty >= packsNeeded ? packsNeeded : parent.onHandPackQty;
	if (packsToBreak <= 0n) {
		return false;
	}

	parent.onHandPackQty -= packsToBreak;
	const added = packsToBreak * yieldPerParentPack;
	target.onHandPackQty += added;

	events.push({
		fromUnitId: parent.id,
		fromUnitName: parent.unitName,
		packsBroken: packsToBreak,
		toUnitId: target.id,
		toUnitName: target.unitName,
		addedQty: added,
	});

	return target.onHandPackQty >= requiredQty;
}

export function deductStockWithAutoBreak(params: {
	tiers: readonly ProductUnitTier[];
	unitId: string;
	qtyUnitMilli: bigint;
	allowNegativeStock?: boolean;
}): DeductionResult {
	const { unitId, qtyUnitMilli, allowNegativeStock = false } = params;
	if (qtyUnitMilli <= 0n) {
		throw new Error("Kuantitas pengurangan stok harus lebih dari 0");
	}

	const sorted = cloneSortedTiers(params.tiers);
	const baseIdx = sorted.findIndex((t) => t.tierOrder === 0);
	if (baseIdx === -1) {
		throw new Error("Produk wajib memiliki satuan dasar (tier 0)");
	}

	const selectedIdx = sorted.findIndex((t) => t.id === unitId);
	if (selectedIdx === -1) {
		throw new Error("Satuan produk tidak ditemukan");
	}

	const selected = sorted[selectedIdx];
	const events: AutoBreakEvent[] = [];
	const isWholePackDeduction =
		selected.tierOrder > 0 &&
		selected.conversionMilli >= QTY_SCALE &&
		qtyUnitMilli % QTY_SCALE === 0n;

	let negativeStockWarning = false;

	if (isWholePackDeduction) {
		const packsRequested = qtyUnitMilli / QTY_SCALE;
		const hasEnough = ensureTierAvailability(
			sorted,
			selectedIdx,
			packsRequested,
			events,
		);
		if (hasEnough) {
			selected.onHandPackQty -= packsRequested;
		} else {
			// Fall back to base-milli deduction when sealed packs are short but loose + remaining stock exists.
			const totalRequestedBase = toBaseMilli(
				qtyUnitMilli,
				selected.conversionMilli,
			);
			const totalAvailable = computeTotalBaseMilli(sorted);
			if (!allowNegativeStock && totalAvailable < totalRequestedBase) {
				throw new Error(
					`Stok tidak cukup (tersedia ${formatQtyMilli(totalAvailable)}, diminta ${formatQtyMilli(totalRequestedBase)})`,
				);
			}
			const baseCovered = ensureTierAvailability(
				sorted,
				baseIdx,
				totalRequestedBase,
				events,
			);
			sorted[baseIdx].onHandPackQty -= totalRequestedBase;
			if (!baseCovered) {
				negativeStockWarning = true;
			}
		}
	} else {
		const requestedBaseMilli = toBaseMilli(
			qtyUnitMilli,
			selected.conversionMilli,
		);
		const totalAvailable = computeTotalBaseMilli(sorted);
		if (!allowNegativeStock && totalAvailable < requestedBaseMilli) {
			throw new Error(
				`Stok tidak cukup (tersedia ${formatQtyMilli(totalAvailable)}, diminta ${formatQtyMilli(requestedBaseMilli)})`,
			);
		}
		const covered = ensureTierAvailability(
			sorted,
			baseIdx,
			requestedBaseMilli,
			events,
		);
		sorted[baseIdx].onHandPackQty -= requestedBaseMilli;
		if (!covered) {
			negativeStockWarning = true;
		}
	}

	const newTotalBaseMilli = computeTotalBaseMilli(sorted);
	if (newTotalBaseMilli < 0n) {
		negativeStockWarning = true;
	}

	return {
		updatedTiers: sorted,
		newTotalBaseMilli,
		autoBreakEvents: events,
		negativeStockWarning,
	};
}

export function addStockToTiers(params: {
	tiers: readonly ProductUnitTier[];
	unitId: string;
	qtyUnitMilli: bigint;
}): {
	updatedTiers: ProductUnitTier[];
	newTotalBaseMilli: bigint;
	addedBaseMilli: bigint;
} {
	const { unitId, qtyUnitMilli } = params;
	if (qtyUnitMilli <= 0n) {
		throw new Error("Kuantitas penambahan stok harus lebih dari 0");
	}

	const sorted = cloneSortedTiers(params.tiers);
	const baseIdx = sorted.findIndex((t) => t.tierOrder === 0);
	const selectedIdx = sorted.findIndex((t) => t.id === unitId);
	if (baseIdx === -1 || selectedIdx === -1) {
		throw new Error("Satuan produk tidak valid");
	}

	const selected = sorted[selectedIdx];
	const addedBaseMilli = toBaseMilli(qtyUnitMilli, selected.conversionMilli);

	if (
		selected.tierOrder > 0 &&
		selected.conversionMilli >= QTY_SCALE &&
		qtyUnitMilli % QTY_SCALE === 0n
	) {
		selected.onHandPackQty += qtyUnitMilli / QTY_SCALE;
	} else {
		sorted[baseIdx].onHandPackQty += addedBaseMilli;
	}

	return {
		updatedTiers: sorted,
		newTotalBaseMilli: computeTotalBaseMilli(sorted),
		addedBaseMilli,
	};
}

export function calculateOpnameFromMultiUnits(params: {
	tiers: readonly ProductUnitTier[];
	inputs: readonly OpnameTierInput[];
	hppPerBaseIdr: bigint;
}): {
	physicalBaseMilli: bigint;
	physicalValueIdr: bigint;
	updatedTiers: ProductUnitTier[];
} {
	const sorted = cloneSortedTiers(params.tiers);
	for (const tier of sorted) {
		tier.onHandPackQty = 0n;
	}

	const baseIdx = sorted.findIndex((t) => t.tierOrder === 0);
	if (baseIdx === -1) {
		throw new Error("Produk wajib memiliki satuan dasar (tier 0)");
	}

	let physicalBaseMilli = 0n;
	for (const input of params.inputs) {
		if (input.qtyInputMilli < 0n) {
			throw new Error("Hasil hitung fisik opname tidak boleh negatif");
		}
		const baseMilli = toBaseMilli(input.qtyInputMilli, input.conversionMilli);
		physicalBaseMilli += baseMilli;

		const tier = sorted.find((t) => t.id === input.unitId);
		if (
			tier &&
			tier.tierOrder > 0 &&
			tier.conversionMilli >= QTY_SCALE &&
			input.qtyInputMilli % QTY_SCALE === 0n
		) {
			tier.onHandPackQty += input.qtyInputMilli / QTY_SCALE;
		} else {
			sorted[baseIdx].onHandPackQty += baseMilli;
		}
	}

	const physicalValueIdr = mulDivRound(
		physicalBaseMilli,
		params.hppPerBaseIdr,
		QTY_SCALE,
	);

	return {
		physicalBaseMilli,
		physicalValueIdr,
		updatedTiers: sorted,
	};
}

export function formatQtyMilli(qtyMilli: bigint): string {
	const sign = qtyMilli < 0n ? "-" : "";
	const abs = qtyMilli < 0n ? -qtyMilli : qtyMilli;
	const whole = abs / QTY_SCALE;
	const frac = abs % QTY_SCALE;
	if (frac === 0n) {
		return `${sign}${whole.toString()}`;
	}
	const fracStr = frac.toString().padStart(3, "0").replace(/0+$/, "");
	return `${sign}${whole.toString()},${fracStr}`;
}

export function formatTierBreakdown(
	tiers: readonly ProductUnitTier[],
	baseUnitName: string,
): string {
	const descending = [...tiers]
		.filter((t) => t.tierOrder === 0 || t.conversionMilli >= QTY_SCALE)
		.sort((a, b) => b.tierOrder - a.tierOrder);

	const parts: string[] = [];
	for (const tier of descending) {
		if (tier.tierOrder === 0) {
			if (tier.onHandPackQty !== 0n || parts.length === 0) {
				parts.push(
					`${formatQtyMilli(tier.onHandPackQty)} ${tier.unitName || baseUnitName}`,
				);
			}
		} else if (tier.onHandPackQty > 0n) {
			parts.push(`${tier.onHandPackQty.toString()} ${tier.unitName}`);
		}
	}

	return parts.join(" + ");
}
