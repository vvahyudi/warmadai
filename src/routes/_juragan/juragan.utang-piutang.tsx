import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, ShieldAlert, Wallet } from "lucide-react";
import { useState } from "react";
import { Modal } from "#/components/Modal";
import {
	Button,
	Card,
	ErrorPanel,
	FieldLabel,
	inputClass,
	LoadingPanel,
	StatusBadge,
} from "#/components/ui";
import type { WalletCode } from "#/domain/ledger";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import { getCatalogBundleFn } from "#/server/fn/catalog.fn";
import {
	getDebtsAdvancesFn,
	payCustomerKasbonFn,
	paySupplierDebtFn,
	recordKeeperAdvanceCashFn,
	recordKeeperAdvanceGoodsFn,
	upsertSupplierFn,
	writeOffBadDebtFn,
} from "#/server/fn/finance.fn";

export const Route = createFileRoute("/_juragan/juragan/utang-piutang")({
	component: JuraganUtangPiutangPage,
});

function JuraganUtangPiutangPage() {
	const queryClient = useQueryClient();
	const [tab, setTab] = useState<"KASBON" | "BON_PENJAGA" | "SUPPLIER">(
		"KASBON",
	);
	const [feedback, setFeedback] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// Kasbon modals
	const [payCust, setPayCust] = useState<{
		id: string;
		name: string;
		debt: string;
	} | null>(null);
	const [payCustAmount, setPayCustAmount] = useState("");
	const [payCustWallet, setPayCustWallet] = useState<WalletCode>("KAS_LACI");

	const [writeOffCust, setWriteOffCust] = useState<{
		id: string;
		name: string;
		debt: string;
	} | null>(null);
	const [writeOffReason, setWriteOffReason] = useState("");

	// Keeper advance modal
	const [bonOpen, setBonOpen] = useState(false);
	const [bonKeeperId, setBonKeeperId] = useState("");
	const [bonType, setBonType] = useState<"CASH" | "GOODS">("CASH");
	const [bonWallet, setBonWallet] = useState<WalletCode>("KAS_LACI");
	const [bonCash, setBonCash] = useState("");
	const [bonProdId, setBonProdId] = useState("");
	const [bonUnitId, setBonUnitId] = useState("");
	const [bonQty, setBonQty] = useState("1");
	const [bonNotes, setBonNotes] = useState("");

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
	const [paySupWallet, setPaySupWallet] =
		useState<WalletCode>("REKENING_JURAGAN");

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["juragan", "debts-advances"],
		queryFn: () => getDebtsAdvancesFn(),
		staleTime: 0,
	});

	const { data: catalog } = useQuery({
		queryKey: ["juragan", "catalog"],
		queryFn: () => getCatalogBundleFn(),
	});

	if (isLoading)
		return (
			<LoadingPanel label="Memuat kasbon pelanggan, bon penjaga, dan utang supplier..." />
		);
	if (error || !data) {
		return (
			<ErrorPanel
				message={error instanceof Error ? error.message : "Gagal memuat data."}
				onRetry={() => void refetch()}
			/>
		);
	}

	const run = async (fn: () => Promise<string>) => {
		setBusy(true);
		setFeedback(null);
		try {
			const msg = await fn();
			setFeedback(msg);
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback(err instanceof Error ? err.message : "Aksi gagal.");
		} finally {
			setBusy(false);
		}
	};

	const totalKasbon = data.customers.reduce(
		(s, c) => s + BigInt(c.outstandingDebtIdr),
		0n,
	);
	const totalBon = data.keepers.reduce(
		(s, k) => s + BigInt(k.totalBonPeriodIdr),
		0n,
	);
	const totalSupplier = data.suppliers.reduce(
		(s, sup) => s + BigInt(sup.outstandingPayableIdr),
		0n,
	);
	const selectedBonProd = catalog?.products.find((p) => p.id === bonProdId);

	return (
		<div className="space-y-4">
			<div>
				<h1 className="text-xl font-bold text-[var(--ink-primary)]">
					Pemisahan Kasbon Pelanggan, Bon Penjaga, & Utang Supplier
				</h1>
				<p className="text-sm text-[var(--ink-muted)]">
					Tiga entitas akuntansi ini dipisah mutlak pada periode{" "}
					{data.activePeriodCode} agar tidak pernah tercampur saat tutup buku.
				</p>
			</div>

			{feedback ? (
				<output className="block rounded-[10px] border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm font-semibold text-[var(--accent-profit-text)]">
					{feedback}
				</output>
			) : null}

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<Card>
					<p className="text-xs font-semibold text-[var(--ink-muted)]">
						1. Piutang Kasbon Pelanggan (Aset)
					</p>
					<p className="font-num mt-1 text-xl font-bold text-[var(--ink-primary)]">
						{formatIdrString(totalKasbon)}
					</p>
				</Card>
				<Card>
					<p className="text-xs font-semibold text-[var(--ink-muted)]">
						2. Bon / Prive Penjaga (Add-Back Aset, Potong Hak)
					</p>
					<p className="font-num mt-1 text-xl font-bold text-[var(--warn-text)]">
						{formatIdrString(totalBon)}
					</p>
				</Card>
				<Card>
					<p className="text-xs font-semibold text-[var(--ink-muted)]">
						3. Utang Supplier / Sales (Pengurang Aset)
					</p>
					<p className="font-num mt-1 text-xl font-bold text-[var(--danger-text)]">
						{formatIdrString(totalSupplier)}
					</p>
				</Card>
			</div>

			<div className="flex flex-wrap gap-2" role="tablist">
				{(
					[
						{
							id: "KASBON",
							label: `Kasbon Pelanggan (${data.customers.length})`,
						},
						{
							id: "BON_PENJAGA",
							label: `Bon / Prive Penjaga (${data.keepers.length})`,
						},
						{
							id: "SUPPLIER",
							label: `Utang Supplier (${data.suppliers.length})`,
						},
					] as const
				).map((t) => (
					<button
						key={t.id}
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						onClick={() => setTab(t.id)}
						className={`min-h-11 rounded-lg border px-4 text-sm font-bold ${
							tab === t.id
								? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
								: "border-[var(--border-default)] bg-[var(--bg-surface)]"
						}`}
					>
						{t.label}
					</button>
				))}
			</div>

			{tab === "KASBON" ? (
				<Card className="overflow-x-auto">
					<table className="w-full min-w-[700px] border-collapse text-sm">
						<thead>
							<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
								<th className="px-3 py-2">Pelanggan</th>
								<th className="px-3 py-2">Status</th>
								<th className="px-3 py-2 text-right">Sisa Kasbon</th>
								<th className="px-3 py-2 text-right">Aksi</th>
							</tr>
						</thead>
						<tbody>
							{data.customers.map((c) => {
								const hasDebt = BigInt(c.outstandingDebtIdr) > 0n;
								return (
									<tr
										key={c.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="px-3 py-2.5">
											<p className="font-bold">{c.name}</p>
											<p className="text-xs text-[var(--ink-muted)]">
												{c.phone || "-"} |{" "}
												{c.isSubscriber ? "Langganan" : "Umum"}
											</p>
										</td>
										<td className="px-3 py-2.5">
											<StatusBadge
												tone={
													c.collectibilityStatus === "LANCAR"
														? "profit"
														: "danger"
												}
											>
												{c.collectibilityStatus}
											</StatusBadge>
										</td>
										<td className="font-num px-3 py-2.5 text-right font-bold">
											{formatIdrString(c.outstandingDebtIdr)}
										</td>
										<td className="px-3 py-2.5 text-right">
											{hasDebt ? (
												<div className="inline-flex gap-1.5">
													<Button
														variant="accent"
														size="sm"
														onClick={() => {
															setPayCust({
																id: c.id,
																name: c.name,
																debt: c.outstandingDebtIdr,
															});
															setPayCustAmount(c.outstandingDebtIdr);
														}}
													>
														<Wallet
															className="h-3.5 w-3.5"
															aria-hidden="true"
														/>
														Cicil/Lunas
													</Button>
													<Button
														variant="danger"
														size="sm"
														onClick={() => {
															setWriteOffCust({
																id: c.id,
																name: c.name,
																debt: c.outstandingDebtIdr,
															});
															setWriteOffReason("");
														}}
													>
														<ShieldAlert
															className="h-3.5 w-3.5"
															aria-hidden="true"
														/>
														Hapus Buku Macet
													</Button>
												</div>
											) : (
												<span className="text-xs text-[var(--ink-muted)]">
													Lunas
												</span>
											)}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</Card>
			) : null}

			{tab === "BON_PENJAGA" ? (
				<div className="space-y-4">
					<div className="flex justify-end">
						<Button
							variant="primary"
							onClick={() => {
								setBonKeeperId(data.keepers[0]?.id ?? "");
								setBonOpen(true);
							}}
						>
							<Plus className="h-4 w-4" aria-hidden="true" />
							Catat Bon Penjaga (Tunai / Barang HPP)
						</Button>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{data.keepers.map((k) => (
							<Card key={k.id}>
								<p className="font-bold text-[var(--ink-primary)]">
									{k.displayName}
								</p>
								<p className="text-xs text-[var(--ink-muted)]">
									Akumulasi Bon Periode {data.activePeriodCode}
								</p>
								<p className="font-num mt-2 text-xl font-bold text-[var(--warn-text)]">
									{formatIdrString(k.totalBonPeriodIdr)}
								</p>
							</Card>
						))}
					</div>

					<Card className="overflow-x-auto">
						<table className="w-full min-w-[680px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Waktu</th>
									<th className="px-3 py-2">Penjaga</th>
									<th className="px-3 py-2">Jenis Bon</th>
									<th className="px-3 py-2 text-right">Nilai Potong Hak</th>
									<th className="px-3 py-2">Keterangan</th>
								</tr>
							</thead>
							<tbody>
								{data.keeperAdvances.map((a) => (
									<tr
										key={a.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="font-num px-3 py-2 text-xs">
											{formatDateTimeWib(a.occurredAt)}
										</td>
										<td className="px-3 py-2 font-semibold">{a.keeperName}</td>
										<td className="px-3 py-2">
											<StatusBadge tone="warn">
												{a.advanceType === "GOODS_HPP"
													? `Barang HPP (${a.productName})`
													: a.advanceType}
											</StatusBadge>
										</td>
										<td className="font-num px-3 py-2 text-right font-bold">
											{formatIdrString(a.amountSignedIdr)}
										</td>
										<td className="px-3 py-2 text-xs text-[var(--ink-muted)]">
											{a.notes}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</Card>
				</div>
			) : null}

			{tab === "SUPPLIER" ? (
				<div className="space-y-4">
					<div className="flex justify-end">
						<Button variant="primary" onClick={() => setAddSupOpen(true)}>
							<Plus className="h-4 w-4" aria-hidden="true" />
							Tambah Supplier / Sales
						</Button>
					</div>

					<Card className="overflow-x-auto">
						<table className="w-full min-w-[680px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Supplier & Sales</th>
									<th className="px-3 py-2">Tempo Default</th>
									<th className="px-3 py-2 text-right">Sisa Utang</th>
									<th className="px-3 py-2 text-right">Aksi</th>
								</tr>
							</thead>
							<tbody>
								{data.suppliers.map((s) => {
									const hasPayable = BigInt(s.outstandingPayableIdr) > 0n;
									return (
										<tr
											key={s.id}
											className="border-b border-[var(--border-default)]"
										>
											<td className="px-3 py-2.5">
												<p className="font-bold">{s.name}</p>
												<p className="text-xs text-[var(--ink-muted)]">
													{s.salesRepName || "-"} | {s.phone || "-"}
												</p>
											</td>
											<td className="font-num px-3 py-2.5 text-xs">
												{s.defaultTermDays} hari
											</td>
											<td className="font-num px-3 py-2.5 text-right font-bold text-[var(--danger-text)]">
												{formatIdrString(s.outstandingPayableIdr)}
											</td>
											<td className="px-3 py-2.5 text-right">
												{hasPayable ? (
													<Button
														variant="primary"
														size="sm"
														onClick={() => {
															setPaySup({
																id: s.id,
																name: s.name,
																debt: s.outstandingPayableIdr,
															});
															setPaySupAmount(s.outstandingPayableIdr);
														}}
													>
														Bayar Utang
													</Button>
												) : (
													<span className="text-xs text-[var(--ink-muted)]">
														Lunas
													</span>
												)}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</Card>
				</div>
			) : null}

			<Modal
				open={Boolean(payCust)}
				onClose={() => setPayCust(null)}
				title={`Terima Cicilan: ${payCust?.name ?? ""}`}
				footer={
					<>
						<Button variant="secondary" onClick={() => setPayCust(null)}>
							Batal
						</Button>
						<Button
							variant="accent"
							disabled={busy || !payCustAmount}
							onClick={() =>
								void run(async () => {
									if (!payCust) return "";
									await payCustomerKasbonFn({
										data: {
											customerId: payCust.id,
											amountIdr: payCustAmount.replace(/[^0-9]/g, ""),
											walletCode: payCustWallet,
										},
									});
									setPayCust(null);
									return "Cicilan kasbon pelanggan berhasil dicatat.";
								})
							}
						>
							Simpan Pembayaran
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="jc-amt">Nominal Bayar (Rp)</FieldLabel>
						<input
							id="jc-amt"
							type="number"
							step={1}
							value={payCustAmount}
							onChange={(e) => setPayCustAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="jc-w">Masuk ke Dompet</FieldLabel>
						<select
							id="jc-w"
							value={payCustWallet}
							onChange={(e) => setPayCustWallet(e.target.value as WalletCode)}
							className={inputClass}
						>
							<option value="KAS_LACI">Kas Laci</option>
							<option value="REKENING_JURAGAN">Rekening Juragan</option>
						</select>
					</div>
				</div>
			</Modal>

			<Modal
				open={Boolean(writeOffCust)}
				onClose={() => setWriteOffCust(null)}
				title={`Hapus Buku Kasbon Macet: ${writeOffCust?.name ?? ""}`}
				subtitle={`Nominal dihapus buku: ${formatIdrString(writeOffCust?.debt ?? "0")}. Nilai ini akan tampil eksplisit pada Diagnosa Selisih Tutup Buku.`}
				footer={
					<>
						<Button variant="secondary" onClick={() => setWriteOffCust(null)}>
							Batal
						</Button>
						<Button
							variant="danger"
							disabled={busy || writeOffReason.trim().length < 3}
							onClick={() =>
								void run(async () => {
									if (!writeOffCust) return "";
									await writeOffBadDebtFn({
										data: {
											customerId: writeOffCust.id,
											reason: writeOffReason.trim(),
										},
									});
									setWriteOffCust(null);
									return "Kasbon macet dihapus buku dan dicatat di audit trail.";
								})
							}
						>
							Konfirmasi Hapus Buku
						</Button>
					</>
				}
			>
				<div>
					<FieldLabel htmlFor="wo-reason">Alasan Hapus Buku (Wajib)</FieldLabel>
					<input
						id="wo-reason"
						value={writeOffReason}
						onChange={(e) => setWriteOffReason(e.target.value)}
						placeholder="Contoh: Pelanggan pindah alamat > 6 bulan tidak tertagih"
						className={inputClass}
					/>
				</div>
			</Modal>

			<Modal
				open={bonOpen}
				onClose={() => setBonOpen(false)}
				title="Catat Bon / Prive Penjaga"
				subtitle="Pengambilan barang dihitung otomatis pada nilai HPP/kulakan dan memotong hak penjaga saat tutup buku."
				footer={
					<>
						<Button variant="secondary" onClick={() => setBonOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !bonKeeperId}
							onClick={() =>
								void run(async () => {
									if (bonType === "CASH") {
										await recordKeeperAdvanceCashFn({
											data: {
												keeperUserId: bonKeeperId,
												walletCode: bonWallet,
												amountIdr: bonCash.replace(/[^0-9]/g, ""),
												notes: bonNotes,
											},
										});
										setBonOpen(false);
										setBonCash("");
										setBonNotes("");
										return "Bon tunai penjaga tercatat.";
									}
									const res = await recordKeeperAdvanceGoodsFn({
										data: {
											keeperUserId: bonKeeperId,
											productId: bonProdId,
											productUnitId: bonUnitId,
											qtyUnitMilli: String(
												Math.max(1, Math.round(Number(bonQty || "1") * 1000)),
											),
											notes: bonNotes,
										},
									});
									setBonOpen(false);
									setBonNotes("");
									return `Bon barang penjaga tercatat pada nilai HPP ${formatIdrString(res.hppChargedIdr)}.`;
								})
							}
						>
							Simpan Bon Penjaga
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="jb-keeper">Nama Penjaga</FieldLabel>
							<select
								id="jb-keeper"
								value={bonKeeperId}
								onChange={(e) => setBonKeeperId(e.target.value)}
								className={inputClass}
							>
								{data.keepers.map((k) => (
									<option key={k.id} value={k.id}>
										{k.displayName}
									</option>
								))}
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="jb-type">Jenis Bon</FieldLabel>
							<select
								id="jb-type"
								value={bonType}
								onChange={(e) => setBonType(e.target.value as "CASH" | "GOODS")}
								className={inputClass}
							>
								<option value="CASH">Uang Tunai</option>
								<option value="GOODS">Barang Dagangan (HPP)</option>
							</select>
						</div>
					</div>

					{bonType === "CASH" ? (
						<div className="grid grid-cols-2 gap-3">
							<div>
								<FieldLabel htmlFor="jb-wallet">Dari Dompet</FieldLabel>
								<select
									id="jb-wallet"
									value={bonWallet}
									onChange={(e) => setBonWallet(e.target.value as WalletCode)}
									className={inputClass}
								>
									<option value="KAS_LACI">Kas Laci</option>
									<option value="REKENING_JURAGAN">Rekening Juragan</option>
								</select>
							</div>
							<div>
								<FieldLabel htmlFor="jb-amt">Nominal (Rp)</FieldLabel>
								<input
									id="jb-amt"
									type="number"
									step={1}
									value={bonCash}
									onChange={(e) => setBonCash(e.target.value)}
									className={`${inputClass} font-num font-bold`}
								/>
							</div>
						</div>
					) : (
						<div className="grid grid-cols-3 gap-2.5">
							<div>
								<FieldLabel htmlFor="jb-prod">Produk</FieldLabel>
								<select
									id="jb-prod"
									value={bonProdId}
									onChange={(e) => {
										setBonProdId(e.target.value);
										const p = catalog?.products.find(
											(x) => x.id === e.target.value,
										);
										setBonUnitId(p?.units[0]?.id ?? "");
									}}
									className={inputClass}
								>
									<option value="">-- Pilih --</option>
									{(catalog?.products ?? []).map((p) => (
										<option key={p.id} value={p.id}>
											{p.name}
										</option>
									))}
								</select>
							</div>
							<div>
								<FieldLabel htmlFor="jb-unit">Satuan</FieldLabel>
								<select
									id="jb-unit"
									value={bonUnitId}
									onChange={(e) => setBonUnitId(e.target.value)}
									className={inputClass}
								>
									{(selectedBonProd?.units ?? []).map((u) => (
										<option key={u.id} value={u.id}>
											{u.unitName}
										</option>
									))}
								</select>
							</div>
							<div>
								<FieldLabel htmlFor="jb-qty">Qty</FieldLabel>
								<input
									id="jb-qty"
									type="number"
									step="any"
									value={bonQty}
									onChange={(e) => setBonQty(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
						</div>
					)}

					<div>
						<FieldLabel htmlFor="jb-notes">Catatan</FieldLabel>
						<input
							id="jb-notes"
							value={bonNotes}
							onChange={(e) => setBonNotes(e.target.value)}
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={addSupOpen}
				onClose={() => setAddSupOpen(false)}
				title="Tambah Supplier / Sales"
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
									return "Supplier baru ditambahkan.";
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
						<FieldLabel htmlFor="sup-name">Nama Supplier / Agen</FieldLabel>
						<input
							id="sup-name"
							value={supName}
							onChange={(e) => setSupName(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="sup-sales">Nama Sales</FieldLabel>
							<input
								id="sup-sales"
								value={supSales}
								onChange={(e) => setSupSales(e.target.value)}
								className={inputClass}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="sup-term">Tempo (Hari)</FieldLabel>
							<input
								id="sup-term"
								type="number"
								step={1}
								value={supTerm}
								onChange={(e) => setSupTerm(e.target.value)}
								className={`${inputClass} font-num`}
							/>
						</div>
					</div>
					<div>
						<FieldLabel htmlFor="sup-phone">No. HP / WA</FieldLabel>
						<input
							id="sup-phone"
							value={supPhone}
							onChange={(e) => setSupPhone(e.target.value)}
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={Boolean(paySup)}
				onClose={() => setPaySup(null)}
				title={`Pelunasan Utang Supplier: ${paySup?.name ?? ""}`}
				footer={
					<>
						<Button variant="secondary" onClick={() => setPaySup(null)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !paySupAmount}
							onClick={() =>
								void run(async () => {
									if (!paySup) return "";
									await paySupplierDebtFn({
										data: {
											supplierId: paySup.id,
											walletCode: paySupWallet,
											amountIdr: paySupAmount.replace(/[^0-9]/g, ""),
										},
									});
									setPaySup(null);
									return "Pembayaran utang supplier berhasil dicatat.";
								})
							}
						>
							Bayar Sekarang
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="ps-amt">Nominal Bayar (Rp)</FieldLabel>
						<input
							id="ps-amt"
							type="number"
							step={1}
							value={paySupAmount}
							onChange={(e) => setPaySupAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="ps-w">Sumber Dompet</FieldLabel>
						<select
							id="ps-w"
							value={paySupWallet}
							onChange={(e) => setPaySupWallet(e.target.value as WalletCode)}
							className={inputClass}
						>
							<option value="REKENING_JURAGAN">Rekening Juragan</option>
							<option value="KAS_LACI">Kas Laci</option>
							<option value="CELENGAN">Celengan Toko</option>
						</select>
					</div>
				</div>
			</Modal>
		</div>
	);
}
