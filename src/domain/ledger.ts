export const WALLET_CODES = [
	"KAS_LACI",
	"REKENING_JURAGAN",
	"CELENGAN",
	"TRANSITORIS",
] as const;

export type WalletCode = (typeof WALLET_CODES)[number];

export const WALLET_TX_TYPES = [
	"SALE_CASH_IN",
	"SALE_QRIS_IN",
	"SALE_VOID_OUT",
	"INTERNAL_TRANSFER_OUT",
	"INTERNAL_TRANSFER_IN",
	"RESTOCK_CASH_OUT",
	"RESTOCK_VOID_IN",
	"SUPPLIER_PAYMENT_OUT",
	"OPERATIONAL_EXPENSE",
	"MEAL_ALLOWANCE",
	"KASBON_PAYMENT_IN",
	"KEEPER_ADVANCE_CASH_OUT",
	"KEEPER_ADVANCE_REPAY_IN",
	"SHIFT_CASH_VARIANCE",
	"CLOSING_CASH_VARIANCE",
	"CLOSING_KEEPER_PAYOUT",
	"CLOSING_JURAGAN_WITHDRAWAL",
	"CAPITAL_INJECTION",
	"CAPITAL_WITHDRAWAL",
	"REVERSAL",
] as const;

export type WalletTxType = (typeof WALLET_TX_TYPES)[number];

export const EXPENSE_CATEGORIES = [
	"UANG_MAKAN",
	"LISTRIK_TOKEN",
	"PLASTIK_KRESEK",
	"AIR",
	"IURAN",
	"BENSIN_KULAKAN",
	"PERAWATAN",
	"ONGKIR_KULAKAN",
	"LAINNYA",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const WALLET_LABELS: Record<WalletCode, string> = {
	KAS_LACI: "Kas Laci",
	REKENING_JURAGAN: "Rekening Juragan",
	CELENGAN: "Celengan / Brankas Toko",
	TRANSITORIS: "Transitoris / Setoran",
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
	UANG_MAKAN: "Uang Makan Penjaga",
	LISTRIK_TOKEN: "Token Listrik",
	PLASTIK_KRESEK: "Plastik & Kresek",
	AIR: "Air / PDAM",
	IURAN: "Iuran Lingkungan / Sampah",
	BENSIN_KULAKAN: "Bensin Kulakan",
	PERAWATAN: "Perawatan Alat / Kios",
	ONGKIR_KULAKAN: "Ongkir / Parkir Kulakan",
	LAINNYA: "Operasional Lainnya",
};

// Strictly separates operational expenses from transfers, restocks, keeper advances, and capital movements.
export function isProfitReducingOpex(txType: WalletTxType): boolean {
	return txType === "OPERATIONAL_EXPENSE" || txType === "MEAL_ALLOWANCE";
}

export function isInternalTransfer(txType: WalletTxType): boolean {
	return (
		txType === "INTERNAL_TRANSFER_OUT" || txType === "INTERNAL_TRANSFER_IN"
	);
}

export function isCapitalMovement(txType: WalletTxType): boolean {
	return txType === "CAPITAL_INJECTION" || txType === "CAPITAL_WITHDRAWAL";
}

export function isCashVarianceTx(txType: WalletTxType): boolean {
	return txType === "SHIFT_CASH_VARIANCE" || txType === "CLOSING_CASH_VARIANCE";
}

export function validateTransferPair(
	fromCode: WalletCode,
	toCode: WalletCode,
	amountIdr: bigint,
): void {
	if (fromCode === toCode) {
		throw new Error("Dompet asal dan tujuan mutasi internal tidak boleh sama");
	}
	if (amountIdr <= 0n) {
		throw new Error("Nominal mutasi internal harus lebih dari 0");
	}
}
