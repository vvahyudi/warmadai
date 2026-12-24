import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
	ArrowLeftRight,
	CheckCircle2,
	PlusCircle,
	Receipt,
} from "lucide-react";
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
import {
	EXPENSE_CATEGORIES,
	EXPENSE_CATEGORY_LABELS,
	type ExpenseCategory,
	WALLET_CODES,
	WALLET_LABELS,
	type WalletCode,
} from "#/domain/ledger";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	confirmTransitorisFn,
	createInternalTransferFn,
	getWalletsLedgerFn,
	recordCapitalAdjustmentFn,
	recordExpenseFn,
} from "#/server/fn/finance.fn";

export const Route = createFileRoute("/_juragan/juragan/dompet")({
	component: JuraganDompetPage,
});

function JuraganDompetPage() {
	const queryClient = useQueryClient();
	const [walletFilter, setWalletFilter] = useState<WalletCode | "ALL">("ALL");
	const [feedback, setFeedback] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// Modals
	const [transferOpen, setTransferOpen] = useState(false);
	const [fromWallet, setFromWallet] = useState<WalletCode>("KAS_LACI");
	const [toWallet, setToWallet] = useState<WalletCode>("REKENING_JURAGAN");
	const [transferAmount, setTransferAmount] = useState("");
	const [transferNotes, setTransferNotes] = useState("");

	const [expenseOpen, setExpenseOpen] = useState(false);
	const [expWallet, setExpWallet] = useState<WalletCode>("KAS_LACI");
	const [expCat, setExpCat] = useState<ExpenseCategory>("LISTRIK_TOKEN");
	const [expAmount, setExpAmount] = useState("");
	const [expNotes, setExpNotes] = useState("");

	const [capitalOpen, setCapitalOpen] = useState(false);
	const [capDir, setCapDir] = useState<"INJECTION" | "WITHDRAWAL">("INJECTION");
	const [capWallet, setCapWallet] = useState<WalletCode>("REKENING_JURAGAN");
	const [capAmount, setCapAmount] = useState("");
	const [capNotes, setCapNotes] = useState("");

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["juragan", "wallets", walletFilter],
		queryFn: () =>
			getWalletsLedgerFn({
				data: walletFilter === "ALL" ? undefined : { walletCode: walletFilter },
			}),
		staleTime: 0,
	});

	if (isLoading)
		return <LoadingPanel label="Memuat buku besar 4 dompet warung..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat dompet."
				}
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

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-xl font-bold text-[var(--ink-primary)]">
						Buku Besar Multi-Dompet & Arus Kas
					</h1>
					<p className="text-sm text-[var(--ink-muted)]">
						Mutasi antar-dompet, kulakan, bon penjaga, dan biaya operasional
						dipisah tegas agar laba akurat.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button variant="secondary" onClick={() => setTransferOpen(true)}>
						<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
						Mutasi Internal
					</Button>
					<Button variant="secondary" onClick={() => setCapitalOpen(true)}>
						<PlusCircle className="h-4 w-4" aria-hidden="true" />
						Setor/Tarik Modal
					</Button>
					<Button variant="primary" onClick={() => setExpenseOpen(true)}>
						<Receipt className="h-4 w-4" aria-hidden="true" />
						Catat Biaya Operasional
					</Button>
				</div>
			</div>

			{feedback ? (
				<output className="mui-alert mui-alert-profit block font-semibold">
					{feedback}
				</output>
			) : null}

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{data.wallets.map((w) => (
					<Card key={w.id}>
						<p className="text-xs font-medium text-[var(--mui-text-muted)]">
							{w.name}
						</p>
						<p className="font-num mt-1 text-xl font-bold tracking-tight text-[var(--mui-text-strong)]">
							{formatIdrString(w.balanceIdr)}
						</p>
					</Card>
				))}
			</div>

			{data.pendingTransitoris.length > 0 ? (
				<div className="mui-alert mui-alert-warn flex-col items-stretch gap-3 p-4">
					<h2 className="text-base font-bold">
						Konfirmasi Setoran Transitoris ({data.pendingTransitoris.length})
					</h2>
					<div className="space-y-2">
						{data.pendingTransitoris.map((p) => (
							<div
								key={p.id}
								className="mui-sheet mui-sheet-flat flex flex-wrap items-center justify-between gap-3 p-3"
							>
								<div>
									<p className="font-num text-base font-bold text-[var(--mui-text-strong)]">
										{formatIdrString(p.amountIdr)}
									</p>
									<p className="text-xs text-[var(--mui-text-muted)]">
										Disetor oleh {p.actorName} pada{" "}
										{formatDateTimeWib(p.occurredAt)} | {p.notes}
									</p>
								</div>
								<Button
									variant="accent"
									size="sm"
									disabled={busy}
									onClick={() =>
										void run(async () => {
											await confirmTransitorisFn({
												data: {
													transactionId: p.id,
													targetWalletCode: "REKENING_JURAGAN",
												},
											});
											return `Setoran ${formatIdrString(p.amountIdr)} dikonfirmasi masuk Rekening Juragan.`;
										})
									}
								>
									<CheckCircle2 className="h-4 w-4" aria-hidden="true" />
									Konfirmasi Masuk Rek. Juragan
								</Button>
							</div>
						))}
					</div>
				</div>
			) : null}

			<Card className="space-y-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
						Riwayat Buku Besar Imutabel
					</h2>
					<div className="flex flex-wrap gap-1.5">
						<button
							type="button"
							onClick={() => setWalletFilter("ALL")}
							aria-pressed={walletFilter === "ALL"}
							className={`mui-btn mui-btn-sm ${
								walletFilter === "ALL" ? "mui-btn-primary" : ""
							}`}
						>
							Semua Dompet
						</button>
						{WALLET_CODES.map((code) => (
							<button
								key={code}
								type="button"
								onClick={() => setWalletFilter(code)}
								aria-pressed={walletFilter === code}
								className={`mui-btn mui-btn-sm ${
									walletFilter === code ? "mui-btn-primary" : ""
								}`}
							>
								{WALLET_LABELS[code]}
							</button>
						))}
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="mui-table min-w-[780px]">
						<thead>
							<tr>
								<th>Waktu</th>
								<th>Dompet</th>
								<th>Klasifikasi</th>
								<th className="text-right">Mutasi</th>
								<th className="text-right">Saldo Akhir</th>
								<th>Pelaku & Keterangan</th>
							</tr>
						</thead>
						<tbody>
							{data.transactions.map((t) => {
								const isPositive = BigInt(t.amountSignedIdr) >= 0n;
								return (
									<tr key={t.id}>
										<td className="font-num text-xs">
											{formatDateTimeWib(t.occurredAt)}
										</td>
										<td className="text-xs font-semibold text-[var(--mui-text-strong)]">
											{t.walletName}
										</td>
										<td>
											<StatusBadge
												tone={
													t.txType.includes("INTERNAL_TRANSFER")
														? "neutral"
														: t.txType === "OPERATIONAL_EXPENSE" ||
																t.txType === "MEAL_ALLOWANCE"
															? "danger"
															: isPositive
																? "profit"
																: "warn"
												}
											>
												{t.txType}
											</StatusBadge>
										</td>
										<td
											className={`font-num text-right font-bold ${
												isPositive
													? "text-[var(--mui-success)]"
													: "text-[var(--mui-danger)]"
											}`}
										>
											{isPositive ? "+" : ""}
											{formatIdrString(t.amountSignedIdr)}
										</td>
										<td className="font-num text-right text-[var(--mui-text-strong)]">
											{formatIdrString(t.balanceAfterIdr)}
										</td>
										<td className="text-xs text-[var(--mui-text-muted)]">
											<strong className="text-[var(--mui-text-strong)]">
												{t.actorName}
											</strong>{" "}
											| {t.notes}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</Card>

			<Modal
				open={transferOpen}
				onClose={() => setTransferOpen(false)}
				title="Mutasi Internal Antar-Dompet"
				subtitle="Tidak dihitung sebagai pengeluaran atau pengurang laba."
				footer={
					<>
						<Button variant="secondary" onClick={() => setTransferOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !transferAmount}
							onClick={() =>
								void run(async () => {
									await createInternalTransferFn({
										data: {
											fromWalletCode: fromWallet,
											toWalletCode: toWallet,
											amountIdr: transferAmount.replace(/[^0-9]/g, ""),
											notes: transferNotes,
										},
									});
									setTransferOpen(false);
									setTransferAmount("");
									setTransferNotes("");
									return "Mutasi internal antar-dompet tercatat.";
								})
							}
						>
							Catat Mutasi Internal
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="m-from">Dari Dompet</FieldLabel>
							<select
								id="m-from"
								value={fromWallet}
								onChange={(e) => setFromWallet(e.target.value as WalletCode)}
								className={inputClass}
							>
								{WALLET_CODES.map((c) => (
									<option key={c} value={c}>
										{WALLET_LABELS[c]}
									</option>
								))}
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="m-to">Ke Dompet</FieldLabel>
							<select
								id="m-to"
								value={toWallet}
								onChange={(e) => setToWallet(e.target.value as WalletCode)}
								className={inputClass}
							>
								{WALLET_CODES.map((c) => (
									<option key={c} value={c}>
										{WALLET_LABELS[c]}
									</option>
								))}
							</select>
						</div>
					</div>
					<div>
						<FieldLabel htmlFor="m-amt">Nominal (Rp)</FieldLabel>
						<input
							id="m-amt"
							type="number"
							step={1}
							value={transferAmount}
							onChange={(e) => setTransferAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="m-note">Catatan</FieldLabel>
						<input
							id="m-note"
							value={transferNotes}
							onChange={(e) => setTransferNotes(e.target.value)}
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={expenseOpen}
				onClose={() => setExpenseOpen(false)}
				title="Catat Biaya Operasional"
				subtitle="Mengurangi laba bersih periode secara langsung."
				footer={
					<>
						<Button variant="secondary" onClick={() => setExpenseOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !expAmount || expNotes.trim().length < 2}
							onClick={() =>
								void run(async () => {
									await recordExpenseFn({
										data: {
											walletCode: expWallet,
											expenseCategory: expCat,
											amountIdr: expAmount.replace(/[^0-9]/g, ""),
											notes: expNotes.trim(),
										},
									});
									setExpenseOpen(false);
									setExpAmount("");
									setExpNotes("");
									return "Biaya operasional berhasil dicatat.";
								})
							}
						>
							Simpan Biaya
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="e-wallet">Dompet Sumber</FieldLabel>
							<select
								id="e-wallet"
								value={expWallet}
								onChange={(e) => setExpWallet(e.target.value as WalletCode)}
								className={inputClass}
							>
								<option value="KAS_LACI">Kas Laci</option>
								<option value="REKENING_JURAGAN">Rekening Juragan</option>
								<option value="CELENGAN">Celengan Toko</option>
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="e-cat">Kategori</FieldLabel>
							<select
								id="e-cat"
								value={expCat}
								onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
								className={inputClass}
							>
								{EXPENSE_CATEGORIES.map((cat) => (
									<option key={cat} value={cat}>
										{EXPENSE_CATEGORY_LABELS[cat]}
									</option>
								))}
							</select>
						</div>
					</div>
					<div>
						<FieldLabel htmlFor="e-amt">Nominal (Rp)</FieldLabel>
						<input
							id="e-amt"
							type="number"
							step={1}
							value={expAmount}
							onChange={(e) => setExpAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="e-notes">Keterangan</FieldLabel>
						<input
							id="e-notes"
							value={expNotes}
							onChange={(e) => setExpNotes(e.target.value)}
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={capitalOpen}
				onClose={() => setCapitalOpen(false)}
				title="Setor / Tarik Modal Kerja Juragan"
				subtitle="Menyesuaikan basis Modal Kerja periode berjalan agar perhitungan laba tetap akurat (Zero-Diff)."
				footer={
					<>
						<Button variant="secondary" onClick={() => setCapitalOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !capAmount || capNotes.trim().length < 2}
							onClick={() =>
								void run(async () => {
									await recordCapitalAdjustmentFn({
										data: {
											direction: capDir,
											walletCode: capWallet,
											amountIdr: capAmount.replace(/[^0-9]/g, ""),
											notes: capNotes.trim(),
										},
									});
									setCapitalOpen(false);
									setCapAmount("");
									setCapNotes("");
									return "Penyesuaian modal kerja tercatat.";
								})
							}
						>
							Simpan Penyesuaian Modal
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="cap-dir">Jenis</FieldLabel>
							<select
								id="cap-dir"
								value={capDir}
								onChange={(e) =>
									setCapDir(e.target.value as "INJECTION" | "WITHDRAWAL")
								}
								className={inputClass}
							>
								<option value="INJECTION">Tambah Modal Kerja (+)</option>
								<option value="WITHDRAWAL">Tarik Modal Kerja (-)</option>
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="cap-w">Dompet</FieldLabel>
							<select
								id="cap-w"
								value={capWallet}
								onChange={(e) => setCapWallet(e.target.value as WalletCode)}
								className={inputClass}
							>
								<option value="REKENING_JURAGAN">Rekening Juragan</option>
								<option value="KAS_LACI">Kas Laci</option>
								<option value="CELENGAN">Celengan Toko</option>
							</select>
						</div>
					</div>
					<div>
						<FieldLabel htmlFor="cap-amt">Nominal (Rp)</FieldLabel>
						<input
							id="cap-amt"
							type="number"
							step={1}
							value={capAmount}
							onChange={(e) => setCapAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="cap-notes">Keterangan</FieldLabel>
						<input
							id="cap-notes"
							value={capNotes}
							onChange={(e) => setCapNotes(e.target.value)}
							placeholder="Contoh: Tambahan modal stok menjelang Ramadhan"
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>
		</div>
	);
}
