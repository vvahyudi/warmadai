import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Wallet } from "lucide-react";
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
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	getDebtsAdvancesFn,
	payCustomerKasbonFn,
	upsertCustomerFn,
} from "#/server/fn/finance.fn";

export const Route = createFileRoute("/_kasir/kasir/kasbon")({
	component: KasirKasbonPage,
});

function KasirKasbonPage() {
	const queryClient = useQueryClient();
	const [payTarget, setPayTarget] = useState<{
		id: string;
		name: string;
		outstandingDebtIdr: string;
	} | null>(null);
	const [payAmount, setPayAmount] = useState("");
	const [payWallet, setPayWallet] = useState<WalletCode>("KAS_LACI");
	const [payNotes, setPayNotes] = useState("");

	const [addOpen, setAddOpen] = useState(false);
	const [custName, setCustName] = useState("");
	const [custPhone, setCustPhone] = useState("");
	const [custAddr, setCustAddr] = useState("");
	const [custSub, setCustSub] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["pos", "debts-advances"],
		queryFn: () => getDebtsAdvancesFn(),
	});

	if (isLoading)
		return <LoadingPanel label="Memuat buku kasbon pelanggan..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat kasbon."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const totalReceivables = data.customers.reduce(
		(s, c) => s + BigInt(c.outstandingDebtIdr),
		0n,
	);

	const handlePay = async () => {
		if (!payTarget || !payAmount) return;
		setBusy(true);
		setNotice(null);
		try {
			await payCustomerKasbonFn({
				data: {
					customerId: payTarget.id,
					amountIdr: payAmount.replace(/[^0-9]/g, ""),
					walletCode: payWallet,
					notes: payNotes,
				},
			});
			setNotice(
				`Cicilan kasbon ${payTarget.name} (${formatIdrString(payAmount)}) masuk ke ${payWallet === "KAS_LACI" ? "Kas Laci" : "Rekening Juragan"}.`,
			);
			setPayTarget(null);
			setPayAmount("");
			setPayNotes("");
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setNotice(
				err instanceof Error ? err.message : "Gagal menyimpan cicilan.",
			);
		} finally {
			setBusy(false);
		}
	};

	const handleAddCustomer = async () => {
		if (custName.trim().length < 2) return;
		setBusy(true);
		try {
			await upsertCustomerFn({
				data: {
					name: custName.trim(),
					phone: custPhone.trim(),
					addressNote: custAddr.trim(),
					isSubscriber: custSub,
				},
			});
			setCustName("");
			setCustPhone("");
			setCustAddr("");
			setCustSub(false);
			setAddOpen(false);
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-xl font-bold text-[var(--ink-primary)]">
						Buku Kasbon Pelanggan
					</h1>
					<p className="text-sm text-[var(--ink-muted)]">
						Total piutang aktif:{" "}
						<strong className="font-num text-[var(--ink-primary)]">
							{formatIdrString(totalReceivables)}
						</strong>
					</p>
				</div>
				<Button variant="primary" onClick={() => setAddOpen(true)}>
					<Plus className="h-4 w-4" aria-hidden="true" />
					Tambah Pelanggan
				</Button>
			</div>

			{notice ? (
				<output className="block rounded-[10px] border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm font-semibold text-[var(--accent-profit-text)]">
					{notice}
				</output>
			) : null}

			{data.customers.length === 0 ? (
				<EmptyPanel
					title="Belum ada pelanggan terdaftar"
					description="Tambahkan pelanggan tetap atau pelanggan kasbon agar pencatatan piutang lebih rapi."
					action={
						<Button variant="primary" onClick={() => setAddOpen(true)}>
							Tambah Pelanggan Pertama
						</Button>
					}
				/>
			) : (
				<div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
					{data.customers.map((c) => {
						const hasDebt = BigInt(c.outstandingDebtIdr) > 0n;
						return (
							<Card key={c.id} className="flex flex-col justify-between gap-3">
								<div>
									<div className="flex items-start justify-between gap-2">
										<div>
											<p className="font-bold text-[var(--ink-primary)]">
												{c.name}
											</p>
											<p className="text-xs text-[var(--ink-muted)]">
												{c.phone || "Tanpa HP"}{" "}
												{c.addressNote ? `| ${c.addressNote}` : ""}
											</p>
										</div>
										<div className="flex flex-wrap gap-1">
											{c.isSubscriber ? (
												<StatusBadge tone="profit">Langganan</StatusBadge>
											) : null}
											{c.collectibilityStatus === "MACET" ? (
												<StatusBadge tone="danger">Macet</StatusBadge>
											) : null}
										</div>
									</div>

									<div className="mt-3 rounded-lg bg-[var(--bg-subtle)] p-2.5">
										<p className="text-xs text-[var(--ink-muted)]">
											Sisa Kasbon
										</p>
										<p
											className={`font-num text-lg font-bold ${
												hasDebt
													? "text-[var(--brand-primary-text)]"
													: "text-[var(--accent-profit-text)]"
											}`}
										>
											{formatIdrString(c.outstandingDebtIdr)}
										</p>
									</div>
								</div>

								<Button
									variant={hasDebt ? "accent" : "secondary"}
									disabled={!hasDebt}
									onClick={() => {
										setPayTarget(c);
										setPayAmount(c.outstandingDebtIdr);
									}}
								>
									<Wallet className="h-4 w-4" aria-hidden="true" />
									{hasDebt ? "Terima Cicilan / Lunas" : "Lunas"}
								</Button>
							</Card>
						);
					})}
				</div>
			)}

			<Card className="space-y-3">
				<h2 className="text-base font-bold text-[var(--ink-primary)]">
					Riwayat Kasbon Terbaru
				</h2>
				{data.receivableHistory.length === 0 ? (
					<p className="text-sm text-[var(--ink-muted)]">
						Belum ada mutasi kasbon pelanggan di periode ini.
					</p>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-[600px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Waktu</th>
									<th className="px-3 py-2">Pelanggan</th>
									<th className="px-3 py-2">Jenis</th>
									<th className="px-3 py-2 text-right">Nominal</th>
									<th className="px-3 py-2 text-right">Saldo Akhir</th>
									<th className="px-3 py-2">Keterangan</th>
								</tr>
							</thead>
							<tbody>
								{data.receivableHistory.map((r) => (
									<tr
										key={r.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="font-num px-3 py-2 text-xs">
											{formatDateTimeWib(r.occurredAt)}
										</td>
										<td className="px-3 py-2 font-semibold">
											{r.customerName}
										</td>
										<td className="px-3 py-2 text-xs">{r.entryType}</td>
										<td className="font-num px-3 py-2 text-right font-semibold">
											{formatIdrString(r.amountSignedIdr)}
										</td>
										<td className="font-num px-3 py-2 text-right">
											{formatIdrString(r.balanceAfterIdr)}
										</td>
										<td className="px-3 py-2 text-xs text-[var(--ink-muted)]">
											{r.notes}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</Card>

			<Modal
				open={Boolean(payTarget)}
				onClose={() => setPayTarget(null)}
				title={`Terima Cicilan: ${payTarget?.name ?? ""}`}
				subtitle={`Sisa kasbon saat ini: ${formatIdrString(payTarget?.outstandingDebtIdr ?? "0")}`}
				footer={
					<>
						<Button variant="secondary" onClick={() => setPayTarget(null)}>
							Batal
						</Button>
						<Button
							variant="accent"
							disabled={busy || !payAmount}
							onClick={() => void handlePay()}
						>
							Simpan Pembayaran
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="pay-amount">Nominal Dibayar (Rp)</FieldLabel>
						<input
							id="pay-amount"
							type="number"
							step={1}
							min={1}
							value={payAmount}
							onChange={(e) => setPayAmount(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="pay-wallet">Masuk ke Dompet</FieldLabel>
						<select
							id="pay-wallet"
							value={payWallet}
							onChange={(e) => setPayWallet(e.target.value as WalletCode)}
							className={inputClass}
						>
							<option value="KAS_LACI">Kas Laci (Tunai)</option>
							<option value="REKENING_JURAGAN">
								Rekening Juragan (Transfer/QRIS)
							</option>
						</select>
					</div>
					<div>
						<FieldLabel htmlFor="pay-notes">Catatan</FieldLabel>
						<input
							id="pay-notes"
							value={payNotes}
							onChange={(e) => setPayNotes(e.target.value)}
							placeholder="Cicilan tahap 1 / lunas"
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={addOpen}
				onClose={() => setAddOpen(false)}
				title="Tambah Pelanggan Warung"
				footer={
					<>
						<Button variant="secondary" onClick={() => setAddOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || custName.trim().length < 2}
							onClick={() => void handleAddCustomer()}
						>
							Simpan
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="c-name">Nama Pelanggan</FieldLabel>
						<input
							id="c-name"
							value={custName}
							onChange={(e) => setCustName(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="c-phone">No. HP</FieldLabel>
						<input
							id="c-phone"
							value={custPhone}
							onChange={(e) => setCustPhone(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="c-addr">Catatan Alamat</FieldLabel>
						<input
							id="c-addr"
							value={custAddr}
							onChange={(e) => setCustAddr(e.target.value)}
							className={inputClass}
						/>
					</div>
					<label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
						<input
							type="checkbox"
							checked={custSub}
							onChange={(e) => setCustSub(e.target.checked)}
							className="h-5 w-5"
						/>
						Dapat Harga Langganan
					</label>
				</div>
			</Modal>
		</div>
	);
}
