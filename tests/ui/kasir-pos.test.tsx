import "./setup-dom";
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createAgent } from "@ui-sdk/react/agent";
import {
	type KasirActiveShift,
	type KasirCatalogBundle,
	type KasirCheckoutPayload,
	type KasirCheckoutResult,
	type KasirCreateCustomerInput,
	KasirPosWorkspace,
} from "#/components/pos/KasirPosWorkspace";

const SAMPLE_CATALOG: KasirCatalogBundle = {
	categories: [
		{ id: "cat-rokok", name: "Rokok" },
		{ id: "cat-sembako", name: "Sembako" },
	],
	products: [
		{
			id: "prod-surya",
			name: "Gudang Garam Surya 12",
			skuCode: "RKK-SURYA12",
			barcode: "8998989100123",
			categoryId: "cat-rokok",
			productType: "PACKAGED",
			baseUnitName: "Bungkus",
			isActive: true,
			isLowStock: false,
			tierBreakdownText: "2 Slop 4 Bungkus",
			stockQtyDisplay: "24 Bungkus",
			units: [
				{
					id: "unit-surya-bks",
					unitName: "Bungkus",
					tierOrder: 0,
					isSellable: true,
					barcode: "8998989100123",
					priceRegularIdr: "26000",
					priceMemberIdr: "25000",
				},
				{
					id: "unit-surya-slop",
					unitName: "Slop",
					tierOrder: 1,
					isSellable: true,
					barcode: null,
					priceRegularIdr: "255000",
					priceMemberIdr: "250000",
				},
			],
		},
		{
			id: "prod-indomie",
			name: "Indomie Goreng",
			skuCode: "SMB-INDOMIE",
			barcode: "089686010947",
			categoryId: "cat-sembako",
			productType: "PACKAGED",
			baseUnitName: "Pcs",
			isActive: true,
			isLowStock: true,
			tierBreakdownText: "6 Pcs",
			stockQtyDisplay: "6 Pcs",
			units: [
				{
					id: "unit-indomie-pcs",
					unitName: "Pcs",
					tierOrder: 0,
					isSellable: true,
					barcode: "089686010947",
					priceRegularIdr: "3500",
					priceMemberIdr: "3200",
				},
			],
		},
		{
			id: "prod-minyak",
			name: "Minyak Goreng Curah",
			skuCode: "SMB-MINYAK",
			barcode: null,
			categoryId: "cat-sembako",
			productType: "BULK_CURAH",
			baseUnitName: "Liter",
			isActive: true,
			isLowStock: false,
			tierBreakdownText: "18 Liter",
			stockQtyDisplay: "18 Liter",
			units: [
				{
					id: "unit-minyak-ltr",
					unitName: "Liter",
					tierOrder: 0,
					isSellable: true,
					barcode: null,
					priceRegularIdr: "18000",
					priceMemberIdr: "17500",
				},
			],
		},
	],
	quickPads: [
		{
			id: "qp-1",
			label: "Surya 12 Bungkus",
			productId: "prod-surya",
			productUnitId: "unit-surya-bks",
			presetMode: "UNIT",
			presetQtyMilli: "1000",
			presetRupiahIdr: null,
		},
		{
			id: "qp-2",
			label: "Indomie Goreng Pcs",
			productId: "prod-indomie",
			productUnitId: "unit-indomie-pcs",
			presetMode: "UNIT",
			presetQtyMilli: "1000",
			presetRupiahIdr: null,
		},
	],
	customers: [
		{
			id: "cust-siti",
			name: "Bu Siti Warung",
			phone: "081234567890",
			isSubscriber: true,
			outstandingDebtIdr: "45000",
		},
		{
			id: "cust-hasan",
			name: "Pak Hasan",
			phone: "081298765432",
			isSubscriber: false,
			outstandingDebtIdr: "0",
		},
	],
};

const ACTIVE_SHIFT: KasirActiveShift = {
	id: "shift-pagi-1",
	shiftLabel: "SHIFT_PAGI",
	keeperName: "Rohman",
};

let approveAgentConfirm = false;
const agent = createAgent({
	allow: (step) => !step.confirm || approveAgentConfirm,
});

afterEach(() => {
	approveAgentConfirm = false;
	cleanup();
	window.localStorage.clear();
});

function renderWorkspace(options?: {
	activeShift?: KasirActiveShift | null;
	onCheckout?: (payload: KasirCheckoutPayload) => Promise<KasirCheckoutResult>;
	onCreateCustomer?: (
		input: KasirCreateCustomerInput,
	) => Promise<{ id: string }>;
}) {
	const onCheckout =
		options?.onCheckout ??
		mock(
			async (payload: KasirCheckoutPayload): Promise<KasirCheckoutResult> => ({
				status: "online",
				receiptNo: "WRM-001",
				totalIdr:
					payload.paymentMethod === "CASH"
						? payload.cashAmountIdr
						: payload.paymentMethod === "QRIS_TRANSFER"
							? payload.qrisAmountIdr
							: payload.kasbonAmountIdr,
				changeIdr: "0",
				autoBreakMessages: [],
			}),
		);
	const onCreateCustomer =
		options?.onCreateCustomer ?? mock(async () => ({ id: "cust-baru-1" }));

	const view = render(
		<KasirPosWorkspace
			catalog={SAMPLE_CATALOG}
			activeShift={
				options && "activeShift" in options ? options.activeShift : ACTIVE_SHIFT
			}
			onCheckout={onCheckout}
			onCreateCustomer={onCreateCustomer}
		/>,
	);

	return { view, onCheckout, onCreateCustomer };
}

