import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	ArrowLeftRight,
	Camera,
	PackageMinus,
	Receipt,
	Utensils,
	Wallet,
} from "lucide-react";
import { useState } from "react";
import {
	Button,
	Card,
	ErrorPanel,
	FieldLabel,
	inputClass,
	LoadingPanel,
} from "#/components/ui";
import {
	EXPENSE_CATEGORIES,
	EXPENSE_CATEGORY_LABELS,
	type ExpenseCategory,
	type WalletCode,
} from "#/domain/ledger";
import { compressImageToDataUrl, formatIdrString } from "#/lib/format";
import { getCatalogBundleFn } from "#/server/fn/catalog.fn";
import {
	createInternalTransferFn,
	createQuickPurchaseFn,
	recordExpenseFn,
	recordKeeperAdvanceCashFn,
	recordKeeperAdvanceGoodsFn,
	recordSpoilageFn,
} from "#/server/fn/finance.fn";

export const Route = createFileRoute("/_kasir/kasir/cepat")({
	component: KasirCepatPage,
});

function KasirCepatPage() {
	const queryClient = useQueryClient();
	const [activeTab, setActiveTab] = useState<
		"KULAKAN" | "OPEX" | "BON" | "SETOR_SPOILAGE"
	>("KULAKAN");
	const [feedback, setFeedback] = useState<{
		tone: "profit" | "danger";
		text: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);

	// Kulakan Cepat state
	const [kulakanTotal, setKulakanTotal] = useState("");
	const [kulakanPayType, setKulakanPayType] = useState<
		"CASH_WALLET" | "CREDIT_SUPPLIER"
	>("CASH_WALLET");
	const [kulakanWallet, setKulakanWallet] = useState<WalletCode>("KAS_LACI");
	const [kulakanSupplierId, setKulakanSupplierId] = useState("");
	const [kulakanNotes, setKulakanNotes] = useState("");
	const [kulakanPhoto, setKulakanPhoto] = useState<string | null>(null);

	// Opex & Uang Makan state
	const [opexCategory, setOpexCategory] =
		useState<ExpenseCategory>("LISTRIK_TOKEN");
	const [opexWallet, setOpexWallet] = useState<WalletCode>("KAS_LACI");
	const [opexAmount, setOpexAmount] = useState("");
	const [opexNotes, setOpexNotes] = useState("");

	// Bon Penjaga state
	const [bonMode, setBonMode] = useState<"CASH" | "GOODS">("CASH");
	const [bonCashAmount, setBonCashAmount] = useState("");
	const [bonProductId, setBonProductId] = useState("");
	const [bonUnitId, setBonUnitId] = useState("");
	const [bonQty, setBonQty] = useState("1");
	const [bonNotes, setBonNotes] = useState("");

	// Setor Internal & Spoilage state
	const [transferTo, setTransferTo] = useState<WalletCode>("TRANSITORIS");
	const [transferAmount, setTransferAmount] = useState("");
	const [transferNotes, setTransferNotes] = useState("");

	const [spoilProductId, setSpoilProductId] = useState("");
	const [spoilUnitId, setSpoilUnitId] = useState("");
	const [spoilQty, setSpoilQty] = useState("1");
	const [spoilReason, setSpoilReason] = useState<
		"PECAH" | "KADALUARSA" | "SUSUT_ALAMI" | "BOCOR" | "LAINNYA"
	>("PECAH");
	const [spoilNotes, setSpoilNotes] = useState("");

	const {
		data: catalog,
		isLoading,
		error,
		refetch,
	} = useQuery({
		queryKey: ["pos", "catalog"],
		queryFn: () => getCatalogBundleFn(),
	});

	if (isLoading) {
		return <LoadingPanel label="Memuat data operasional kasir..." />;
	}
	if (error || !catalog) {
		return (
			<ErrorPanel
				message={error instanceof Error ? error.message : "Gagal memuat data."}
				onRetry={() => void refetch()}
			/>
		);
	}

	const mealAllowanceIdr = catalog.store?.dailyMealAllowanceIdr ?? "30000";
	const selectedBonProduct = catalog.products.find(
		(p) => p.id === bonProductId,
	);
	const selectedSpoilProduct = catalog.products.find(
		(p) => p.id === spoilProductId,
	);

	const runAction = async (fn: () => Promise<string>) => {
		setBusy(true);
		setFeedback(null);
		try {
			const msg = await fn();
			setFeedback({ tone: "profit", text: msg });
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Aksi gagal disimpan.",
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-4">
			<div>
				<h1 className="text-xl font-bold text-[var(--ink-primary)]">
					Aksi Cepat Harian Penjaga
				</h1>
				<p className="text-sm text-[var(--ink-muted)]">
					Catat kulakan cepat, uang makan, bon pribadi (HPP), setor kas, dan
					barang rusak langsung dari kasir.
				</p>
			</div>

			{feedback ? (
				<output
					className={`block rounded-[10px] border p-3.5 text-sm font-semibold ${
						feedback.tone === "profit"
							? "border-[var(--accent-profit)] bg-[var(--accent-tint)] text-[var(--accent-profit-text)]"
							: "border-[var(--brand-primary)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
					}`}
				>
					{feedback.text}
				</output>
			) : null}

			<div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist">
				{(
					[
						{ id: "KULAKAN", label: "Kulakan Cepat", icon: Receipt },
						{ id: "OPEX", label: "Uang Makan & Biaya", icon: Utensils },
						{ id: "BON", label: "Bon / Prive", icon: Wallet },
						{
							id: "SETOR_SPOILAGE",
							label: "Setor & Barang Rusak",
							icon: ArrowLeftRight,
						},
					] as const
				).map((tab) => {
					const Icon = tab.icon;
					const active = activeTab === tab.id;
					return (
						<button
							key={tab.id}
							type="button"
							role="tab"
							aria-selected={active}
							onClick={() => setActiveTab(tab.id)}
							className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold sm:text-sm ${
								active
									? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
									: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							}`}
						>
							<Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{tab.label}</span>
						</button>
					);
				})}
			</div>

			{activeTab === "KULAKAN" ? (
				<Card className="max-w-2xl space-y-4">
					<div>
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Input Kulakan Cepat (Foto Nota Dulu, Rincian SKU Menyusul)
						</h2>
						<p className="text-xs text-[var(--ink-muted)]">
							Saldo Kas Laci langsung berkurang akurat dan nilai belanja dicatat
							sebagai aset kulakan dalam proses (bukan biaya operasional).
						</p>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div>
							<FieldLabel htmlFor="klk-total">
								Total Nota Kulakan (Rp)
							</FieldLabel>
							<input
								id="klk-total"
								type="number"
								step={1}
								min={1}
								value={kulakanTotal}
								onChange={(e) => setKulakanTotal(e.target.value)}
								placeholder="Contoh: 1250000"
								className={`${inputClass} font-num font-bold`}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="klk-pay">Cara Pembayaran</FieldLabel>
							<select
								id="klk-pay"
								value={kulakanPayType}
								onChange={(e) =>
									setKulakanPayType(
										e.target.value as "CASH_WALLET" | "CREDIT_SUPPLIER",
									)
								}
								className={inputClass}
							>
								<option value="CASH_WALLET">
									Tunai / Transfer dari Dompet
								</option>
								<option value="CREDIT_SUPPLIER">Tempo (Utang Supplier)</option>
							</select>
						</div>

						{kulakanPayType === "CASH_WALLET" ? (
							<div>
								<FieldLabel htmlFor="klk-wallet">Sumber Dompet</FieldLabel>
								<select
									id="klk-wallet"
									value={kulakanWallet}
									onChange={(e) =>
										setKulakanWallet(e.target.value as WalletCode)
									}
									className={inputClass}
								>
									<option value="KAS_LACI">Kas Laci</option>
									<option value="REKENING_JURAGAN">Rekening Juragan</option>
									<option value="CELENGAN">Celengan Toko</option>
								</select>
							</div>
						) : (
							<div>
								<FieldLabel htmlFor="klk-supplier">Supplier Tempo</FieldLabel>
								<select
									id="klk-supplier"
									value={kulakanSupplierId}
									onChange={(e) => setKulakanSupplierId(e.target.value)}
									className={inputClass}
								>
									<option value="">-- Pilih supplier --</option>
									{catalog.suppliers.map((s) => (
										<option key={s.id} value={s.id}>
											{s.name} (Tempo {s.defaultTermDays} hari)
										</option>
									))}
								</select>
							</div>
						)}

						<div>
							<FieldLabel htmlFor="klk-photo">
								Foto Struk / Nota (Opsional)
							</FieldLabel>
							<label className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-sm font-semibold text-[var(--ink-primary)]">
								<Camera className="h-4 w-4" aria-hidden="true" />
								<span>
									{kulakanPhoto ? "Foto Nota Siap" : "Ambil / Pilih Foto"}
								</span>
								<input
									id="klk-photo"
									type="file"
									accept="image/*"
									capture="environment"
									className="sr-only"
									onChange={async (e) => {
										const file = e.target.files?.[0];
										if (!file) return;
										const dataUrl = await compressImageToDataUrl(file);
										setKulakanPhoto(dataUrl);
									}}
								/>
							</label>
						</div>
					</div>

					<div>
						<FieldLabel htmlFor="klk-notes">Catatan Nota</FieldLabel>
						<input
							id="klk-notes"
							value={kulakanNotes}
							onChange={(e) => setKulakanNotes(e.target.value)}
							placeholder="Contoh: Kulakan rokok + beras dari Agen Jaya"
							className={inputClass}
						/>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="primary"
							disabled={busy || !kulakanTotal}
							onClick={() =>
								void runAction(async () => {
									const res = await createQuickPurchaseFn({
										data: {
											totalInvoiceIdr: kulakanTotal.replace(/[^0-9]/g, ""),
											paymentType: kulakanPayType,
											walletCode:
												kulakanPayType === "CASH_WALLET"
													? kulakanWallet
													: undefined,
											supplierId: kulakanSupplierId || null,
											receiptDataUrl: kulakanPhoto,
											notes: kulakanNotes,
										},
									});
									setKulakanTotal("");
									setKulakanNotes("");
									setKulakanPhoto(null);
									return `Kulakan cepat ${res.invoiceNo} tersimpan. Buka menu Stok & Kulakan untuk melengkapi rincian SKU agar stok langsung bertambah.`;
								})
							}
						>
							Simpan Kulakan Cepat
						</Button>
						<Link
							to="/kasir/stok"
							className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
						>
							Buka Rinci SKU &amp; Stok
						</Link>
					</div>
				</Card>
			) : null}

			{activeTab === "OPEX" ? (
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
					<Card className="space-y-3">
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Uang Makan Harian Penjaga (1-Tap)
						</h2>
						<p className="text-sm text-[var(--ink-muted)]">
							Jatah uang makan sesuai akad warung:{" "}
							<strong className="font-num text-[var(--ink-primary)]">
								{formatIdrString(mealAllowanceIdr)}
							</strong>{" "}
							diambil dari Kas Laci dan dicatat sebagai biaya operasional.
						</p>
						<Button
							variant="accent"
							size="lg"
							className="w-full"
							disabled={busy}
							onClick={() =>
								void runAction(async () => {
									await recordExpenseFn({
										data: {
											walletCode: "KAS_LACI",
											expenseCategory: "UANG_MAKAN",
											amountIdr: mealAllowanceIdr,
											notes: "Jatah uang makan harian penjaga",
										},
									});
									return `Uang makan ${formatIdrString(mealAllowanceIdr)} berhasil dicatat dari Kas Laci.`;
								})
							}
						>
							Ambil Uang Makan {formatIdrString(mealAllowanceIdr)}
						</Button>
					</Card>

					<Card className="space-y-3">
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Catat Biaya Operasional Lainnya
						</h2>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div>
								<FieldLabel htmlFor="opex-cat">Kategori Biaya</FieldLabel>
								<select
									id="opex-cat"
									value={opexCategory}
									onChange={(e) =>
										setOpexCategory(e.target.value as ExpenseCategory)
									}
									className={inputClass}
								>
									{EXPENSE_CATEGORIES.map((cat) => (
										<option key={cat} value={cat}>
											{EXPENSE_CATEGORY_LABELS[cat]}
										</option>
									))}
								</select>
							</div>
							<div>
								<FieldLabel htmlFor="opex-wallet">Sumber Dompet</FieldLabel>
								<select
									id="opex-wallet"
									value={opexWallet}
									onChange={(e) => setOpexWallet(e.target.value as WalletCode)}
									className={inputClass}
								>
									<option value="KAS_LACI">Kas Laci</option>
									<option value="REKENING_JURAGAN">Rekening Juragan</option>
									<option value="CELENGAN">Celengan Toko</option>
								</select>
							</div>
						</div>
						<div>
							<FieldLabel htmlFor="opex-amount">Nominal (Rp)</FieldLabel>
							<input
								id="opex-amount"
								type="number"
								step={1}
								min={1}
								value={opexAmount}
								onChange={(e) => setOpexAmount(e.target.value)}
								className={`${inputClass} font-num font-bold`}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="opex-notes">Keterangan</FieldLabel>
							<input
								id="opex-notes"
								value={opexNotes}
								onChange={(e) => setOpexNotes(e.target.value)}
								placeholder="Contoh: Beli kresek hitam + token listrik warung"
								className={inputClass}
							/>
						</div>
						<Button
							variant="primary"
							disabled={busy || !opexAmount || opexNotes.trim().length < 2}
							onClick={() =>
								void runAction(async () => {
									await recordExpenseFn({
										data: {
											walletCode: opexWallet,
											expenseCategory: opexCategory,
											amountIdr: opexAmount.replace(/[^0-9]/g, ""),
											notes: opexNotes.trim(),
										},
									});
									setOpexAmount("");
									setOpexNotes("");
									return "Biaya operasional berhasil dicatat.";
								})
							}
						>
							Simpan Biaya Operasional
						</Button>
					</Card>
				</div>
			) : null}

			{activeTab === "BON" ? (
				<Card className="max-w-2xl space-y-4">
					<div>
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Bon / Prive Penjaga (Uang Muka Bagi Hasil)
						</h2>
						<p className="text-xs text-[var(--ink-muted)]">
							Bon penjaga BUKAN biaya operasional warung dan akan memotong hak
							bagi hasil pribadi saat tutup buku. Pengambilan barang dihitung
							pada nilai HPP (kulakan), bukan harga jual.
						</p>
					</div>

					<div className="grid grid-cols-2 gap-2">
						<button
							type="button"
							aria-pressed={bonMode === "CASH"}
							onClick={() => setBonMode("CASH")}
							className={`min-h-11 rounded-lg border text-sm font-bold ${
								bonMode === "CASH"
									? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
									: "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
							}`}
						>
							Bon Tunai dari Laci
						</button>
						<button
							type="button"
							aria-pressed={bonMode === "GOODS"}
							onClick={() => setBonMode("GOODS")}
							className={`min-h-11 rounded-lg border text-sm font-bold ${
								bonMode === "GOODS"
									? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
									: "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
							}`}
						>
							Ambil Barang (Nilai HPP)
						</button>
					</div>

					{bonMode === "CASH" ? (
						<div className="space-y-3">
							<div>
								<FieldLabel htmlFor="bon-cash">
									Nominal Tarik Tunai (Rp)
								</FieldLabel>
								<input
									id="bon-cash"
									type="number"
									step={1}
									min={1}
									value={bonCashAmount}
									onChange={(e) => setBonCashAmount(e.target.value)}
									className={`${inputClass} font-num font-bold`}
								/>
							</div>
							<div>
								<FieldLabel htmlFor="bon-cash-notes">Keperluan</FieldLabel>
								<input
									id="bon-cash-notes"
									value={bonNotes}
									onChange={(e) => setBonNotes(e.target.value)}
									placeholder="Contoh: Kirim uang ke kampung"
									className={inputClass}
								/>
							</div>
							<Button
								variant="primary"
								disabled={busy || !bonCashAmount}
								onClick={() =>
									void runAction(async () => {
										await recordKeeperAdvanceCashFn({
											data: {
												walletCode: "KAS_LACI",
												amountIdr: bonCashAmount.replace(/[^0-9]/g, ""),
												notes: bonNotes,
											},
										});
										setBonCashAmount("");
										setBonNotes("");
										return "Bon tunai penjaga tercatat pada akun pribadi.";
									})
								}
							>
								Catat Bon Tunai
							</Button>
						</div>
					) : (
						<div className="space-y-3">
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<div>
									<FieldLabel htmlFor="bon-prod">Barang Diambil</FieldLabel>
									<select
										id="bon-prod"
										value={bonProductId}
										onChange={(e) => {
											setBonProductId(e.target.value);
											const p = catalog.products.find(
												(x) => x.id === e.target.value,
											);
											setBonUnitId(p?.units[0]?.id ?? "");
										}}
										className={inputClass}
									>
										<option value="">-- Pilih barang --</option>
										{catalog.products.map((p) => (
											<option key={p.id} value={p.id}>
												{p.name} (HPP {formatIdrString(p.currentHppPerBaseIdr)}/
												{p.baseUnitName})
											</option>
										))}
									</select>
								</div>
								<div>
									<FieldLabel htmlFor="bon-unit">Satuan</FieldLabel>
									<select
										id="bon-unit"
										value={bonUnitId}
										onChange={(e) => setBonUnitId(e.target.value)}
										className={inputClass}
									>
										{(selectedBonProduct?.units ?? []).map((u) => (
											<option key={u.id} value={u.id}>
												{u.unitName}
											</option>
										))}
									</select>
								</div>
							</div>
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<div>
									<FieldLabel htmlFor="bon-qty">Jumlah</FieldLabel>
									<input
										id="bon-qty"
										type="number"
										step="any"
										min="0.1"
										value={bonQty}
										onChange={(e) => setBonQty(e.target.value)}
										className={`${inputClass} font-num`}
									/>
								</div>
								<div>
									<FieldLabel htmlFor="bon-goods-notes">Catatan</FieldLabel>
									<input
										id="bon-goods-notes"
										value={bonNotes}
										onChange={(e) => setBonNotes(e.target.value)}
										placeholder="Konsumsi pribadi penjaga"
										className={inputClass}
									/>
								</div>
							</div>
							<Button
								variant="primary"
								disabled={busy || !bonProductId || !bonUnitId}
								onClick={() =>
									void runAction(async () => {
										const qtyMilli = Math.max(
											1,
											Math.round(Number(bonQty || "1") * 1000),
										);
										const res = await recordKeeperAdvanceGoodsFn({
											data: {
												productId: bonProductId,
												productUnitId: bonUnitId,
												qtyUnitMilli: String(qtyMilli),
												notes: bonNotes,
											},
										});
										setBonNotes("");
										return `Bon barang dicatat pada nilai HPP ${formatIdrString(res.hppChargedIdr)}.`;
									})
								}
							>
								Catat Bon Barang (Nilai HPP)
							</Button>
						</div>
					)}
				</Card>
			) : null}

			{activeTab === "SETOR_SPOILAGE" ? (
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
					<Card className="space-y-3">
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Setor Uang Laci (Mutasi Internal)
						</h2>
						<p className="text-xs text-[var(--ink-muted)]">
							Perpindahan uang dari Kas Laci ke Transitoris (menunggu konfirmasi
							Juragan) atau Celengan Toko. Tidak dihitung sebagai pengeluaran.
						</p>
						<div>
							<FieldLabel htmlFor="trf-to">Tujuan Setoran</FieldLabel>
							<select
								id="trf-to"
								value={transferTo}
								onChange={(e) => setTransferTo(e.target.value as WalletCode)}
								className={inputClass}
							>
								<option value="TRANSITORIS">
									Setor ke Juragan (Akun Transitoris Menunggu Konfirmasi)
								</option>
								<option value="CELENGAN">
									Sisihkan ke Celengan / Brankas Toko
								</option>
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="trf-amount">Nominal Setoran (Rp)</FieldLabel>
							<input
								id="trf-amount"
								type="number"
								step={1}
								min={1}
								value={transferAmount}
								onChange={(e) => setTransferAmount(e.target.value)}
								className={`${inputClass} font-num font-bold`}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="trf-notes">Catatan</FieldLabel>
							<input
								id="trf-notes"
								value={transferNotes}
								onChange={(e) => setTransferNotes(e.target.value)}
								placeholder="Contoh: Setoran shift pagi titip transfer"
								className={inputClass}
							/>
						</div>
						<Button
							variant="primary"
							disabled={busy || !transferAmount}
							onClick={() =>
								void runAction(async () => {
									await createInternalTransferFn({
										data: {
											fromWalletCode: "KAS_LACI",
											toWalletCode: transferTo,
											amountIdr: transferAmount.replace(/[^0-9]/g, ""),
											notes: transferNotes,
										},
									});
									setTransferAmount("");
									setTransferNotes("");
									return "Mutasi internal berhasil dicatat.";
								})
							}
						>
							Kirim Mutasi Internal
						</Button>
					</Card>

					<Card className="space-y-3">
						<div className="flex items-center gap-2">
							<PackageMinus
								className="h-5 w-5 text-[var(--warn-text)]"
								aria-hidden="true"
							/>
							<h2 className="text-base font-bold text-[var(--ink-primary)]">
								Catat Barang Rusak / Susut (Spoilage Log)
							</h2>
						</div>
						<p className="text-xs text-[var(--ink-muted)]">
							Mencatat telur pecah, bensin menguap, atau barang kadaluarsa agar
							tidak terbaca sebagai barang hilang saat opname.
						</p>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div>
								<FieldLabel htmlFor="sp-prod">Produk</FieldLabel>
								<select
									id="sp-prod"
									value={spoilProductId}
									onChange={(e) => {
										setSpoilProductId(e.target.value);
										const p = catalog.products.find(
											(x) => x.id === e.target.value,
										);
										setSpoilUnitId(p?.units[0]?.id ?? "");
									}}
									className={inputClass}
								>
									<option value="">-- Pilih produk --</option>
									{catalog.products.map((p) => (
										<option key={p.id} value={p.id}>
											{p.name}
										</option>
									))}
								</select>
							</div>
							<div>
								<FieldLabel htmlFor="sp-unit">Satuan</FieldLabel>
								<select
									id="sp-unit"
									value={spoilUnitId}
									onChange={(e) => setSpoilUnitId(e.target.value)}
									className={inputClass}
								>
									{(selectedSpoilProduct?.units ?? []).map((u) => (
										<option key={u.id} value={u.id}>
											{u.unitName}
										</option>
									))}
								</select>
							</div>
						</div>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div>
								<FieldLabel htmlFor="sp-qty">Jumlah Rusak</FieldLabel>
								<input
									id="sp-qty"
									type="number"
									step="any"
									min="0.05"
									value={spoilQty}
									onChange={(e) => setSpoilQty(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
							<div>
								<FieldLabel htmlFor="sp-reason">Penyebab</FieldLabel>
								<select
									id="sp-reason"
									value={spoilReason}
									onChange={(e) =>
										setSpoilReason(
											e.target.value as
												| "PECAH"
												| "KADALUARSA"
												| "SUSUT_ALAMI"
												| "BOCOR"
												| "LAINNYA",
										)
									}
									className={inputClass}
								>
									<option value="PECAH">Pecah / Hancur</option>
									<option value="KADALUARSA">Kadaluarsa</option>
									<option value="SUSUT_ALAMI">Susut / Menguap</option>
									<option value="BOCOR">Bocor / Tumpah</option>
									<option value="LAINNYA">Lainnya</option>
								</select>
							</div>
						</div>
						<div>
							<FieldLabel htmlFor="sp-notes">Keterangan</FieldLabel>
							<input
								id="sp-notes"
								value={spoilNotes}
								onChange={(e) => setSpoilNotes(e.target.value)}
								placeholder="Contoh: 3 butir telur pecah saat bongkar peti"
								className={inputClass}
							/>
						</div>
						<Button
							variant="secondary"
							disabled={busy || !spoilProductId || !spoilUnitId}
							onClick={() =>
								void runAction(async () => {
									const qtyMilli = Math.max(
										1,
										Math.round(Number(spoilQty || "1") * 1000),
									);
									const res = await recordSpoilageFn({
										data: {
											productId: spoilProductId,
											productUnitId: spoilUnitId,
											qtyUnitMilli: String(qtyMilli),
											reason: spoilReason,
											notes: spoilNotes,
										},
									});
									setSpoilNotes("");
									return `Barang rusak dicatat (beban HPP ${formatIdrString(res.hppLossIdr)}).`;
								})
							}
						>
							Simpan Spoilage Log
						</Button>
					</Card>
				</div>
			) : null}
		</div>
	);
}
