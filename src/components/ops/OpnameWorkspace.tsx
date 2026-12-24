import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	AlertTriangle,
	Check,
	ClipboardCheck,
	Play,
	XCircle,
} from "lucide-react";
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
import {
	MIN_CANCEL_OPNAME_REASON_LEN,
	MIN_EMERGENCY_OPNAME_REASON_LEN,
	type UserRole,
} from "#/domain/permissions";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	cancelOpnameFn,
	getOpnameDetailFn,
	listOpnamesFn,
	postOpnameFn,
	saveOpnameLineFn,
	startOpnameFn,
} from "#/server/fn/closing.fn";

export function OpnameWorkspace({
	role,
	currentUserId,
	embedded = false,
}: {
	role: UserRole;
	currentUserId: string;
	embedded?: boolean;
}) {
	const queryClient = useQueryClient();
	const isJuragan = role === "JURAGAN";
	const [selectedOpnameId, setSelectedOpnameId] = useState<string | null>(null);
	const [draftInputs, setDraftInputs] = useState<
		Record<string, Record<string, string>>
	>({});
	const [feedback, setFeedback] = useState<{
		tone: "profit" | "danger";
		text: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);

	// Post confirmation modal (required emergency reason for PENJAGA, optional note for JURAGAN)
	const [postModalOpen, setPostModalOpen] = useState(false);
	const [postReason, setPostReason] = useState("");

	// Cancel confirmation modal
	const [cancelModalOpen, setCancelModalOpen] = useState(false);
	const [cancelReason, setCancelReason] = useState("");

	const {
		data: opnames,
		isLoading,
		error,
		refetch,
	} = useQuery({
		queryKey: ["ops", "opnames"],
		queryFn: () => listOpnamesFn(),
		staleTime: 0,
	});

	const activeOrSelectedId =
		selectedOpnameId ??
		opnames?.find((o) => o.status === "IN_PROGRESS" || o.status === "DRAFT")
			?.id ??
		opnames?.[0]?.id ??
		null;

	const { data: detail, isLoading: loadingDetail } = useQuery({
		queryKey: ["ops", "opname-detail", activeOrSelectedId],
		queryFn: () =>
			activeOrSelectedId
				? getOpnameDetailFn({ data: { opnameId: activeOrSelectedId } })
				: Promise.resolve(null),
		enabled: Boolean(activeOrSelectedId),
		staleTime: 0,
	});

	if (isLoading) return <LoadingPanel label="Memuat daftar Stock Opname..." />;
	if (error || !opnames) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat opname."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const hasActive = opnames.some(
		(o) => o.status === "IN_PROGRESS" || o.status === "DRAFT",
	);

	const invalidateAll = () => {
		void queryClient.invalidateQueries({ queryKey: ["ops"] });
		void queryClient.invalidateQueries({ queryKey: ["juragan"] });
		void queryClient.invalidateQueries({ queryKey: ["pos"] });
	};

	const handleStart = async (mode: "CYCLE_COUNT" | "FULL_OPNAME") => {
		setBusy(true);
		setFeedback(null);
		try {
			const res = await startOpnameFn({
				data: {
					opnameMode: mode,
					notes:
						mode === "CYCLE_COUNT"
							? "Cycle Count barang rawan selisih (Rokok, LPG, Galon, Bensin)"
							: "Full Stock Opname menyeluruh",
				},
			});
			setSelectedOpnameId(res.id);
			setFeedback({
				tone: "profit",
				text:
					mode === "CYCLE_COUNT"
						? "Sesi Cycle Count dimulai. Masukkan hasil hitung fisik multi-satuan di bawah."
						: "Sesi Full Stock Opname dimulai untuk seluruh SKU aktif.",
			});
			invalidateAll();
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal memulai opname.",
			});
		} finally {
			setBusy(false);
		}
	};

	const getLineUnitValue = (
		line: NonNullable<typeof detail>["lines"][number],
		unitId: string,
	): string => {
		const local = draftInputs[line.productId]?.[unitId];
		if (local !== undefined) return local;
		const existing = line.physicalTierInputsJson.find(
			(x) => x.unitId === unitId,
		);
		if (!existing) return "0";
		return String(Number(existing.qtyInputMilli) / 1000);
	};

	const handleSaveLine = async (
		line: NonNullable<typeof detail>["lines"][number],
	) => {
		if (!detail) return;
		setBusy(true);
		setFeedback(null);
		try {
			const tierInputs = line.units.map((u) => {
				const raw = getLineUnitValue(line, u.id);
				const milli = Math.max(0, Math.round(Number(raw || "0") * 1000));
				return { unitId: u.id, qtyInputMilli: String(milli) };
			});
			await saveOpnameLineFn({
				data: {
					opnameId: detail.id,
					productId: line.productId,
					tierInputs,
				},
			});
			setFeedback({
				tone: "profit",
				text: `Hasil hitung fisik "${line.productName}" tersimpan.`,
			});
			void queryClient.invalidateQueries({
				queryKey: ["ops", "opname-detail", detail.id],
			});
			void queryClient.invalidateQueries({ queryKey: ["ops", "opnames"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal menyimpan baris.",
			});
		} finally {
			setBusy(false);
		}
	};

	const handleConfirmPost = async () => {
		if (!detail) return;
		setBusy(true);
		setFeedback(null);
		try {
			const res = await postOpnameFn({
				data: {
					opnameId: detail.id,
					emergencyReason: postReason.trim() || undefined,
				},
			});
			setPostModalOpen(false);
			setPostReason("");
			setFeedback({
				tone: "profit",
				text: res.isEmergencyPost
					? `Opname darurat berhasil diposting dan dicatat ke Audit Log Juragan. Total selisih: ${formatIdrString(res.totalVarianceIdr)}.`
					: `Opname diposting secara imutabel. Total selisih stok: ${formatIdrString(res.totalVarianceIdr)}.`,
			});
			invalidateAll();
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal posting opname.",
			});
		} finally {
			setBusy(false);
		}
	};

	const handleConfirmCancel = async () => {
		if (!detail) return;
		setBusy(true);
		setFeedback(null);
		try {
			await cancelOpnameFn({
				data: {
					opnameId: detail.id,
					reason:
						cancelReason.trim() || (isJuragan ? "Dibatalkan oleh Juragan" : ""),
				},
			});
			setCancelModalOpen(false);
			setCancelReason("");
			setSelectedOpnameId(null);
			setFeedback({ tone: "profit", text: "Sesi opname dibatalkan." });
			invalidateAll();
		} catch (err) {
			setFeedback({
				tone: "danger",
				text: err instanceof Error ? err.message : "Gagal membatalkan opname.",
			});
		} finally {
			setBusy(false);
		}
	};

	const canCancelDetail =
		Boolean(detail) &&
		(detail?.status === "IN_PROGRESS" || detail?.status === "DRAFT") &&
		(isJuragan || detail?.startedByUserId === currentUserId);

	const trimmedPostReasonLen = postReason.trim().length;
	const trimmedCancelReasonLen = cancelReason.trim().length;

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					{embedded ? (
						<h2 className="text-lg font-bold text-[var(--ink-primary)]">
							Stock Opname &amp; Koreksi Darurat Beralasan
						</h2>
					) : (
						<h1 className="text-xl font-bold text-[var(--ink-primary)]">
							Rekonsiliasi Stok (Stock Opname / Cek Barang)
						</h1>
					)}
					<p className="text-sm text-[var(--ink-muted)]">
						{isJuragan
							? "Input hitung fisik multi-satuan (mis. 3 Slop + 4 Bungkus + 6 Batang) dan pantau opname yang diposting Penjaga."
							: "Hitung stok fisik multi-satuan. Jika mendesak saat Juragan tidak di lokasi, gunakan Posting Opname Darurat dengan alasan tertulis untuk Audit Log Juragan."}
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						variant="secondary"
						disabled={busy || hasActive}
						onClick={() => void handleStart("CYCLE_COUNT")}
					>
						<Play className="h-4 w-4" aria-hidden="true" />
						Mulai Cycle Count
					</Button>
					<Button
						variant="primary"
						disabled={busy || hasActive}
						onClick={() => void handleStart("FULL_OPNAME")}
					>
						<ClipboardCheck className="h-4 w-4" aria-hidden="true" />
						Mulai Full Opname
					</Button>
				</div>
			</div>

			{feedback ? (
				<output
					className={`mui-alert block font-semibold ${
						feedback.tone === "profit" ? "mui-alert-profit" : "mui-alert-danger"
					}`}
				>
					{feedback.text}
				</output>
			) : null}

			{opnames.length === 0 ? (
				<EmptyPanel
					title="Belum ada sesi Stock Opname"
					description="Mulai Cycle Count berkala untuk barang bernilai tinggi atau Full Stock Opname sebelum tutup buku / aplusan penjaga."
					action={
						<Button
							variant="primary"
							size="sm"
							onClick={() => void handleStart("CYCLE_COUNT")}
						>
							Mulai Cycle Count Pertama
						</Button>
					}
				/>
			) : (
				<div className="space-y-4">
					<div className="flex flex-wrap gap-2">
						{opnames.slice(0, 8).map((o) => {
							const selected = activeOrSelectedId === o.id;
							return (
								<button
									key={o.id}
									type="button"
									aria-pressed={selected}
									onClick={() => setSelectedOpnameId(o.id)}
									className={`mui-sheet-interactive min-h-11 rounded-[calc(var(--mui-radius-control)*var(--corner-scale))] px-3 py-2 text-left text-xs font-semibold ${
										selected
											? "bg-[var(--mui-surface-raised)] text-[var(--mui-primary-text)] shadow-[inset_0_1px_0_var(--mui-highlight),0_0_0_1.5px_var(--mui-primary),0_4px_12px_-4px_rgba(124,58,237,0.28)]"
											: "bg-[var(--mui-surface-tray)] text-[var(--mui-text-strong)] shadow-[inset_0_0_0_var(--mui-contour-width)_var(--mui-line-contour)] hover:bg-[var(--mui-surface-raised)]"
									}`}
								>
									<div className="flex items-center gap-1.5">
										<span>
											{o.opnameMode === "FULL_OPNAME"
												? "Full Opname"
												: "Cycle Count"}{" "}
											({o.status})
										</span>
										{o.isEmergencyPost ? (
											<span className="mui-badge mui-badge-warn min-h-5 px-1.5 py-0 text-[10px]">
												Darurat
											</span>
										) : null}
									</div>
									<div className="font-num text-[11px] text-[var(--mui-text-muted)]">
										{formatDateTimeWib(o.startedAt)} | Selisih{" "}
										{formatIdrString(o.totalVarianceIdr)}
									</div>
								</button>
							);
						})}
					</div>

					{loadingDetail ? (
						<LoadingPanel label="Memuat lembar hitung multi-satuan..." />
					) : detail ? (
						<Card className="space-y-4">
							<div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--mui-line-hair)] pb-4">
								<div className="min-w-0 flex-1 space-y-2.5">
									<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
										<div className="mui-well p-3">
											<p className="text-xs text-[var(--mui-text-muted)]">
												Nilai Teoritis Sistem
											</p>
											<p className="font-num mt-0.5 text-base font-bold text-[var(--mui-text-strong)]">
												{formatIdrString(detail.totalTheoreticalValueIdr)}
											</p>
										</div>
										<div className="mui-well p-3">
											<p className="text-xs text-[var(--mui-text-muted)]">
												Nilai Fisik Riil
											</p>
											<p className="font-num mt-0.5 text-base font-bold text-[var(--mui-success)]">
												{formatIdrString(detail.totalPhysicalValueIdr)}
											</p>
										</div>
										<div className="mui-well p-3">
											<p className="text-xs text-[var(--mui-text-muted)]">
												Total Selisih Opname
											</p>
											<p
												className={`font-num mt-0.5 text-base font-bold ${
													BigInt(detail.totalVarianceIdr) < 0n
														? "text-[var(--mui-danger)]"
														: "text-[var(--mui-success)]"
												}`}
											>
												{formatIdrString(detail.totalVarianceIdr)}
											</p>
										</div>
									</div>

									<p className="text-xs text-[var(--ink-muted)]">
										Dimulai oleh{" "}
										<strong className="text-[var(--ink-primary)]">
											{detail.startedByName}
										</strong>
										{detail.postedByName ? (
											<>
												{" "}
												| Diposting oleh{" "}
												<strong className="text-[var(--ink-primary)]">
													{detail.postedByName}
												</strong>
											</>
										) : null}
									</p>
									{detail.notes ? (
										<p className="text-xs text-[var(--ink-primary)]">
											Catatan: {detail.notes}
										</p>
									) : null}
								</div>

								{detail.status === "IN_PROGRESS" ||
								detail.status === "DRAFT" ? (
									<div className="flex flex-wrap gap-2">
										{canCancelDetail ? (
											<Button
												variant="danger"
												size="sm"
												disabled={busy}
												onClick={() => {
													setCancelReason("");
													setCancelModalOpen(true);
												}}
											>
												<XCircle className="h-4 w-4" aria-hidden="true" />
												Batalkan
											</Button>
										) : null}
										<Button
											variant={isJuragan ? "accent" : "primary"}
											disabled={busy}
											onClick={() => {
												setPostReason("");
												setPostModalOpen(true);
											}}
										>
											{isJuragan ? (
												<Check className="h-4 w-4" aria-hidden="true" />
											) : (
												<AlertTriangle className="h-4 w-4" aria-hidden="true" />
											)}
											{isJuragan
												? "Posting & Kunci Opname"
												: "Posting Opname Darurat"}
										</Button>
									</div>
								) : detail.status === "CANCELLED" ? (
									<StatusBadge tone="danger">Dibatalkan</StatusBadge>
								) : (
									<div className="flex flex-wrap items-center gap-2">
										{detail.isEmergencyPost ? (
											<StatusBadge tone="warn">
												Posting Darurat Penjaga
											</StatusBadge>
										) : null}
										<StatusBadge tone="profit">
											Diposting (
											{detail.postedAt
												? formatDateTimeWib(detail.postedAt)
												: ""}
											)
										</StatusBadge>
									</div>
								)}
							</div>

							<div className="space-y-2.5">
								{detail.lines.map((line) => {
									const isEditable =
										detail.status === "IN_PROGRESS" ||
										detail.status === "DRAFT";
									const varVal = BigInt(line.varianceValueIdr);
									return (
										<div key={line.id} className="mui-well p-3">
											<div className="flex flex-wrap items-start justify-between gap-2">
												<div>
													<p className="font-bold text-[var(--ink-primary)]">
														{line.productName}
													</p>
													<p className="font-num text-xs text-[var(--ink-muted)]">
														Teoritis: {line.theoreticalQtyDisplay} (
														{formatIdrString(line.theoreticalValueIdr)}) |
														Fisik:{" "}
														<strong className="text-[var(--ink-primary)]">
															{line.physicalQtyDisplay}
														</strong>{" "}
														({formatIdrString(line.physicalValueIdr)})
													</p>
												</div>
												<div className="flex flex-wrap items-center gap-2">
													<StatusBadge
														tone={
															varVal === 0n
																? "neutral"
																: varVal < 0n
																	? "danger"
																	: "profit"
														}
													>
														Selisih: {line.varianceQtyDisplay} (
														{formatIdrString(line.varianceValueIdr)})
													</StatusBadge>
													{line.isCounted ? (
														<StatusBadge tone="profit">Terhitung</StatusBadge>
													) : null}
												</div>
											</div>

											<div className="mt-2.5 flex flex-wrap items-end gap-2">
												{line.units.map((u) => (
													<div key={u.id} className="w-28 sm:w-32">
														<label
															htmlFor={`op-${line.productId}-${u.id}`}
															className="block text-xs font-semibold text-[var(--ink-muted)]"
														>
															{u.unitName}
														</label>
														<input
															id={`op-${line.productId}-${u.id}`}
															type="number"
															step="any"
															min={0}
															disabled={!isEditable}
															value={getLineUnitValue(line, u.id)}
															onChange={(e) =>
																setDraftInputs((prev) => ({
																	...prev,
																	[line.productId]: {
																		...(prev[line.productId] ?? {}),
																		[u.id]: e.target.value,
																	},
																}))
															}
															className={`${inputClass} font-num mt-1`}
														/>
													</div>
												))}

												{isEditable ? (
													<Button
														variant="secondary"
														size="sm"
														disabled={busy}
														onClick={() => void handleSaveLine(line)}
													>
														Hitung &amp; Simpan Baris
													</Button>
												) : null}
											</div>
										</div>
									);
								})}
							</div>
						</Card>
					) : null}
				</div>
			)}

			<Modal
				open={postModalOpen}
				onClose={() => setPostModalOpen(false)}
				title={
					isJuragan
						? "Konfirmasi Posting Stock Opname"
						: "Posting Opname Darurat oleh Penjaga"
				}
				subtitle={
					isJuragan
						? "Stok sistem akan disesuaikan ke hasil hitung fisik dan sesi opname dikunci imutabel."
						: "Stok sistem langsung diperbarui. Nama Anda, selisih nilai, waktu, dan alasan darurat akan tercatat permanen di Audit Log Juragan."
				}
				footer={
					<>
						<Button variant="secondary" onClick={() => setPostModalOpen(false)}>
							Batal
						</Button>
						<Button
							variant={isJuragan ? "accent" : "primary"}
							disabled={
								busy ||
								(!isJuragan &&
									trimmedPostReasonLen < MIN_EMERGENCY_OPNAME_REASON_LEN)
							}
							onClick={() => void handleConfirmPost()}
						>
							{busy
								? "Memproses..."
								: isJuragan
									? "Posting & Kunci Sekarang"
									: "Konfirmasi Posting Darurat"}
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					{detail ? (
						<div className="mui-well grid grid-cols-3 gap-2 p-3 text-xs">
							<div>
								<p className="text-[var(--ink-muted)]">Teoritis</p>
								<p className="font-num font-bold text-[var(--ink-primary)]">
									{formatIdrString(detail.totalTheoreticalValueIdr)}
								</p>
							</div>
							<div>
								<p className="text-[var(--ink-muted)]">Fisik</p>
								<p className="font-num font-bold text-[var(--accent-profit-text)]">
									{formatIdrString(detail.totalPhysicalValueIdr)}
								</p>
							</div>
							<div>
								<p className="text-[var(--ink-muted)]">Selisih</p>
								<p
									className={`font-num font-bold ${
										BigInt(detail.totalVarianceIdr) < 0n
											? "text-[var(--danger-text)]"
											: "text-[var(--accent-profit-text)]"
									}`}
								>
									{formatIdrString(detail.totalVarianceIdr)}
								</p>
							</div>
						</div>
					) : null}

					<div>
						<FieldLabel
							htmlFor="op-post-reason"
							hint={
								isJuragan
									? "Opsional"
									: `Wajib min. ${MIN_EMERGENCY_OPNAME_REASON_LEN} karakter (${trimmedPostReasonLen}/${MIN_EMERGENCY_OPNAME_REASON_LEN})`
							}
						>
							{isJuragan
								? "Catatan Posting (Opsional)"
								: "Alasan Posting Opname Darurat"}
						</FieldLabel>
						<textarea
							id="op-post-reason"
							rows={3}
							value={postReason}
							onChange={(e) => setPostReason(e.target.value)}
							placeholder={
								isJuragan
									? "Contoh: Opname bulanan bersama Cak Rohman"
									: "Contoh: Koreksi stok rokok mendesak setelah serah terima shift, sudah konfirmasi WA Juragan"
							}
							className={`${inputClass} min-h-24 resize-y`}
						/>
					</div>
				</div>
			</Modal>

			<Modal
				open={cancelModalOpen}
				onClose={() => setCancelModalOpen(false)}
				title="Batalkan Sesi Stock Opname"
				subtitle="Sesi opname yang dibatalkan tidak mengubah stok sistem, dan tercatat di riwayat audit."
				footer={
					<>
						<Button
							variant="secondary"
							onClick={() => setCancelModalOpen(false)}
						>
							Kembali
						</Button>
						<Button
							variant="danger"
							disabled={
								busy ||
								(!isJuragan &&
									trimmedCancelReasonLen < MIN_CANCEL_OPNAME_REASON_LEN)
							}
							onClick={() => void handleConfirmCancel()}
						>
							Ya, Batalkan Opname
						</Button>
					</>
				}
			>
				<div>
					<FieldLabel
						htmlFor="op-cancel-reason"
						hint={
							isJuragan
								? "Opsional"
								: `Wajib min. ${MIN_CANCEL_OPNAME_REASON_LEN} karakter`
						}
					>
						Alasan Pembatalan
					</FieldLabel>
					<input
						id="op-cancel-reason"
						value={cancelReason}
						onChange={(e) => setCancelReason(e.target.value)}
						placeholder="Contoh: Salah pilih mode opname, akan buat ulang"
						className={inputClass}
					/>
				</div>
			</Modal>
		</div>
	);
}
