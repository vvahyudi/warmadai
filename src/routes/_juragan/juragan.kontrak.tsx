import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Building2, Plus } from "lucide-react";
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
import { formatIdrString } from "#/lib/format";
import {
	listRentContractsFn,
	upsertRentContractFn,
} from "#/server/fn/finance.fn";

export const Route = createFileRoute("/_juragan/juragan/kontrak")({
	component: JuraganKontrakPage,
});

function JuraganKontrakPage() {
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);
	const [editId, setEditId] = useState<string | undefined>(undefined);
	const [landlordName, setLandlordName] = useState("");
	const [propertyNote, setPropertyNote] = useState("");
	const [totalRentIdr, setTotalRentIdr] = useState("24000000");
	const [startDate, setStartDate] = useState(
		new Date().toISOString().slice(0, 10),
	);
	const [endDate, setEndDate] = useState(() => {
		const d = new Date();
		d.setFullYear(d.getFullYear() + 1);
		return d.toISOString().slice(0, 10);
	});
	const [durationMonths, setDurationMonths] = useState("12");
	const [paidBy, setPaidBy] = useState<"JURAGAN" | "STORE_WALLET">("JURAGAN");
	const [costAllocation, setCostAllocation] = useState<
		"SHARED_PROFIT_DEDUCTION" | "OWNER_FULL"
	>("SHARED_PROFIT_DEDUCTION");
	const [reminderDays, setReminderDays] = useState("90");
	const [busy, setBusy] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["juragan", "rent-contracts"],
		queryFn: () => listRentContractsFn(),
		staleTime: 0,
	});

	if (isLoading)
		return <LoadingPanel label="Memuat data kontrak sewa kios..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat kontrak."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const openCreate = () => {
		setEditId(undefined);
		setLandlordName("");
		setPropertyNote("");
		setTotalRentIdr("24000000");
		setDurationMonths("12");
		setPaidBy("JURAGAN");
		setCostAllocation("SHARED_PROFIT_DEDUCTION");
		setReminderDays("90");
		setOpen(true);
	};

	const openEdit = (c: (typeof data)[number]) => {
		setEditId(c.id);
		setLandlordName(c.landlordName);
		setPropertyNote(c.propertyNote);
		setTotalRentIdr(c.totalRentIdr);
		setStartDate(c.startDate);
		setEndDate(c.endDate);
		setDurationMonths(String(c.durationMonths));
		setPaidBy(c.paidBy);
		setCostAllocation(c.costAllocation);
		setReminderDays(String(c.reminderDaysBefore));
		setOpen(true);
	};

	const handleSave = async () => {
		setBusy(true);
		try {
			await upsertRentContractFn({
				data: {
					id: editId,
					landlordName,
					propertyNote,
					totalRentIdr: totalRentIdr.replace(/[^0-9]/g, ""),
					startDate,
					endDate,
					durationMonths: Math.max(1, Number(durationMonths || "12")),
					paidBy,
					costAllocation,
					reminderDaysBefore: Math.max(7, Number(reminderDays || "90")),
				},
			});
			setOpen(false);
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
						Amortisasi Sewa Kontrak Tempat
					</h1>
					<p className="text-sm text-[var(--ink-muted)]">
						Beban sewa dihitung proporsional pada setiap siklus tutup buku
						beserta penggantian ke Juragan bila dibayar di muka.
					</p>
				</div>
				<Button variant="primary" onClick={openCreate}>
					<Plus className="h-4 w-4" aria-hidden="true" />
					Tambah Kontrak Sewa
				</Button>
			</div>

			{data.length === 0 ? (
				<EmptyPanel
					title="Belum ada kontrak sewa kios"
					description="Tambahkan data kontrak sewa dibayar di muka agar sistem menghitung amortisasi otomatis dan pengingat H-90."
					action={
						<Button variant="primary" onClick={openCreate}>
							Tambah Kontrak Pertama
						</Button>
					}
				/>
			) : (
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
					{data.map((c) => (
						<Card key={c.id} className="space-y-3">
							<div className="flex items-start justify-between gap-2">
								<div className="flex items-start gap-2.5">
									<Building2
										className="mt-0.5 h-5 w-5 text-[var(--brand-primary-text)]"
										aria-hidden="true"
									/>
									<div>
										<h2 className="font-bold text-[var(--ink-primary)]">
											{c.landlordName}
										</h2>
										<p className="text-xs text-[var(--ink-muted)]">
											{c.propertyNote || "Kios Warung Madura"}
										</p>
									</div>
								</div>
								<div className="flex flex-wrap gap-1.5">
									{c.alert.isExpired ? (
										<StatusBadge tone="danger">Habis Masa Sewa</StatusBadge>
									) : c.alert.isExpiringSoon ? (
										<StatusBadge tone="warn">
											<AlertTriangle
												className="h-3.5 w-3.5"
												aria-hidden="true"
											/>
											Sisa {c.alert.remainingDays} Hari (H-
											{c.reminderDaysBefore})
										</StatusBadge>
									) : (
										<StatusBadge tone="profit">
											Sisa {c.alert.remainingDays} Hari
										</StatusBadge>
									)}
								</div>
							</div>

							<div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
								<div className="mui-well p-3">
									<p className="text-xs text-[var(--mui-text-muted)]">
										Total Sewa
									</p>
									<p className="font-num mt-0.5 text-sm font-bold text-[var(--mui-text-strong)]">
										{formatIdrString(c.totalRentIdr)}
									</p>
								</div>
								<div className="mui-well p-3">
									<p className="text-xs text-[var(--mui-text-muted)]">
										Amortisasi / Bulan
									</p>
									<p className="font-num mt-0.5 text-sm font-bold text-[var(--mui-text-strong)]">
										{formatIdrString(c.monthlyAmortizationIdr)}
									</p>
								</div>
								<div className="mui-well p-3">
									<p className="text-xs text-[var(--mui-text-muted)]">
										Teramortisasi
									</p>
									<p className="font-num mt-0.5 text-sm font-bold text-[var(--mui-text-strong)]">
										{formatIdrString(c.accumulatedAmortizedIdr)}
									</p>
								</div>
							</div>

							<div className="space-y-1.5">
								<div className="flex justify-between text-xs text-[var(--mui-text-muted)]">
									<span className="font-num">
										{c.startDate} s/d {c.endDate} ({c.durationMonths} bln)
									</span>
									<span className="font-num font-bold text-[var(--mui-text-strong)]">
										{c.alert.progressPercent}% berjalan
									</span>
								</div>
								<div className="mui-progress">
									<div
										className="mui-progress-fill"
										style={{ width: `${c.alert.progressPercent}%` }}
									/>
								</div>
							</div>

							<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mui-line-hair)] pt-3 text-xs">
								<div className="text-[var(--ink-muted)]">
									Pembayar:{" "}
									<strong className="text-[var(--ink-primary)]">
										{c.paidBy}
									</strong>{" "}
									| Skema:{" "}
									<strong className="text-[var(--ink-primary)]">
										{c.costAllocation === "SHARED_PROFIT_DEDUCTION"
											? "Ditanggung Bersama (Potong Laba)"
											: "Ditanggung Juragan Penuh"}
									</strong>
								</div>
								<Button
									variant="secondary"
									size="sm"
									onClick={() => openEdit(c)}
								>
									Ubah
								</Button>
							</div>
						</Card>
					))}
				</div>
			)}

			<Modal
				open={open}
				onClose={() => setOpen(false)}
				title={editId ? "Ubah Kontrak Sewa" : "Tambah Kontrak Sewa Kios"}
				size="lg"
				footer={
					<>
						<Button variant="secondary" onClick={() => setOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || landlordName.trim().length < 2}
							onClick={() => void handleSave()}
						>
							Simpan Kontrak
						</Button>
					</>
				}
			>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div>
						<FieldLabel htmlFor="rc-name">Pemilik Kios / Landlord</FieldLabel>
						<input
							id="rc-name"
							value={landlordName}
							onChange={(e) => setLandlordName(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="rc-prop">Keterangan Lokasi</FieldLabel>
						<input
							id="rc-prop"
							value={propertyNote}
							onChange={(e) => setPropertyNote(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="rc-total">
							Total Sewa Dibayar di Muka (Rp)
						</FieldLabel>
						<input
							id="rc-total"
							type="number"
							step={1}
							value={totalRentIdr}
							onChange={(e) => setTotalRentIdr(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="rc-dur">Durasi Kontrak (Bulan)</FieldLabel>
						<input
							id="rc-dur"
							type="number"
							step={1}
							min={1}
							value={durationMonths}
							onChange={(e) => setDurationMonths(e.target.value)}
							className={`${inputClass} font-num`}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="rc-start">Tanggal Mulai</FieldLabel>
						<input
							id="rc-start"
							type="date"
							value={startDate}
							onChange={(e) => setStartDate(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="rc-end">Tanggal Berakhir</FieldLabel>
						<input
							id="rc-end"
							type="date"
							value={endDate}
							onChange={(e) => setEndDate(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="rc-paid">Pihak Pembayar di Muka</FieldLabel>
						<select
							id="rc-paid"
							value={paidBy}
							onChange={(e) =>
								setPaidBy(e.target.value as "JURAGAN" | "STORE_WALLET")
							}
							className={inputClass}
						>
							<option value="JURAGAN">
								Juragan (Penggantian saat Tutup Buku)
							</option>
							<option value="STORE_WALLET">Kas / Celengan Toko</option>
						</select>
					</div>
					<div>
						<FieldLabel htmlFor="rc-alloc">Skema Pembebanan Laba</FieldLabel>
						<select
							id="rc-alloc"
							value={costAllocation}
							onChange={(e) =>
								setCostAllocation(
									e.target.value as "SHARED_PROFIT_DEDUCTION" | "OWNER_FULL",
								)
							}
							className={inputClass}
						>
							<option value="SHARED_PROFIT_DEDUCTION">
								Ditanggung Bersama (Potong Laba)
							</option>
							<option value="OWNER_FULL">Ditanggung Juragan Penuh</option>
						</select>
					</div>
					<div>
						<FieldLabel htmlFor="rc-rem">
							Pengingat Jatuh Tempo (H-Hari)
						</FieldLabel>
						<input
							id="rc-rem"
							type="number"
							step={1}
							value={reminderDays}
							onChange={(e) => setReminderDays(e.target.value)}
							className={`${inputClass} font-num`}
						/>
					</div>
				</div>
			</Modal>
		</div>
	);
}
