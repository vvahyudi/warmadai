import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Ban, CheckCircle2, PlayCircle, StopCircle } from "lucide-react";
import { useEffect, useState } from "react";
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
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	closeShiftFn,
	getActiveShiftFn,
	openShiftFn,
	voidSaleFn,
} from "#/server/fn/pos.fn";

export const Route = createFileRoute("/_kasir/kasir/shift")({
	component: KasirShiftPage,
});

function KasirShiftPage() {
	const queryClient = useQueryClient();
	const [shiftLabel, setShiftLabel] = useState<
		"PAGI_SORE" | "MALAM_SUBUH" | "KUSTOM"
	>("PAGI_SORE");
	const [openingCash, setOpeningCash] = useState("");
	const [openNotes, setOpenNotes] = useState("");

	const [closingCash, setClosingCash] = useState("");
	const [handoverNotes, setHandoverNotes] = useState("");

	const [voidTarget, setVoidTarget] = useState<{
		id: string;
		receiptNo: string;
		totalIdr: string;
	} | null>(null);
	const [voidReason, setVoidReason] = useState("");
	const [feedback, setFeedback] = useState<{
		tone: "profit" | "danger";
		text: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["pos", "active-shift"],
		queryFn: () => getActiveShiftFn(),
	});

	useEffect(() => {
		if (data && !data.activeShift && !openingCash) {
			setOpeningCash(data.currentLaciBalanceIdr);
		}
		if (data?.activeShift && !closingCash) {
			setClosingCash(data.activeShift.expectedDrawerCashIdr);
		}
	}, [data, openingCash, closingCash]);

	if (isLoading) return <LoadingPanel label="Memuat sesi shift 24 jam..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={error instanceof Error ? error.message : "Gagal memuat shift."}
				onRetry={() => void refetch()}
			/>
		);
	}

	const activeShift = data.activeShift;
	const expectedCashBig = BigInt(
		activeShift?.expectedDrawerCashIdr ?? data.currentLaciBalanceIdr,
	);
	const closingCashBig = BigInt(closingCash.replace(/[^0-9]/g, "") || "0");
	const previewVariance = closingCashBig - expectedCashBig;

	const handleOpenShift = async () => {
		setBusy(true);
		setFeedback(null);
		try {
			await openShiftFn({
				data: {
					shiftLabel,
					openingCashIdr: openingCash.replace(/[^0-9]/g, "") || "0",
					notes: openNotes,
				},
			});
			setFeedback({
				tone: "profit",
				text: "Shift 24 jam berhasil dibuka. Layar kasir siap melayani transaksi.",
			});
			setOpenNotes("");
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal membuka shift.",
			});
		} finally {
			setBusy(false);
		}
	};

	const handleCloseShift = async () => {
		if (!activeShift) return;
		setBusy(true);
		setFeedback(null);
		try {
			const res = await closeShiftFn({
				data: {
					shiftId: activeShift.id,
					actualClosingCashIdr: closingCash.replace(/[^0-9]/g, "") || "0",
					handoverNotes,
				},
			});
			setFeedback({
				tone: "profit",
				text: `Shift selesai diserahterimakan. Selisih kas laci: ${formatIdrString(res.cashVarianceIdr)}.`,
			});
			setHandoverNotes("");
			setClosingCash("");
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal menutup shift.",
			});
		} finally {
			setBusy(false);
		}
	};

	const handleVoidSale = async () => {
		if (!voidTarget || voidReason.trim().length < 3) return;
		setBusy(true);
		setFeedback(null);
		try {
			await voidSaleFn({
				data: { saleId: voidTarget.id, reason: voidReason.trim() },
			});
			setFeedback({
				tone: "profit",
				text: `Nota ${voidTarget.receiptNo} berhasil di-void dan stok/kas telah dibalik otomatis.`,
			});
			setVoidTarget(null);
			setVoidReason("");
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal void transaksi.",
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-4">
			<div>
				<h1 className="text-xl font-bold text-[var(--ink-primary)]">
					Sesi Shift Penjaga 24 Jam
				</h1>
				<p className="text-sm text-[var(--ink-muted)]">
					Operasional warung mengikuti pergantian shift (pagi-sore dan
					malam-subuh) tanpa batas tutup harian.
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

			{!activeShift ? (
				<Card className="max-w-xl space-y-4">
					<div className="flex items-center gap-2">
						<PlayCircle
							className="h-5 w-5 text-[var(--accent-profit-text)]"
							aria-hidden="true"
						/>
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Buka Shift Baru
						</h2>
					</div>
					<div>
						<FieldLabel htmlFor="shift-label">Jadwal Shift</FieldLabel>
						<select
							id="shift-label"
							value={shiftLabel}
							onChange={(e) =>
								setShiftLabel(
									e.target.value as "PAGI_SORE" | "MALAM_SUBUH" | "KUSTOM",
								)
							}
							className={inputClass}
						>
							<option value="PAGI_SORE">Shift Pagi - Sore</option>
							<option value="MALAM_SUBUH">Shift Malam - Subuh</option>
							<option value="KUSTOM">Shift Kustom / Aplusan</option>
						</select>
					</div>
					<div>
						<FieldLabel
							htmlFor="opening-cash"
							hint={`Saldo sistem: ${formatIdrString(data.currentLaciBalanceIdr)}`}
						>
							Hitung Kas Fisik Awal Laci (Rp)
						</FieldLabel>
						<input
							id="opening-cash"
							type="number"
							step={1}
							min={0}
							value={openingCash}
							onChange={(e) => setOpeningCash(e.target.value)}
							className={`${inputClass} font-num text-base font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="open-notes">Catatan Pembukaan</FieldLabel>
						<input
							id="open-notes"
							value={openNotes}
							onChange={(e) => setOpenNotes(e.target.value)}
							placeholder="Contoh: Uang receh kembalian cukup"
							className={inputClass}
						/>
					</div>
					<Button
						variant="accent"
						size="lg"
						disabled={busy}
						onClick={() => void handleOpenShift()}
					>
						Buka Shift Sekarang
					</Button>
				</Card>
			) : (
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
					<Card className="space-y-4 lg:col-span-7">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div>
								<h2 className="text-base font-bold text-[var(--ink-primary)]">
									Shift Aktif: {activeShift.shiftLabel.replace("_", " ")}
								</h2>
								<p className="text-xs text-[var(--ink-muted)]">
									Penjaga: {activeShift.keeperName} | Buka:{" "}
									{formatDateTimeWib(activeShift.openedAt)}
								</p>
							</div>
							<StatusBadge tone="profit">
								<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
								Aktif ({activeShift.postedSaleCount} nota)
							</StatusBadge>
						</div>

						<div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
							<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
								<p className="text-xs text-[var(--ink-muted)]">Kas Awal</p>
								<p className="font-num mt-0.5 text-sm font-bold">
									{formatIdrString(activeShift.openingCashIdr)}
								</p>
							</div>
							<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
								<p className="text-xs text-[var(--ink-muted)]">Jual Tunai</p>
								<p className="font-num mt-0.5 text-sm font-bold text-[var(--accent-profit-text)]">
									{formatIdrString(activeShift.cashSalesIdr)}
								</p>
							</div>
							<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
								<p className="text-xs text-[var(--ink-muted)]">Jual QRIS</p>
								<p className="font-num mt-0.5 text-sm font-bold">
									{formatIdrString(activeShift.qrisSalesIdr)}
								</p>
							</div>
							<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
								<p className="text-xs text-[var(--ink-muted)]">Jual Kasbon</p>
								<p className="font-num mt-0.5 text-sm font-bold text-[var(--warn-text)]">
									{formatIdrString(activeShift.kasbonSalesIdr)}
								</p>
							</div>
						</div>

						<div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3.5">
							<p className="text-xs font-semibold text-[var(--ink-muted)]">
								Estimasi Kas Laci Seharusnya (Termasuk Kulakan, Opex, & Setoran)
							</p>
							<p className="font-num mt-1 text-2xl font-bold text-[var(--ink-primary)]">
								{formatIdrString(activeShift.expectedDrawerCashIdr)}
							</p>
						</div>

						<div className="space-y-2">
							<h3 className="text-sm font-bold text-[var(--ink-primary)]">
								Transaksi Shift Ini
							</h3>
							{activeShift.sales.length === 0 ? (
								<p className="text-sm text-[var(--ink-muted)]">
									Belum ada penjualan di shift ini.
								</p>
							) : (
								<div className="overflow-x-auto">
									<table className="w-full min-w-[520px] border-collapse text-sm">
										<thead>
											<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
												<th className="px-2.5 py-2">Nota</th>
												<th className="px-2.5 py-2">Bayar</th>
												<th className="px-2.5 py-2 text-right">Total</th>
												<th className="px-2.5 py-2">Status</th>
												<th className="px-2.5 py-2 text-right">Aksi</th>
											</tr>
										</thead>
										<tbody>
											{activeShift.sales.map((s) => (
												<tr
													key={s.id}
													className="border-b border-[var(--border-default)]"
												>
													<td className="font-num px-2.5 py-2 text-xs font-semibold">
														{s.receiptNo}
													</td>
													<td className="px-2.5 py-2 text-xs">
														{s.paymentMethod}
													</td>
													<td className="font-num px-2.5 py-2 text-right font-semibold">
														{formatIdrString(s.totalIdr)}
													</td>
													<td className="px-2.5 py-2">
														<StatusBadge
															tone={s.status === "POSTED" ? "profit" : "danger"}
														>
															{s.status === "POSTED" ? "Sah" : "Void"}
														</StatusBadge>
													</td>
													<td className="px-2.5 py-2 text-right">
														{s.status === "POSTED" ? (
															<button
																type="button"
																onClick={() =>
																	setVoidTarget({
																		id: s.id,
																		receiptNo: s.receiptNo,
																		totalIdr: s.totalIdr,
																	})
																}
																className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[var(--brand-primary)] px-2.5 text-xs font-semibold text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
															>
																<Ban
																	className="h-3.5 w-3.5"
																	aria-hidden="true"
																/>
																Void
															</button>
														) : (
															<span className="text-xs text-[var(--ink-muted)]">
																{s.voidReason}
															</span>
														)}
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							)}
						</div>
					</Card>

					<Card className="space-y-4 lg:col-span-5">
						<div className="flex items-center gap-2">
							<StopCircle
								className="h-5 w-5 text-[var(--brand-primary-text)]"
								aria-hidden="true"
							/>
							<h2 className="text-base font-bold text-[var(--ink-primary)]">
								Tutup & Serah Terima Shift
							</h2>
						</div>

						<div>
							<FieldLabel htmlFor="close-cash">
								Hitung Uang Fisik di Laci Sekarang (Rp)
							</FieldLabel>
							<input
								id="close-cash"
								type="number"
								step={1}
								min={0}
								value={closingCash}
								onChange={(e) => setClosingCash(e.target.value)}
								className={`${inputClass} font-num text-base font-bold`}
							/>
						</div>

						<div
							className={`rounded-lg border p-3 ${
								previewVariance === 0n
									? "border-[var(--accent-profit)] bg-[var(--accent-tint)]"
									: "border-[var(--warn-border)] bg-[var(--warn-bg)]"
							}`}
						>
							<p className="text-xs font-semibold text-[var(--ink-muted)]">
								Selisih Kas Fisik vs Sistem
							</p>
							<p className="font-num text-lg font-bold text-[var(--ink-primary)]">
								{previewVariance === 0n
									? "Rp 0 (Cocok / Pas)"
									: formatIdrString(previewVariance)}
							</p>
							{previewVariance !== 0n ? (
								<p className="mt-1 text-xs text-[var(--ink-primary)]">
									Selisih dicatat sebagai Selisih Kas Shift (bukan biaya
									operasional) untuk audit Tutup Buku.
								</p>
							) : null}
						</div>

						<div>
							<FieldLabel htmlFor="handover-notes">
								Catatan Serah Terima ke Penjaga Berikutnya
							</FieldLabel>
							<textarea
								id="handover-notes"
								rows={3}
								value={handoverNotes}
								onChange={(e) => setHandoverNotes(e.target.value)}
								placeholder="Contoh: Gas LPG sisa 4 tabung, perlu kulakan besok pagi"
								className={inputClass}
							/>
						</div>

						<Button
							variant="primary"
							size="lg"
							className="w-full"
							disabled={busy}
							onClick={() => void handleCloseShift()}
						>
							Kunci & Tutup Shift Sekarang
						</Button>
					</Card>
				</div>
			)}

			<Card className="space-y-3">
				<h2 className="text-base font-bold text-[var(--ink-primary)]">
					Riwayat Shift Terakhir
				</h2>
				<div className="overflow-x-auto">
					<table className="w-full min-w-[640px] border-collapse text-sm">
						<thead>
							<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
								<th className="px-3 py-2">Shift</th>
								<th className="px-3 py-2">Penjaga</th>
								<th className="px-3 py-2">Buka / Tutup</th>
								<th className="px-3 py-2 text-right">Kas Awal</th>
								<th className="px-3 py-2 text-right">Kas Fisik Akhir</th>
								<th className="px-3 py-2 text-right">Selisih</th>
							</tr>
						</thead>
						<tbody>
							{data.recentShifts.map((s) => (
								<tr
									key={s.id}
									className="border-b border-[var(--border-default)]"
								>
									<td className="px-3 py-2 font-semibold">
										{s.shiftLabel.replace("_", " ")}
									</td>
									<td className="px-3 py-2">{s.keeperName}</td>
									<td className="font-num px-3 py-2 text-xs">
										{formatDateTimeWib(s.openedAt)}
										{s.closedAt
											? ` s/d ${formatDateTimeWib(s.closedAt)}`
											: " (Aktif)"}
									</td>
									<td className="font-num px-3 py-2 text-right">
										{formatIdrString(s.openingCashIdr)}
									</td>
									<td className="font-num px-3 py-2 text-right">
										{s.actualClosingCashIdr
											? formatIdrString(s.actualClosingCashIdr)
											: "-"}
									</td>
									<td className="font-num px-3 py-2 text-right font-semibold">
										{s.cashVarianceIdr
											? formatIdrString(s.cashVarianceIdr)
											: "-"}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</Card>

			<Modal
				open={Boolean(voidTarget)}
				onClose={() => setVoidTarget(null)}
				title={`Void Transaksi ${voidTarget?.receiptNo ?? ""}`}
				subtitle="Transaksi tidak dihapus permanen; sistem mencatat pembalikan stok, dompet/kasbon, dan jejak audit."
				footer={
					<>
						<Button variant="secondary" onClick={() => setVoidTarget(null)}>
							Batal
						</Button>
						<Button
							variant="danger"
							disabled={busy || voidReason.trim().length < 3}
							onClick={() => void handleVoidSale()}
						>
							Konfirmasi Void
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<p className="text-sm text-[var(--ink-primary)]">
						Nominal dibatalkan:{" "}
						<strong className="font-num">
							{formatIdrString(voidTarget?.totalIdr ?? "0")}
						</strong>
					</p>
					<div>
						<FieldLabel htmlFor="void-reason">
							Alasan Pembatalan (Wajib, minimal 3 huruf)
						</FieldLabel>
						<input
							id="void-reason"
							value={voidReason}
							onChange={(e) => setVoidReason(e.target.value)}
							placeholder="Contoh: Salah tekan satuan bungkus jadi slop"
							className={inputClass}
						/>
					</div>
				</div>
			</Modal>
		</div>
	);
}
