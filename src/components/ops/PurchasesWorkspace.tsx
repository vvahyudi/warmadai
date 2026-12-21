import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ListPlus, PackageMinus, Plus, Trash2, Truck } from "lucide-react";
import { useState } from "react";
import { Modal } from "#/components/Modal";
import {
	Button,
	Card,
	EmptyPanel,
	ErrorPanel,
	FieldLabel,
	inputClass,
	LoadingPanel,
	StatusBadge,
} from "#/components/ui";
import type { WalletCode } from "#/domain/ledger";
import type { UserRole } from "#/domain/permissions";
import {
	compressImageToDataUrl,
	createUuid,
	formatDateTimeWib,
	formatIdrString,
} from "#/lib/format";
import { getCatalogBundleFn } from "#/server/fn/catalog.fn";
import {
	createQuickPurchaseFn,
	itemizePurchaseFn,
	listPurchasesSpoilageFn,
	paySupplierDebtFn,
	recordSpoilageFn,
	upsertSupplierFn,
} from "#/server/fn/finance.fn";

interface ItemizeRow {
	rowKey: string;
	productId: string;
	productUnitId: string;
	qty: string;
	lineTotalIdr: string;
}

export function PurchasesWorkspace({
	role,
	embedded = false,
}: {
	role: UserRole;
	embedded?: boolean;
}) {
	const queryClient = useQueryClient();
	const isJuragan = role === "JURAGAN";
	const [tab, setTab] = useState<"KULAKAN" | "SPOILAGE" | "SUPPLIER">(
		"KULAKAN",
	);
	const [feedback, setFeedback] = useState<{
		tone: "profit" | "danger";
		text: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);

	// New quick purchase modal
	const [newPurchaseOpen, setNewPurchaseOpen] = useState(false);
	const [npTotal, setNpTotal] = useState("");
	const [npPayType, setNpPayType] = useState<"CASH_WALLET" | "CREDIT_SUPPLIER">(
		"CASH_WALLET",
	);
	const [npWallet, setNpWallet] = useState<WalletCode>("KAS_LACI");
	const [npSupplierId, setNpSupplierId] = useState("");
	const [npDueDate, setNpDueDate] = useState("");
	const [npNotes, setNpNotes] = useState("");
	const [npPhoto, setNpPhoto] = useState<string | null>(null);

	// Itemize modal
	const [itemizeTarget, setItemizeTarget] = useState<{
		id: string;
		invoiceNo: string;
		totalInvoiceIdr: string;
		unitemizedRemainingIdr: string;
		receiptUrl: string | null;
	} | null>(null);
	const [itemizeRows, setItemizeRows] = useState<ItemizeRow[]>([]);
	const [extraFeeOpex, setExtraFeeOpex] = useState("0");

	// Spoilage modal
	const [spoilOpen, setSpoilOpen] = useState(false);
	const [spProdId, setSpProdId] = useState("");
	const [spUnitId, setSpUnitId] = useState("");
	const [spQty, setSpQty] = useState("1");
	const [spReason, setSpReason] = useState<
		"PECAH" | "KADALUARSA" | "SUSUT_ALAMI" | "BOCOR" | "LAINNYA"
	>("PECAH");
	const [spNotes, setSpNotes] = useState("");

	// Supplier modals
	const [addSupOpen, setAddSupOpen] = useState(false);
	const [supName, setSupName] = useState("");
	const [supSales, setSupSales] = useState("");
	const [supPhone, setSupPhone] = useState("");
	const [supTerm, setSupTerm] = useState("7");

	const [paySup, setPaySup] = useState<{
		id: string;
		name: string;
		debt: string;
	} | null>(null);
	const [paySupAmount, setPaySupAmount] = useState("");
	const [paySupWallet, setPaySupWallet] = useState<WalletCode>(
		isJuragan ? "REKENING_JURAGAN" : "KAS_LACI",
	);
	const [paySupNotes, setPaySupNotes] = useState("");

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["ops", "purchases-spoilage"],
		queryFn: () => listPurchasesSpoilageFn(),
		staleTime: 0,
	});

	const { data: catalog } = useQuery({
		queryKey: ["ops", "catalog"],
		queryFn: () => getCatalogBundleFn(),
		staleTime: 0,
	});

	if (isLoading)
		return <LoadingPanel label="Memuat data belanja kulakan dan spoilage..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat kulakan."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const openItemizeModal = (
		p: NonNullable<typeof data>["purchases"][number],
	) => {
		const firstProd = catalog?.products[0];
		const firstUnit =
			firstProd?.units[firstProd.units.length - 1] ?? firstProd?.units[0];
		setItemizeTarget({
			id: p.id,
			invoiceNo: p.invoiceNo,
			totalInvoiceIdr: p.totalInvoiceIdr,
			unitemizedRemainingIdr: p.unitemizedRemainingIdr,
			receiptUrl: p.receiptUrl,
		});
		setExtraFeeOpex("0");
		setItemizeRows(
			firstProd && firstUnit
				? [
						{
							rowKey: createUuid(),
							productId: firstProd.id,
							productUnitId: firstUnit.id,
							qty: "1",
							lineTotalIdr: p.unitemizedRemainingIdr,
						},
					]
				: [],
		);
	};

	const itemizeAllocatedSum = itemizeRows.reduce(
		(s, r) => s + BigInt(r.lineTotalIdr.replace(/[^0-9]/g, "") || "0"),
		0n,
	);
	const extraFeeBig = BigInt(extraFeeOpex.replace(/[^0-9]/g, "") || "0");
	const itemizeRemainingPreview =
		BigInt(itemizeTarget?.unitemizedRemainingIdr ?? "0") -
		itemizeAllocatedSum -
		extraFeeBig;

	const run = async (fn: () => Promise<string>) => {
		setBusy(true);
		setFeedback(null);
		try {
			const msg = await fn();
			setFeedback({ tone: "profit", text: msg });
			void queryClient.invalidateQueries({ queryKey: ["ops"] });
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Aksi gagal.",
			});
		} finally {
			setBusy(false);
		}
	};

	const selectedSpProd = catalog?.products.find((p) => p.id === spProdId);
	const suppliers = catalog?.suppliers ?? [];
	const pendingPurchasesCount = data.purchases.filter(
		(p) => p.status === "PENDING_ITEMIZATION",
	).length;

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					{embedded ? (
						<h2 className="text-lg font-bold text-[var(--ink-primary)]">
							Kulakan, Rinci Stok, Spoilage, &amp; Bayar Sales
						</h2>
					) : (
						<h1 className="text-xl font-bold text-[var(--ink-primary)]">
							Belanja Kulakan &amp; Barang Rusak (Spoilage Log)
						</h1>
					)}
					<p className="text-sm text-[var(--ink-muted)]">
						Catat nota kulakan lalu klik Rinci SKU agar stok rak dan HPP
						otomatis bertambah tanpa menunggu kunjungan Juragan.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button variant="secondary" onClick={() => setSpoilOpen(true)}>
						<PackageMinus className="h-4 w-4" aria-hidden="true" />
						Catat Spoilage
					</Button>
					<Button variant="primary" onClick={() => setNewPurchaseOpen(true)}>
						<Plus className="h-4 w-4" aria-hidden="true" />
						Catat Kulakan
					</Button>
				</div>
			</div>

			{feedback ? (
				<output
					className={`block rounded-[10px] border p-3 text-sm font-semibold ${
						feedback.tone === "profit"
							? "border-[var(--accent-profit)] bg-[var(--accent-tint)] text-[var(--accent-profit-text)]"
							: "border-[var(--brand-primary)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
					}`}
				>
					{feedback.text}
				</output>
			) : null}

			<div className="flex flex-wrap gap-2" role="tablist">
				<button
					type="button"
					role="tab"
					aria-selected={tab === "KULAKAN"}
					onClick={() => setTab("KULAKAN")}
					className={`min-h-11 rounded-lg border px-4 text-sm font-bold ${
						tab === "KULAKAN"
							? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
							: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
					}`}
				>
					Nota Kulakan ({data.purchases.length}
					{pendingPurchasesCount > 0
						? `, ${pendingPurchasesCount} perlu rinci`
						: ""}
					)
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "SPOILAGE"}
					onClick={() => setTab("SPOILAGE")}
					className={`min-h-11 rounded-lg border px-4 text-sm font-bold ${
						tab === "SPOILAGE"
							? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
							: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
					}`}
				>
					Spoilage Log ({data.spoilages.length})
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "SUPPLIER"}
					onClick={() => setTab("SUPPLIER")}
					className={`min-h-11 rounded-lg border px-4 text-sm font-bold ${
						tab === "SUPPLIER"
							? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
							: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
					}`}
				>
					<Truck className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
					Supplier &amp; Sales ({suppliers.length})
				</button>
			</div>

			{tab === "KULAKAN" ? (
				data.purchases.length === 0 ? (
					<EmptyPanel
						title="Belum ada catatan belanja kulakan"
						description="Catat nota kulakan cepat (tunai atau tempo supplier) lalu lengkapi rincian SKU agar stok dan HPP otomatis bertambah."
						action={
							<Button
								variant="primary"
								onClick={() => setNewPurchaseOpen(true)}
							>
								Catat Kulakan Pertama
							</Button>
						}
					/>
				) : (
					<Card className="overflow-x-auto">
						<table className="w-full min-w-[780px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Nota &amp; Tanggal</th>
									<th className="px-3 py-2">Supplier / Pembayaran</th>
									<th className="px-3 py-2 text-right">Total Nota</th>
									<th className="px-3 py-2 text-right">Belum Dirinci</th>
									<th className="px-3 py-2">Status</th>
									<th className="px-3 py-2 text-right">Aksi</th>
								</tr>
							</thead>
							<tbody>
								{data.purchases.map((p) => (
									<tr
										key={p.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="px-3 py-2.5">
											<p className="font-num font-bold text-[var(--ink-primary)]">
												{p.invoiceNo}
											</p>
											<p className="font-num text-xs text-[var(--ink-muted)]">
												{formatDateTimeWib(p.purchasedAt)} | {p.actorName}
											</p>
										</td>
										<td className="px-3 py-2.5 text-xs">
											<p className="font-semibold text-[var(--ink-primary)]">
												{p.supplierName}
											</p>
											<p className="text-[var(--ink-muted)]">
												{p.paymentType === "CREDIT_SUPPLIER"
													? `Tempo (JT: ${p.dueDate ?? "-"})`
													: "Tunai / Dompet"}
											</p>
										</td>
										<td className="font-num px-3 py-2.5 text-right font-bold">
											{formatIdrString(p.totalInvoiceIdr)}
										</td>
										<td className="font-num px-3 py-2.5 text-right font-bold text-[var(--warn-text)]">
											{formatIdrString(p.unitemizedRemainingIdr)}
										</td>
										<td className="px-3 py-2.5">
											<StatusBadge
												tone={
													p.status === "ITEMIZED"
														? "profit"
														: p.status === "PENDING_ITEMIZATION"
															? "warn"
															: "danger"
												}
											>
												{p.status === "ITEMIZED"
													? "Rinci Selesai"
													: p.status === "PENDING_ITEMIZATION"
														? "Perlu Rinci SKU"
														: "Void"}
											</StatusBadge>
										</td>
										<td className="px-3 py-2.5 text-right">
											{p.status === "PENDING_ITEMIZATION" ? (
												<Button
													variant="primary"
													size="sm"
													onClick={() => openItemizeModal(p)}
												>
													<ListPlus className="h-4 w-4" aria-hidden="true" />
													Rinci SKU
												</Button>
											) : (
												<span className="text-xs text-[var(--ink-muted)]">
													Tercatat di stok
												</span>
											)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</Card>
				)
			) : tab === "SPOILAGE" ? (
				data.spoilages.length === 0 ? (
					<EmptyPanel
						title="Belum ada catatan barang rusak/susut"
						description="Catat barang pecah, bocor, atau kadaluarsa di sini agar beban susut terpisah dari kehilangan opname."
						action={
							<Button variant="secondary" onClick={() => setSpoilOpen(true)}>
								Catat Spoilage Pertama
							</Button>
						}
					/>
				) : (
					<Card className="overflow-x-auto">
						<table className="w-full min-w-[680px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Waktu</th>
									<th className="px-3 py-2">Produk</th>
									<th className="px-3 py-2">Qty Rusak</th>
									<th className="px-3 py-2">Penyebab</th>
									<th className="px-3 py-2 text-right">Beban HPP</th>
									<th className="px-3 py-2">Pelaku &amp; Catatan</th>
								</tr>
							</thead>
							<tbody>
								{data.spoilages.map((s) => (
									<tr
										key={s.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="font-num px-3 py-2 text-xs">
											{formatDateTimeWib(s.occurredAt)}
										</td>
										<td className="px-3 py-2 font-semibold">{s.productName}</td>
										<td className="font-num px-3 py-2">{s.qtyDisplay}</td>
										<td className="px-3 py-2">
											<StatusBadge tone="warn">{s.reason}</StatusBadge>
										</td>
										<td className="font-num px-3 py-2 text-right font-bold text-[var(--danger-text)]">
											{formatIdrString(s.hppLossIdr)}
										</td>
										<td className="px-3 py-2 text-xs text-[var(--ink-muted)]">
											{s.actorName} | {s.notes}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</Card>
				)
			) : (
				<Card className="space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h3 className="text-base font-bold text-[var(--ink-primary)]">
								Daftar Supplier &amp; Pelunasan Tagihan Sales
							</h3>
							<p className="text-xs text-[var(--ink-muted)]">
								{isJuragan
									? "Kelola supplier agen/sales dan catat pelunasan utang kulakan tempo."
									: "Penjaga dapat menambah supplier baru dan membayar tagihan sales langsung dari Kas Laci atau Celengan Toko."}
							</p>
						</div>
						<Button
							variant="primary"
							size="sm"
							onClick={() => setAddSupOpen(true)}
						>
							<Plus className="h-4 w-4" aria-hidden="true" />
							Tambah Supplier
						</Button>
					</div>

					{suppliers.length === 0 ? (
						<EmptyPanel
							title="Belum ada data supplier"
							description="Tambahkan nama agen grosir atau sales keliling untuk pencatatan kulakan tempo."
							action={
								<Button
									variant="primary"
									size="sm"
									onClick={() => setAddSupOpen(true)}
								>
									Tambah Supplier Pertama
								</Button>
							}
						/>
					) : (
						<div className="overflow-x-auto">
							<table className="w-full min-w-[660px] border-collapse text-sm">
								<thead>
									<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
										<th className="px-3 py-2">Supplier / Agen</th>
										<th className="px-3 py-2">Sales &amp; Kontak</th>
										<th className="px-3 py-2">Tempo Default</th>
										<th className="px-3 py-2 text-right">Sisa Utang</th>
										<th className="px-3 py-2 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody>
									{suppliers.map((s) => {
										const hasDebt = BigInt(s.outstandingPayableIdr) > 0n;
										return (
											<tr
												key={s.id}
												className="border-b border-[var(--border-default)]"
											>
												<td className="px-3 py-2.5 font-bold text-[var(--ink-primary)]">
													{s.name}
												</td>
												<td className="px-3 py-2.5 text-xs text-[var(--ink-muted)]">
													{s.salesRepName || "-"} | {s.phone || "-"}
												</td>
												<td className="font-num px-3 py-2.5 text-xs">
													{s.defaultTermDays} hari
												</td>
												<td className="font-num px-3 py-2.5 text-right font-bold">
													{formatIdrString(s.outstandingPayableIdr)}
												</td>
												<td className="px-3 py-2.5 text-right">
													{hasDebt ? (
														<Button
															variant="accent"
															size="sm"
															onClick={() => {
																setPaySup({
																	id: s.id,
																	name: s.name,
																	debt: s.outstandingPayableIdr,
																});
																setPaySupAmount(s.outstandingPayableIdr);
																setPaySupWallet(
																	isJuragan ? "REKENING_JURAGAN" : "KAS_LACI",
																);
																setPaySupNotes("");
															}}
														>
															Bayar Sales
														</Button>
													) : (
														<StatusBadge tone="profit">Lunas</StatusBadge>
													)}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					)}
				</Card>
			)}

			<Modal
				open={Boolean(itemizeTarget)}
				onClose={() => setItemizeTarget(null)}
				title={`Rinci SKU Kulakan: ${itemizeTarget?.invoiceNo ?? ""}`}
				subtitle={`Sisa nota belum dirinci: ${formatIdrString(itemizeTarget?.unitemizedRemainingIdr ?? "0")}`}
				size="landscape"
				footer={
					<>
						<div className="mr-auto font-num text-sm font-bold">
							Sisa setelah rincian:{" "}
							<span
								className={
									itemizeRemainingPreview === 0n
										? "text-[var(--accent-profit-text)]"
										: "text-[var(--warn-text)]"
								}
							>
								{formatIdrString(itemizeRemainingPreview)}
							</span>
						</div>
						<Button variant="secondary" onClick={() => setItemizeTarget(null)}>
							Batal
						</Button>
						<Button
							variant="accent"
							disabled={
								busy || itemizeRows.length === 0 || itemizeRemainingPreview < 0n
							}
							onClick={() =>
								void run(async () => {
									if (!itemizeTarget) return "";
									await itemizePurchaseFn({
										data: {
											purchaseId: itemizeTarget.id,
											extraFeeOpexIdr:
												extraFeeOpex.replace(/[^0-9]/g, "") || "0",
											items: itemizeRows.map((r) => ({
												productId: r.productId,
												productUnitId: r.productUnitId,
												qtyUnitMilli: String(
													Math.max(1, Math.round(Number(r.qty || "1") * 1000)),
												),
												lineTotalIdr:
													r.lineTotalIdr.replace(/[^0-9]/g, "") || "0",
											})),
										},
									});
									setItemizeTarget(null);
									return "Rincian SKU kulakan tersimpan, stok dan HPP telah diperbarui.";
								})
							}
						>
							Posting Rincian ke Stok &amp; HPP
						</Button>
					</>
				}
			>
				<div className="grid grid-cols-1 gap-4 md:grid-cols-12">
					<div className="space-y-3 md:col-span-4">
						<div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
							<p className="text-xs font-semibold text-[var(--ink-muted)]">
								Foto Nota Kulakan
							</p>
							{itemizeTarget?.receiptUrl ? (
								<img
									src={itemizeTarget.receiptUrl}
									alt={`Foto nota ${itemizeTarget.invoiceNo}`}
									width={400}
									height={520}
									className="mt-2 aspect-[3/4] w-full rounded-lg object-cover"
								/>
							) : (
								<p className="mt-2 text-xs text-[var(--ink-muted)]">
									Tidak ada foto struk dilampirkan pada nota ini.
								</p>
							)}
						</div>
						<div>
							<FieldLabel htmlFor="extra-fee">
								Ongkir / Parkir dalam Nota (Opsional, masuk Opex)
							</FieldLabel>
							<input
								id="extra-fee"
								type="number"
								step={1}
								min={0}
								value={extraFeeOpex}
								onChange={(e) => setExtraFeeOpex(e.target.value)}
								className={`${inputClass} font-num`}
							/>
						</div>
					</div>

					<div className="space-y-3 md:col-span-8">
						<div className="flex items-center justify-between">
							<h3 className="text-sm font-bold">Daftar Barang Diterima</h3>
							<Button
								variant="secondary"
								size="sm"
								onClick={() => {
									const p = catalog?.products[0];
									const u = p?.units[p.units.length - 1] ?? p?.units[0];
									if (!p || !u) return;
									setItemizeRows((prev) => [
										...prev,
										{
											rowKey: createUuid(),
											productId: p.id,
											productUnitId: u.id,
											qty: "1",
											lineTotalIdr: "0",
										},
									]);
								}}
							>
								<Plus className="h-3.5 w-3.5" aria-hidden="true" />
								Tambah Baris SKU
							</Button>
						</div>

						{itemizeRows.map((row, idx) => {
							const prod = catalog?.products.find(
								(p) => p.id === row.productId,
							);
							return (
								<div
									key={row.rowKey}
									className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 sm:grid-cols-12"
								>
									<div className="sm:col-span-4">
										<select
											aria-label="Produk kulakan"
											value={row.productId}
											onChange={(e) => {
												const nextP = catalog?.products.find(
													(x) => x.id === e.target.value,
												);
												const defU =
													nextP?.units[nextP.units.length - 1] ??
													nextP?.units[0];
												setItemizeRows((prev) =>
													prev.map((r, i) =>
														i === idx
															? {
																	...r,
																	productId: e.target.value,
																	productUnitId: defU?.id ?? "",
																}
															: r,
													),
												);
											}}
											className={inputClass}
										>
											{(catalog?.products ?? []).map((p) => (
												<option key={p.id} value={p.id}>
													{p.name}
												</option>
											))}
										</select>
									</div>
									<div className="sm:col-span-3">
										<select
											aria-label="Satuan kulakan"
											value={row.productUnitId}
											onChange={(e) =>
												setItemizeRows((prev) =>
													prev.map((r, i) =>
														i === idx
															? { ...r, productUnitId: e.target.value }
															: r,
													),
												)
											}
											className={inputClass}
										>
											{(prod?.units ?? []).map((u) => (
												<option key={u.id} value={u.id}>
													{u.unitName}
												</option>
											))}
										</select>
									</div>
									<div className="sm:col-span-2">
										<input
											aria-label="Qty beli"
											type="number"
											step="any"
											min="0.1"
											value={row.qty}
											onChange={(e) =>
												setItemizeRows((prev) =>
													prev.map((r, i) =>
														i === idx ? { ...r, qty: e.target.value } : r,
													),
												)
											}
											className={`${inputClass} font-num`}
										/>
									</div>
									<div className="flex items-center gap-1.5 sm:col-span-3">
										<input
											aria-label="Total harga baris"
											type="number"
											step={1}
											value={row.lineTotalIdr}
											onChange={(e) =>
												setItemizeRows((prev) =>
													prev.map((r, i) =>
														i === idx
															? { ...r, lineTotalIdr: e.target.value }
															: r,
													),
												)
											}
											className={`${inputClass} font-num`}
										/>
										<button
											type="button"
											aria-label="Hapus baris"
											onClick={() =>
												setItemizeRows((prev) =>
													prev.filter((_, i) => i !== idx),
												)
											}
											className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--danger-text)]"
										>
											<Trash2 className="h-4 w-4" aria-hidden="true" />
										</button>
									</div>
								</div>
							);
						})}
					</div>
				</div>
			</Modal>

			<Modal
				open={newPurchaseOpen}
				onClose={() => setNewPurchaseOpen(false)}
				title="Catat Nota Kulakan Baru"
				footer={
					<>
						<Button
							variant="secondary"
							onClick={() => setNewPurchaseOpen(false)}
						>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !npTotal}
							onClick={() =>
								void run(async () => {
									const res = await createQuickPurchaseFn({
										data: {
											totalInvoiceIdr: npTotal.replace(/[^0-9]/g, ""),
											paymentType: npPayType,
											walletCode:
												npPayType === "CASH_WALLET" ? npWallet : undefined,
											supplierId: npSupplierId || null,
											dueDate: npDueDate || null,
											receiptDataUrl: npPhoto,
											notes: npNotes,
										},
									});
									setNewPurchaseOpen(false);
									setNpTotal("");
									setNpNotes("");
									setNpPhoto(null);
									return `Nota ${res.invoiceNo} tersimpan. Klik "Rinci SKU" untuk memasukkan stok barang.`;
								})
							}
						>
							Simpan Nota Kulakan
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="np-total">Total Nota (Rp)</FieldLabel>
						<input
							id="np-total"
							type="number"
							step={1}
							value={npTotal}
							onChange={(e) => setNpTotal(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="np-pay">Pembayaran</FieldLabel>
							<select
								id="np-pay"
								value={npPayType}
								onChange={(e) =>
									setNpPayType(
										e.target.value as "CASH_WALLET" | "CREDIT_SUPPLIER",
									)
								}
								className={inputClass}
							>
								<option value="CASH_WALLET">Tunai / Dompet</option>
								<option value="CREDIT_SUPPLIER">Tempo (Utang Supplier)</option>
							</select>
						</div>
						{npPayType === "CASH_WALLET" ? (
							<div>
								<FieldLabel htmlFor="np-w">Dompet Sumber</FieldLabel>
								<select
									id="np-w"
									value={npWallet}
									onChange={(e) => setNpWallet(e.target.value as WalletCode)}
									className={inputClass}
								>
									<option value="KAS_LACI">Kas Laci</option>
									<option value="REKENING_JURAGAN">Rekening Juragan</option>
									<option value="CELENGAN">Celengan Toko</option>
								</select>
							</div>
						) : (
							<div>
								<FieldLabel htmlFor="np-due">Jatuh Tempo</FieldLabel>
								<input
									id="np-due"
									type="date"
									value={npDueDate}
									onChange={(e) => setNpDueDate(e.target.value)}
									className={inputClass}
								/>
							</div>
						)}
					</div>
					<div>
						<FieldLabel htmlFor="np-sup">Supplier</FieldLabel>
						<select
							id="np-sup"
							value={npSupplierId}
							onChange={(e) => setNpSupplierId(e.target.value)}
							className={inputClass}
						>
							<option value="">-- Belanja Grosir Umum --</option>
							{suppliers.map((s) => (
								<option key={s.id} value={s.id}>
									{s.name}
								</option>
							))}
						</select>
					</div>
					<div>
						<FieldLabel htmlFor="np-photo">Foto Nota (Opsional)</FieldLabel>
						<input
							id="np-photo"
							type="file"
							accept="image/*"
							onChange={async (e) => {
								const f = e.target.files?.[0];
								if (!f) return;
								setNpPhoto(await compressImageToDataUrl(f));
							}}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="np-notes">Catatan</FieldLabel>
						<input
							id="np-notes"
							value={npNotes}
							onChange={(e) => setNpNotes(e.target.value)}
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={spoilOpen}
				onClose={() => setSpoilOpen(false)}
				title="Catat Barang Rusak / Susut"
				footer={
					<>
						<Button variant="secondary" onClick={() => setSpoilOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !spProdId || !spUnitId}
							onClick={() =>
								void run(async () => {
									const res = await recordSpoilageFn({
										data: {
											productId: spProdId,
											productUnitId: spUnitId,
											qtyUnitMilli: String(
												Math.max(1, Math.round(Number(spQty || "1") * 1000)),
											),
											reason: spReason,
											notes: spNotes,
										},
									});
									setSpoilOpen(false);
									setSpNotes("");
									return `Spoilage tercatat (HPP ${formatIdrString(res.hppLossIdr)}).`;
								})
							}
						>
							Simpan Spoilage
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="j-sp-prod">Produk</FieldLabel>
						<select
							id="j-sp-prod"
							value={spProdId}
							onChange={(e) => {
								setSpProdId(e.target.value);
								const p = catalog?.products.find(
									(x) => x.id === e.target.value,
								);
								setSpUnitId(p?.units[0]?.id ?? "");
							}}
							className={inputClass}
						>
							<option value="">-- Pilih produk --</option>
							{(catalog?.products ?? []).map((p) => (
								<option key={p.id} value={p.id}>
									{p.name}
								</option>
							))}
						</select>
					</div>
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="j-sp-unit">Satuan</FieldLabel>
							<select
								id="j-sp-unit"
								value={spUnitId}
								onChange={(e) => setSpUnitId(e.target.value)}
								className={inputClass}
							>
								{(selectedSpProd?.units ?? []).map((u) => (
									<option key={u.id} value={u.id}>
										{u.unitName}
									</option>
								))}
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="j-sp-qty">Jumlah</FieldLabel>
							<input
								id="j-sp-qty"
								type="number"
								step="any"
								min="0.05"
								value={spQty}
								onChange={(e) => setSpQty(e.target.value)}
								className={`${inputClass} font-num`}
							/>
						</div>
					</div>
					<div>
						<FieldLabel htmlFor="j-sp-reason">Penyebab</FieldLabel>
						<select
							id="j-sp-reason"
							value={spReason}
							onChange={(e) =>
								setSpReason(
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
							<option value="KADALUARSA">Kadaluarsa / Basi</option>
							<option value="SUSUT_ALAMI">Susut Alami (Bensin/Beras)</option>
							<option value="BOCOR">Kemasan Bocor</option>
							<option value="LAINNYA">Lainnya</option>
						</select>
					</div>
					<div>
						<FieldLabel htmlFor="j-sp-notes">Keterangan</FieldLabel>
						<input
							id="j-sp-notes"
							value={spNotes}
							onChange={(e) => setSpNotes(e.target.value)}
							placeholder="Contoh: Telur pecah saat muat"
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={addSupOpen}
				onClose={() => setAddSupOpen(false)}
				title="Tambah Supplier / Sales Baru"
				footer={
					<>
						<Button variant="secondary" onClick={() => setAddSupOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || supName.trim().length < 2}
							onClick={() =>
								void run(async () => {
									await upsertSupplierFn({
										data: {
											name: supName.trim(),
											salesRepName: supSales.trim(),
											phone: supPhone.trim(),
											defaultTermDays: Number(supTerm || "7"),
										},
									});
									setAddSupOpen(false);
									setSupName("");
									setSupSales("");
									setSupPhone("");
									return "Supplier baru berhasil ditambahkan.";
								})
							}
						>
							Simpan Supplier
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="ops-sup-name">Nama Supplier / Agen</FieldLabel>
						<input
							id="ops-sup-name"
							value={supName}
							onChange={(e) => setSupName(e.target.value)}
							placeholder="Contoh: Agen Grosir Berkah"
							className={inputClass}
						/>
					</div>
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="ops-sup-sales">Nama Sales</FieldLabel>
							<input
								id="ops-sup-sales"
								value={supSales}
								onChange={(e) => setSupSales(e.target.value)}
								className={inputClass}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="ops-sup-phone">No. HP</FieldLabel>
							<input
								id="ops-sup-phone"
								value={supPhone}
								onChange={(e) => setSupPhone(e.target.value)}
								className={inputClass}
							/>
						</div>
					</div>
					<div>
						<FieldLabel htmlFor="ops-sup-term">Tempo Default (Hari)</FieldLabel>
						<input
							id="ops-sup-term"
							type="number"
							min={0}
							max={180}
							value={supTerm}
							onChange={(e) => setSupTerm(e.target.value)}
							className={`${inputClass} font-num`}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={Boolean(paySup)}
				onClose={() => setPaySup(null)}
				title={`Bayar Utang Supplier: ${paySup?.name ?? ""}`}
				subtitle={`Sisa utang saat ini: ${formatIdrString(paySup?.debt ?? "0")}`}
				footer={
					<>
						<Button variant="secondary" onClick={() => setPaySup(null)}>
							Batal
						</Button>
						<Button
							variant="accent"
							disabled={busy || !paySupAmount}
							onClick={() =>
								void run(async () => {
									if (!paySup) return "";
									const res = await paySupplierDebtFn({
										data: {
											supplierId: paySup.id,
											walletCode: paySupWallet,
											amountIdr: paySupAmount.replace(/[^0-9]/g, ""),
											notes: paySupNotes.trim() || undefined,
										},
									});
									setPaySup(null);
									return `Pembayaran sales tercatat. Sisa utang: ${formatIdrString(res.remainingPayableIdr)}.`;
								})
							}
						>
							Konfirmasi Pembayaran
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="ops-ps-amt">Nominal Bayar (Rp)</FieldLabel>
						<input
							id="ops-ps-amt"
							type="number"
							step={1}
							value={paySupAmount}
							onChange={(e) => setPaySupAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="ops-ps-wallet">Sumber Dompet</FieldLabel>
						<select
							id="ops-ps-wallet"
							value={paySupWallet}
							onChange={(e) => setPaySupWallet(e.target.value as WalletCode)}
							className={inputClass}
						>
							<option value="KAS_LACI">Kas Laci</option>
							<option value="CELENGAN">Celengan Toko</option>
							{isJuragan ? (
								<option value="REKENING_JURAGAN">Rekening Juragan</option>
							) : null}
						</select>
					</div>
					<div>
						<FieldLabel htmlFor="ops-ps-notes">Catatan (Opsional)</FieldLabel>
						<input
							id="ops-ps-notes"
							value={paySupNotes}
							onChange={(e) => setPaySupNotes(e.target.value)}
							placeholder="Contoh: Titip pelunasan ke sales Pak Budi"
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>
		</div>
	);
}
