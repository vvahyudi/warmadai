import type { WalletCode } from "./ledger";

export type UserRole = "JURAGAN" | "PENJAGA";

export const MIN_EMERGENCY_OPNAME_REASON_LEN = 10;
export const MIN_CANCEL_OPNAME_REASON_LEN = 5;
export const EMERGENCY_OPNAME_PREFIX = "[POSTING DARURAT PENJAGA]";

export function assertCanSetInitialProductStock(
	role: UserRole,
	initialBaseMilli: bigint,
): void {
	if (role === "PENJAGA" && initialBaseMilli > 0n) {
		throw new Error(
			"Penjaga membuat produk baru dengan stok awal 0. Masukkan stok melalui Rinci SKU Kulakan agar catatan kas dan utang supplier tetap seimbang.",
		);
	}
}

export function assertCanPaySupplierFromWallet(
	role: UserRole,
	walletCode: WalletCode,
): void {
	if (walletCode === "TRANSITORIS") {
		throw new Error("Pelunasan utang supplier tidak dapat dari Transitoris.");
	}
	if (role === "PENJAGA" && walletCode === "REKENING_JURAGAN") {
		throw new Error(
			"Penjaga hanya dapat membayar utang supplier dari Kas Laci atau Celengan Toko. Pembayaran lewat Rekening Juragan dilakukan oleh Juragan.",
		);
	}
}

export function validateOpnamePostAuthorization(params: {
	role: UserRole;
	emergencyReason?: string;
}): { isEmergencyPost: boolean; cleanedReason: string } {
	const cleaned = (params.emergencyReason ?? "").trim();
	if (params.role === "PENJAGA") {
		if (cleaned.length < MIN_EMERGENCY_OPNAME_REASON_LEN) {
			throw new Error(
				`Posting opname darurat oleh Penjaga wajib menyertakan alasan minimal ${MIN_EMERGENCY_OPNAME_REASON_LEN} karakter untuk jejak audit Juragan.`,
			);
		}
		return { isEmergencyPost: true, cleanedReason: cleaned };
	}
	return { isEmergencyPost: false, cleanedReason: cleaned };
}

export function assertCanCancelOpname(params: {
	role: UserRole;
	userId: string;
	startedByUserId: string;
	reason: string;
}): string {
	const cleaned = params.reason.trim();
	if (params.role === "PENJAGA") {
		if (params.startedByUserId !== params.userId) {
			throw new Error(
				"Penjaga hanya dapat membatalkan sesi opname yang dimulainya sendiri.",
			);
		}
		if (cleaned.length < MIN_CANCEL_OPNAME_REASON_LEN) {
			throw new Error(
				`Pembatalan opname oleh Penjaga wajib menyertakan alasan minimal ${MIN_CANCEL_OPNAME_REASON_LEN} karakter.`,
			);
		}
	}
	return cleaned || "Dibatalkan";
}

export function formatEmergencyOpnameNotes(
	existingNotes: string,
	emergencyReason: string,
): string {
	const tag = `${EMERGENCY_OPNAME_PREFIX} ${emergencyReason.trim()}`;
	const trimmed = existingNotes.trim();
	return trimmed ? `${trimmed} | ${tag}` : tag;
}

export function isEmergencyOpnameNotes(notes: string): boolean {
	return notes.includes(EMERGENCY_OPNAME_PREFIX);
}
