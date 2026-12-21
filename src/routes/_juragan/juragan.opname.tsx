import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Check, ClipboardCheck, Play, XCircle } from "lucide-react";
import { useState } from "react";
import {
	Button,
	Card,
	EmptyPanel,
	ErrorPanel,
	inputClass,
	LoadingPanel,
	StatusBadge,
} from "#/components/ui";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	cancelOpnameFn,
	getOpnameDetailFn,
	listOpnamesFn,
	postOpnameFn,
	saveOpnameLineFn,
	startOpnameFn,
} from "#/server/fn/closing.fn";

export const Route = createFileRoute("/_juragan/juragan/opname")({
	component: JuraganOpnamePage,
});

function JuraganOpnamePage() {
	const queryClient = useQueryClient();
	const [selectedOpnameId, setSelectedOpnameId] = useState<string | null>(null);
	const [draftInputs, setDraftInputs] = useState<
		Record<string, Record<string, string>>
	>({});
	const [feedback, setFeedback] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const {
		data: opnames,
		isLoading,
		error,
		refetch,
	} = useQuery({
		queryKey: ["juragan", "opnames"],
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
		queryKey: ["juragan", "opname-detail", activeOrSelectedId],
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
			setFeedback(
				mode === "CYCLE_COUNT"
					? "Sesi Cycle Count dimulai. Masukkan hasil hitung fisik multi-satuan di bawah."
					: "Sesi Full Stock Opname dimulai untuk seluruh SKU aktif.",
			);
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
		} catch (err) {
			setFeedback(err instanceof Error ? err.message : "Gagal memulai opname.");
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
			setFeedback(`Hasil hitung fisik "${line.productName}" tersimpan.`);
			void queryClient.invalidateQueries({
				queryKey: ["juragan", "opname-detail", detail.id],
			});
			void queryClient.invalidateQueries({ queryKey: ["juragan", "opnames"] });
		} catch (err) {
			setFeedback(
				err instanceof Error ? err.message : "Gagal menyimpan baris.",
			);
		} finally {
			setBusy(false);
		}
	};

	const handlePost = async () => {
		if (!detail) return;
		setBusy(true);
		setFeedback(null);
		try {
			const res = await postOpnameFn({ data: { opnameId: detail.id } });
			setFeedback(
				`Opname diposting secara imutabel. Total selisih stok: ${formatIdrString(res.totalVarianceIdr)}.`,
			);
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback(err instanceof Error ? err.message : "Gagal posting opname.");
		} finally {
			setBusy(false);
		}
	};

	const handleCancel = async () => {
		if (!detail) return;
		setBusy(true);
		try {
			await cancelOpnameFn({
				data: { opnameId: detail.id, reason: "Dibatalkan oleh Juragan" },
			});
			setSelectedOpnameId(null);
			setFeedback("Sesi opname dibatalkan.");
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-xl font-bold text-[var(--ink-primary)]">
						Rekonsiliasi Stok (Stock Opname / Cek Barang)
					</h1>
					<p className="text-sm text-[var(--ink-muted)]">
						Input hitung fisik dengan kombinasi multi-satuan (mis. 3 Slop + 4
						Bungkus + 6 Batang) yang otomatis terkonversi ke nilai HPP.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						variant="secondary"
						disabled={busy || hasActive}
						onClick={() => void handleStart("CYCLE_COUNT")}
					>
						<Play className="h-4 w-4" aria-hidden="true" />
						Mulai Cycle Count (Rokok/LPG/Bensin)
					</Button>
					<Button
						variant="primary"
						disabled={busy || hasActive}
						onClick={() => void handleStart("FULL_OPNAME")}
					>
						<ClipboardCheck className="h-4 w-4" aria-hidden="true" />
						Mulai Full Stock Opname
					</Button>
				</div>
			</div>

			{feedback ? (
				<output className="block rounded-[10px] border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm font-semibold text-[var(--accent-profit-text)]">
					{feedback}
				</output>
			) : null}

			{opnames.length === 0 ? (
				<EmptyPanel
					title="Belum ada sesi Stock Opname"
					description="Mulai Cycle Count berkala untuk barang bernilai tinggi atau Full Stock Opname sebelum tutup buku / aplusan penjaga."
				/>
			) : (
				<div className="space-y-4">
					<div className="flex flex-wrap gap-2">
						{opnames.slice(0, 8).map((o) => (
							<button
								key={o.id}
								type="button"
								onClick={() => setSelectedOpnameId(o.id)}
								className={`min-h-11 rounded-lg border px-3 py-1.5 text-left text-xs font-semibold ${
									activeOrSelectedId === o.id
										? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary-text)]"
										: "border-[var(--border-default)] bg-[var(--bg-surface)]"
								}`}
							>
								<div>
									{o.opnameMode === "FULL_OPNAME"
										? "Full Opname"
										: "Cycle Count"}{" "}
									({o.status})
								</div>
								<div className="font-num text-[11px] text-[var(--ink-muted)]">
									{formatDateTimeWib(o.startedAt)} | Selisih{" "}
									{formatIdrString(o.totalVarianceIdr)}
								</div>
							</button>
						))}
					</div>

					{loadingDetail ? (
						<LoadingPanel label="Memuat lembar hitung multi-satuan..." />
					) : detail ? (
						<Card className="space-y-4">
							<div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
								<div className="grid grid-cols-3 gap-4">
									<div>
										<p className="text-xs text-[var(--ink-muted)]">
											Nilai Teoritis Sistem
										</p>
										<p className="font-num text-base font-bold">
											{formatIdrString(detail.totalTheoreticalValueIdr)}
										</p>
									</div>
									<div>
										<p className="text-xs text-[var(--ink-muted)]">
											Nilai Fisik Riil
										</p>
										<p className="font-num text-base font-bold text-[var(--accent-profit-text)]">
											{formatIdrString(detail.totalPhysicalValueIdr)}
										</p>
									</div>
									<div>
										<p className="text-xs text-[var(--ink-muted)]">
											Total Selisih Opname
										</p>
										<p
											className={`font-num text-base font-bold ${
												BigInt(detail.totalVarianceIdr) < 0n
													? "text-[var(--danger-text)]"
													: "text-[var(--accent-profit-text)]"
											}`}
										>
											{formatIdrString(detail.totalVarianceIdr)}
										</p>
									</div>
								</div>

								{detail.status === "IN_PROGRESS" ||
								detail.status === "DRAFT" ? (
									<div className="flex gap-2">
										<Button
											variant="danger"
											size="sm"
											disabled={busy}
											onClick={() => void handleCancel()}
										>
											<XCircle className="h-4 w-4" aria-hidden="true" />
											Batalkan
										</Button>
										<Button
											variant="accent"
											disabled={busy}
											onClick={() => void handlePost()}
										>
											<Check className="h-4 w-4" aria-hidden="true" />
											Posting & Kunci Opname
										</Button>
									</div>
								) : (
									<StatusBadge tone="profit">
										Diposting (
										{detail.postedAt ? formatDateTimeWib(detail.postedAt) : ""})
									</StatusBadge>
								)}
							</div>

							<div className="space-y-2.5">
								{detail.lines.map((line) => {
									const isEditable =
										detail.status === "IN_PROGRESS" ||
										detail.status === "DRAFT";
									const varVal = BigInt(line.varianceValueIdr);
									return (
										<div
											key={line.id}
											className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3"
										>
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
												<div className="flex items-center gap-2">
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
													<div key={u.id} className="w-32">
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
														Hitung & Simpan Baris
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
		</div>
	);
}
