import { describe, expect, test } from "bun:test";
import {
	assertCanCancelOpname,
	assertCanPaySupplierFromWallet,
	assertCanSetInitialProductStock,
	formatEmergencyOpnameNotes,
	isEmergencyOpnameNotes,
	validateOpnamePostAuthorization,
} from "#/domain/permissions";

describe("Aturan Hak Akses Penjaga vs Juragan & Opname Darurat Beralasan", () => {
	test("Penjaga boleh buat produk baru stok 0, tetapi ditolak jika isi stok awal > 0", () => {
		expect(() => assertCanSetInitialProductStock("PENJAGA", 0n)).not.toThrow();
		expect(() => assertCanSetInitialProductStock("PENJAGA", 1_000n)).toThrow();
		expect(() =>
			assertCanSetInitialProductStock("JURAGAN", 50_000n),
		).not.toThrow();
	});

	test("Penjaga boleh bayar utang supplier dari Kas Laci/Celengan, bukan Rekening Juragan", () => {
		expect(() =>
			assertCanPaySupplierFromWallet("PENJAGA", "KAS_LACI"),
		).not.toThrow();
		expect(() =>
			assertCanPaySupplierFromWallet("PENJAGA", "CELENGAN"),
		).not.toThrow();
		expect(() =>
			assertCanPaySupplierFromWallet("PENJAGA", "REKENING_JURAGAN"),
		).toThrow();
		expect(() =>
			assertCanPaySupplierFromWallet("PENJAGA", "TRANSITORIS"),
		).toThrow();
		expect(() =>
			assertCanPaySupplierFromWallet("JURAGAN", "REKENING_JURAGAN"),
		).not.toThrow();
	});

	test("Posting opname darurat Penjaga wajib alasan >= 10 karakter dan ditandai jelas", () => {
		expect(() =>
			validateOpnamePostAuthorization({
				role: "PENJAGA",
				emergencyReason: "",
			}),
		).toThrow();
		expect(() =>
			validateOpnamePostAuthorization({
				role: "PENJAGA",
				emergencyReason: "kurang",
			}),
		).toThrow();

		const keeperPost = validateOpnamePostAuthorization({
			role: "PENJAGA",
			emergencyReason:
				"Selisih fisik rokok setelah serah terima shift, sudah konfirmasi WA Juragan",
		});
		expect(keeperPost.isEmergencyPost).toBe(true);
		expect(keeperPost.cleanedReason).toContain("konfirmasi WA Juragan");

		const formatted = formatEmergencyOpnameNotes(
			"Cycle Count Rokok",
			keeperPost.cleanedReason,
		);
		expect(isEmergencyOpnameNotes(formatted)).toBe(true);

		const ownerPost = validateOpnamePostAuthorization({
			role: "JURAGAN",
			emergencyReason: "",
		});
		expect(ownerPost.isEmergencyPost).toBe(false);
	});

	test("Pembatalan opname oleh Penjaga hanya untuk sesi miliknya sendiri dan beralasan", () => {
		expect(() =>
			assertCanCancelOpname({
				role: "PENJAGA",
				userId: "u-1",
				startedByUserId: "u-2",
				reason: "Salah pilih kategori",
			}),
		).toThrow();

		expect(() =>
			assertCanCancelOpname({
				role: "PENJAGA",
				userId: "u-1",
				startedByUserId: "u-1",
				reason: "no",
			}),
		).toThrow();

		expect(
			assertCanCancelOpname({
				role: "PENJAGA",
				userId: "u-1",
				startedByUserId: "u-1",
				reason: "Salah pilih mode opname, akan buat ulang",
			}),
		).toBe("Salah pilih mode opname, akan buat ulang");

		expect(
			assertCanCancelOpname({
				role: "JURAGAN",
				userId: "owner-1",
				startedByUserId: "u-1",
				reason: "",
			}),
		).toBe("Dibatalkan");
	});
});
