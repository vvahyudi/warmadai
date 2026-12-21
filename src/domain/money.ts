export const BPS_BASE = 10_000n;

export function mulDivRound(value: bigint, num: bigint, den: bigint): bigint {
	if (den === 0n) {
		throw new Error("Division by zero in mulDivRound");
	}
	const product = value * num;
	const absDen = den < 0n ? -den : den;
	const sign = product < 0n !== den < 0n ? -1n : 1n;
	const absProduct = product < 0n ? -product : product;
	const rounded = (absProduct + absDen / 2n) / absDen;
	return sign * rounded;
}

export function splitByWeights(
	totalIdr: bigint,
	weights: readonly number[],
): bigint[] {
	if (weights.length === 0) {
		return [];
	}
	const totalWeight = weights.reduce(
		(acc, w) => acc + BigInt(Math.max(0, w)),
		0n,
	);
	if (totalWeight === 0n) {
		return weights.map(() => 0n);
	}

	const shares: bigint[] = [];
	let allocated = 0n;
	for (let i = 0; i < weights.length; i++) {
		if (i === weights.length - 1) {
			shares.push(totalIdr - allocated);
		} else {
			const part = (totalIdr * BigInt(Math.max(0, weights[i]))) / totalWeight;
			shares.push(part);
			allocated += part;
		}
	}
	return shares;
}

export function calcRateBps(numerator: bigint, denominator: bigint): number {
	if (denominator === 0n) {
		return 0;
	}
	return Number(mulDivRound(numerator, BPS_BASE, denominator));
}

export function formatRupiah(amountIdr: bigint): string {
	const isNegative = amountIdr < 0n;
	const abs = isNegative ? -amountIdr : amountIdr;
	const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	return `${isNegative ? "-Rp " : "Rp "}${formatted}`;
}

export function formatBpsPercent(bps: number): string {
	const sign = bps < 0 ? "-" : "";
	const abs = Math.abs(bps);
	const whole = Math.floor(abs / 100);
	const frac = (abs % 100).toString().padStart(2, "0");
	return `${sign}${whole},${frac}%`;
}

export function parseRupiahInput(raw: string | number | bigint): bigint {
	if (typeof raw === "bigint") {
		return raw;
	}
	if (typeof raw === "number") {
		if (!Number.isFinite(raw)) {
			return 0n;
		}
		return BigInt(Math.round(raw));
	}
	const cleaned = raw.replace(/[^0-9-]/g, "");
	if (!cleaned || cleaned === "-") {
		return 0n;
	}
	return BigInt(cleaned);
}

export type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [key: string]: JsonValue };

export function toJsonSafe<T>(value: T): JsonValue {
	return JSON.parse(
		JSON.stringify(value, (_key, v) =>
			typeof v === "bigint" ? v.toString() : v,
		),
	) as JsonValue;
}