describe("Layar Kasir 24 Jam (ui-sdk)", () => {
	test("agent snapshot menamai seluruh kontrol dan menghormati data-agent-confirm saat checkout & kosongkan keranjang", async () => {
		const { onCheckout } = renderWorkspace();

		const entries = agent
			.snapshot()
			.filter(
				(entry) =>
					!entry.offPage &&
					entry.component !== "more" &&
					entry.component !== "closed",
			);

		for (const entry of entries) {
			expect(
				entry.label,
				`${entry.component} ${entry.ref} tidak punya label`,
			).toBeTruthy();
		}

		const labels = entries.map((entry) => entry.label);
		for (const expectedLabel of [
			"Cari barang, SKU, atau barcode",
			"Kategori katalog kasir",
			"Tingkat harga",
			"Metode pembayaran",
			"Selesaikan Pembayaran Tunai",
		]) {
			expect(labels, `${expectedLabel} hilang dari snapshot`).toContain(
				expectedLabel,
			);
		}

		const addAndSwitch = await agent.act({
			steps: [
				{ ref: "Surya 12 Bungkus", action: "press" },
				{ ref: "Tingkat harga", action: "setValue", args: ["Langganan"] },
				{ ref: "Metode pembayaran", action: "setValue", args: ["Kasbon"] },
			],
		});
		expect(addAndSwitch.ok, addAndSwitch.error?.message).toBe(true);
		expect(
			screen.getByRole("status", { name: "Total Bayar" }).textContent,
		).toBe("Rp 25.000");

		const afterKasbon = agent
			.snapshot()
			.filter(
				(entry) =>
					!entry.offPage &&
					entry.component !== "more" &&
					entry.component !== "closed",
			);
		const customerSelect = afterKasbon.find(
			(e) => e.label === "Pelanggan Kasbon",
		);
		expect(customerSelect).toBeDefined();
		const firstCustomerLabel = customerSelect?.items?.[0]?.label;
		expect(firstCustomerLabel).toBe("Bu Siti Warung");

		const pickCustomer = await agent.act({
			steps: [
				{
					ref: "Pelanggan Kasbon",
					action: "setValue",
					args: [firstCustomerLabel as string],
				},
			],
		});
		expect(pickCustomer.ok, pickCustomer.error?.message).toBe(true);
		expect(screen.getByText("Saldo Kasbon Bu Siti Warung")).toBeTruthy();

		approveAgentConfirm = false;
		const refusedCheckout = await agent.act({
			steps: [{ ref: "Selesaikan Pembayaran Kasbon", action: "press" }],
		});
		expect(refusedCheckout.ok).toBe(false);
		expect(onCheckout).not.toHaveBeenCalled();

		approveAgentConfirm = true;
		const approvedCheckout = await agent.act({
			steps: [{ ref: "Selesaikan Pembayaran Kasbon", action: "press" }],
		});
		expect(approvedCheckout.ok, approvedCheckout.error?.message).toBe(true);
		expect(onCheckout).toHaveBeenCalledTimes(1);
		expect(screen.getByText(/Transaksi WRM-001 selesai/)).toBeTruthy();

		const addAgain = await agent.act({
			steps: [{ ref: "Indomie Goreng Pcs", action: "press" }],
		});
		expect(addAgain.ok, addAgain.error?.message).toBe(true);

		approveAgentConfirm = false;
		const refusedClear = await agent.act({
			steps: [
				{
					ref: "Kosongkan Keranjang",
					action: "press",
					args: ["Ya, Bersihkan Keranjang"],
				},
			],
		});
		expect(refusedClear.ok).toBe(false);
		expect(screen.getByText("Indomie Goreng")).toBeTruthy();

		approveAgentConfirm = true;
		const approvedClear = await agent.act({
			steps: [
				{
					ref: "Kosongkan Keranjang",
					action: "press",
					args: ["Ya, Bersihkan Keranjang"],
				},
			],
		});
		expect(approvedClear.ok, approvedClear.error?.message).toBe(true);
		expect(screen.getByText("Keranjang masih kosong")).toBeTruthy();
	});

	test("navigasi keyboard pada Tabs dan SegmentedControl berfungsi benar", async () => {
		const user = userEvent.setup();
		renderWorkspace();

		const quickPadTab = screen.getByRole("tab", { name: /Quick-Pad/ });
		quickPadTab.focus();
		await user.keyboard("{ArrowRight}");

		const allTab = screen.getByRole("tab", { name: /Semua Barang/ });
		expect(allTab.getAttribute("aria-selected")).toBe("true");
		expect(
			screen.getByRole("heading", { name: "Minyak Goreng Curah" }),
		).toBeTruthy();

		const umumRadio = screen.getByRole("radio", { name: "Umum" });
		umumRadio.focus();
		await user.keyboard("{ArrowRight}");
		const memberRadio = screen.getByRole("radio", { name: "Langganan" });
		expect(memberRadio.getAttribute("aria-checked")).toBe("true");
	});

	test("drawer produk memilih satuan multi-UOM dan Penjualan Curah menghitung takaran ke keranjang", async () => {
		const user = userEvent.setup();
		renderWorkspace();

		await user.click(screen.getByRole("tab", { name: /Semua Barang/ }));

		// Uji multi-satuan via Drawer produk
		await user.click(
			screen.getByRole("button", { name: /Pilih Gudang Garam Surya 12/ }),
		);
		await user.click(
			screen.getByRole("button", {
				name: /Tambah Gudang Garam Surya 12 Bungkus/,
			}),
		);
		await user.click(
			screen.getByRole("button", {
				name: /Tambah Gudang Garam Surya 12 Slop/,
			}),
		);
		await user.click(screen.getByRole("button", { name: "Selesai" }));

		expect(
			screen.getByRole("status", { name: "Total Bayar" }).textContent,
		).toBe("Rp 281.000");

		// Uji Penjualan Curah Rupiah via Drawer produk
		await user.click(
			screen.getByRole("button", { name: /Pilih Minyak Goreng Curah/ }),
		);

		expect(
			screen.getByText(/Penjualan Curah: Minyak Goreng Curah/),
		).toBeTruthy();
		expect(screen.getByText(/Perkiraan takaran:/)).toBeTruthy();

		await user.click(
			screen.getByRole("button", { name: /Nominal Rp 15\.000/ }),
		);
		await user.click(
			screen.getByRole("button", { name: "Masukkan Curah ke Keranjang" }),
		);

		expect(
			screen.getByRole("status", { name: "Total Bayar" }).textContent,
		).toBe("Rp 296.000");
	});

	test("dialog Kosongkan Keranjang membatalkan saat Tetap Lanjut dan mengosongkan saat konfirmasi", async () => {
		const user = userEvent.setup();
		renderWorkspace();

		await user.click(screen.getByRole("button", { name: /Surya 12 Bungkus/ }));
		expect(
			screen.getByRole("status", { name: "Total Bayar" }).textContent,
		).toBe("Rp 26.000");

		await user.click(
			screen.getByRole("button", { name: "Kosongkan Keranjang" }),
		);
		await user.click(screen.getByRole("button", { name: "Tetap Lanjut" }));
		expect(
			screen.getByRole("status", { name: "Total Bayar" }).textContent,
		).toBe("Rp 26.000");

		await user.click(
			screen.getByRole("button", { name: "Kosongkan Keranjang" }),
		);
		await user.click(
			screen.getByRole("button", { name: "Ya, Bersihkan Keranjang" }),
		);
		expect(screen.getByText("Keranjang masih kosong")).toBeTruthy();
	});

	test("dialog Daftar Pelanggan Baru memvalidasi nama kosong dan memakai Checkbox dengan Space", async () => {
		const user = userEvent.setup();
		const { onCreateCustomer } = renderWorkspace();

		await user.click(screen.getByRole("radio", { name: "Kasbon" }));
		await user.click(
			screen.getByRole("button", { name: "Tambah Pelanggan Baru" }),
		);

		await user.click(screen.getByRole("button", { name: "Simpan Pelanggan" }));
		expect(screen.getByRole("alert").textContent).toContain(
			"Nama pelanggan minimal 2 huruf.",
		);
		expect(onCreateCustomer).not.toHaveBeenCalled();

		await user.type(
			screen.getByLabelText("Nama Pelanggan Baru"),
			"Pak Budi Santoso",
		);
		await user.type(
			screen.getByLabelText("Nomor HP Pelanggan"),
			"081200001111",
		);

		const checkbox = screen.getByRole("checkbox", {
			name: "Aktifkan Harga Langganan",
		});
		checkbox.focus();
		await user.keyboard(" ");
		expect(checkbox.getAttribute("aria-checked")).toBe("true");

		await user.click(screen.getByRole("button", { name: "Simpan Pelanggan" }));
		expect(onCreateCustomer).toHaveBeenCalledWith({
			name: "Pak Budi Santoso",
			phone: "081200001111",
			isSubscriber: true,
		});
	});

	test("pencarian kosong menampilkan state kosong dan tombol pemulihan", async () => {
		const user = userEvent.setup();
		renderWorkspace();

		const searchInput = screen.getByLabelText("Cari barang, SKU, atau barcode");
		await user.type(searchInput, "barang-tidak-ada-xyz");
		expect(
			screen.getByText(/Barang "barang-tidak-ada-xyz" tidak ditemukan/),
		).toBeTruthy();

		await user.click(
			screen.getByRole("button", { name: "Bersihkan Pencarian" }),
		);
		expect(
			screen.getByRole("heading", { name: "Gudang Garam Surya 12" }),
		).toBeTruthy();
	});
});
