import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound, Plus, Save, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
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
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	getSettingsUsersFn,
	listAuditLogsFn,
	updateStoreSettingsFn,
	upsertUserAccountFn,
} from "#/server/fn/finance.fn";

export const Route = createFileRoute("/_juragan/juragan/pengaturan")({
	component: JuraganPengaturanPage,
});

function JuraganPengaturanPage() {
	const queryClient = useQueryClient();
	const [storeName, setStoreName] = useState("");
	const [address, setAddress] = useState("");
	const [phone, setPhone] = useState("");
	const [hppMethod, setHppMethod] = useState<
		"MOVING_AVERAGE" | "LAST_PURCHASE_PRICE"
	>("MOVING_AVERAGE");
	const [defaultCycle, setDefaultCycle] = useState<
		"MONTHLY" | "QUARTERLY" | "SEMI_ANNUAL" | "CUSTOM_APLUSAN"
	>("MONTHLY");
	const [distMode, setDistMode] = useState<
		"PROFIT_SHARE" | "FIXED_SALARY" | "HYBRID"
	>("PROFIT_SHARE");
	const [ownerPct, setOwnerPct] = useState("50");
	const [mealIdr, setMealIdr] = useState("30000");
	const [lossPolicy, setLossPolicy] = useState<"OWNER_ABSORBS" | "SHARE_LOSS">(
		"OWNER_ABSORBS",
	);
	const [loaded, setLoaded] = useState(false);

	// User modal
	const [userOpen, setUserOpen] = useState(false);
	const [editUserId, setEditUserId] = useState<string | undefined>(undefined);
	const [uUsername, setUUsername] = useState("");
	const [uDisplay, setUDisplay] = useState("");
	const [uRole, setURole] = useState<"JURAGAN" | "PENJAGA">("PENJAGA");
	const [uPin, setUPin] = useState("");
	const [uWeightPct, setUWeightPct] = useState("50");
	const [uSalary, setUSalary] = useState("1500000");
	const [uActive, setUActive] = useState(true);

	const [feedback, setFeedback] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["juragan", "settings-users"],
		queryFn: () => getSettingsUsersFn(),
		staleTime: 0,
	});

	const { data: auditLogs } = useQuery({
		queryKey: ["juragan", "audit-logs"],
		queryFn: () => listAuditLogsFn({ data: { limit: 40 } }),
		staleTime: 0,
	});

	useEffect(() => {
		if (data?.store && !loaded) {
			setStoreName(data.store.name);
			setAddress(data.store.address);
			setPhone(data.store.phone);
			setHppMethod(data.store.hppMethod);
			setDefaultCycle(data.store.defaultClosingCycle);
			setDistMode(data.store.distributionMode);
			setOwnerPct(String(data.store.ownerRatioBps / 100));
			setMealIdr(data.store.dailyMealAllowanceIdr);
			setLossPolicy(data.store.lossPolicy);
			setLoaded(true);
		}
	}, [data, loaded]);

	if (isLoading)
		return <LoadingPanel label="Memuat pengaturan warung dan akun PIN..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat pengaturan."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const handleSaveStore = async () => {
		setBusy(true);
		setFeedback(null);
		try {
			const ownerBps = Math.min(
				10_000,
				Math.max(0, Math.round(Number(ownerPct || "50") * 100)),
			);
			await updateStoreSettingsFn({
				data: {
					name: storeName,
					address,
					phone,
					hppMethod,
					defaultClosingCycle: defaultCycle,
					distributionMode: distMode,
					ownerRatioBps: ownerBps,
					keeperRatioBps: 10_000 - ownerBps,
					dailyMealAllowanceIdr: mealIdr.replace(/[^0-9]/g, "") || "0",
					lossPolicy,
				},
			});
			setFeedback("Pengaturan warung dan metode HPP berhasil diperbarui.");
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback(
				err instanceof Error ? err.message : "Gagal menyimpan pengaturan.",
			);
		} finally {
			setBusy(false);
		}
	};

	const openCreateUser = () => {
		setEditUserId(undefined);
		setUUsername("");
		setUDisplay("");
		setURole("PENJAGA");
		setUPin("");
		setUWeightPct("50");
		setUSalary("1500000");
		setUActive(true);
		setUserOpen(true);
	};

	const openEditUser = (u: (typeof data.users)[number]) => {
		setEditUserId(u.id);
		setUUsername(u.username);
		setUDisplay(u.displayName);
		setURole(u.role);
		setUPin("");
		setUWeightPct(String(u.profitShareWeightBps / 100));
		setUSalary(u.fixedSalaryIdr);
		setUActive(u.isActive);
		setUserOpen(true);
	};

	const handleSaveUser = async () => {
		setBusy(true);
		setFeedback(null);
		try {
			await upsertUserAccountFn({
				data: {
					id: editUserId,
					username: uUsername,
					displayName: uDisplay,
					role: uRole,
					pin: uPin.trim() || undefined,
					profitShareWeightBps: Math.round(Number(uWeightPct || "50") * 100),
					fixedSalaryIdr: uSalary.replace(/[^0-9]/g, "") || "0",
					isActive: uActive,
				},
			});
			setUserOpen(false);
			setFeedback(
				uPin
					? `Akun ${uDisplay} disimpan dan PIN 6 digit baru aktif (sesi lama otomatis dicabut).`
					: `Akun ${uDisplay} berhasil diperbarui.`,
			);
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
		} catch (err) {
			setFeedback(err instanceof Error ? err.message : "Gagal menyimpan akun.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-5">
			<div>
				<h1 className="text-xl font-bold text-[var(--ink-primary)]">
					Pengaturan Warung, Metode HPP, & Akun PIN
				</h1>
				<p className="text-sm text-[var(--ink-muted)]">
					Konfigurasi akad bagi hasil, uang makan harian, penilaian HPP, serta
					akses PIN Juragan dan Penjaga.
				</p>
			</div>

			{feedback ? (
				<output className="block rounded-[10px] border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm font-semibold text-[var(--accent-profit-text)]">
					{feedback}
				</output>
			) : null}

			<Card className="space-y-4">
				<h2 className="text-base font-bold text-[var(--ink-primary)]">
					Identitas & Standar Akuntansi Warung
				</h2>
				<div className="grid grid-cols-1 gap-3 md:grid-cols-3">
					<div>
						<FieldLabel htmlFor="st-name">Nama Warung</FieldLabel>
						<input
							id="st-name"
							value={storeName}
							onChange={(e) => setStoreName(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="st-addr">Alamat</FieldLabel>
						<input
							id="st-addr"
							value={address}
							onChange={(e) => setAddress(e.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="st-phone">No. Telepon</FieldLabel>
						<input
							id="st-phone"
							value={phone}
							onChange={(e) => setPhone(e.target.value)}
							className={inputClass}
						/>
					</div>

					<div>
						<FieldLabel htmlFor="st-hpp">Metode Penilaian HPP</FieldLabel>
						<select
							id="st-hpp"
							value={hppMethod}
							onChange={(e) =>
								setHppMethod(
									e.target.value as "MOVING_AVERAGE" | "LAST_PURCHASE_PRICE",
								)
							}
							className={inputClass}
						>
							<option value="MOVING_AVERAGE">
								Rata-Rata Tertimbang (Moving Average)
							</option>
							<option value="LAST_PURCHASE_PRICE">
								Harga Kulakan Terakhir (Last Purchase Price)
							</option>
						</select>
					</div>

					<div>
						<FieldLabel htmlFor="st-cycle">
							Siklus Tutup Buku Default
						</FieldLabel>
						<select
							id="st-cycle"
							value={defaultCycle}
							onChange={(e) =>
								setDefaultCycle(
									e.target.value as
										| "MONTHLY"
										| "QUARTERLY"
										| "SEMI_ANNUAL"
										| "CUSTOM_APLUSAN",
								)
							}
							className={inputClass}
						>
							<option value="MONTHLY">Bulanan</option>
							<option value="QUARTERLY">3 Bulanan</option>
							<option value="SEMI_ANNUAL">6 Bulanan</option>
							<option value="CUSTOM_APLUSAN">Kustom Aplusan</option>
						</select>
					</div>

					<div>
						<FieldLabel htmlFor="st-meal">
							Jatah Uang Makan Harian (Rp)
						</FieldLabel>
						<input
							id="st-meal"
							type="number"
							step={1}
							value={mealIdr}
							onChange={(e) => setMealIdr(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>

					<div>
						<FieldLabel htmlFor="st-dist">
							Skema Pembagian Hasil Default
						</FieldLabel>
						<select
							id="st-dist"
							value={distMode}
							onChange={(e) =>
								setDistMode(
									e.target.value as "PROFIT_SHARE" | "FIXED_SALARY" | "HYBRID",
								)
							}
							className={inputClass}
						>
							<option value="PROFIT_SHARE">Bagi Hasil (Paron / Kustom)</option>
							<option value="FIXED_SALARY">Gaji Tetap</option>
							<option value="HYBRID">Hybrid (Gaji + Bagi Hasil)</option>
						</select>
					</div>

					<div>
						<FieldLabel
							htmlFor="st-ratio"
							hint={`Penjaga: ${100 - Number(ownerPct || 50)}%`}
						>
							Porsi Juragan Default (%)
						</FieldLabel>
						<input
							id="st-ratio"
							type="number"
							min={0}
							max={100}
							value={ownerPct}
							onChange={(e) => setOwnerPct(e.target.value)}
							className={`${inputClass} font-num font-bold`}
						/>
					</div>

					<div>
						<FieldLabel htmlFor="st-loss">Kebijakan Rugi</FieldLabel>
						<select
							id="st-loss"
							value={lossPolicy}
							onChange={(e) =>
								setLossPolicy(e.target.value as "OWNER_ABSORBS" | "SHARE_LOSS")
							}
							className={inputClass}
						>
							<option value="OWNER_ABSORBS">Ditanggung Modal/Juragan</option>
							<option value="SHARE_LOSS">Bagi Rugi Proporsional</option>
						</select>
					</div>
				</div>

				<div className="flex justify-end">
					<Button
						variant="primary"
						disabled={busy}
						onClick={() => void handleSaveStore()}
					>
						<Save className="h-4 w-4" aria-hidden="true" />
						Simpan Pengaturan Warung
					</Button>
				</div>
			</Card>

			<Card className="space-y-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Akun Juragan & Penjaga (PIN 6 Digit)
						</h2>
						<p className="text-xs text-[var(--ink-muted)]">
							Atur bobot pembagian laba per penjaga (rata atau proporsional) dan
							reset PIN saat pergantian penjaga.
						</p>
					</div>
					<Button variant="primary" onClick={openCreateUser}>
						<Plus className="h-4 w-4" aria-hidden="true" />
						Tambah Akun Penjaga
					</Button>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full min-w-[660px] border-collapse text-sm">
						<thead>
							<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
								<th className="px-3 py-2">Nama & Username</th>
								<th className="px-3 py-2">Peran</th>
								<th className="px-3 py-2 text-right">Bobot Bagi Hasil</th>
								<th className="px-3 py-2 text-right">Gaji Pokok / Tetap</th>
								<th className="px-3 py-2">Status</th>
								<th className="px-3 py-2 text-right">Aksi</th>
							</tr>
						</thead>
						<tbody>
							{data.users.map((u) => (
								<tr
									key={u.id}
									className="border-b border-[var(--border-default)]"
								>
									<td className="px-3 py-2.5">
										<p className="font-bold">{u.displayName}</p>
										<p className="font-num text-xs text-[var(--ink-muted)]">
											@{u.username}
										</p>
									</td>
									<td className="px-3 py-2.5">
										<StatusBadge
											tone={u.role === "JURAGAN" ? "danger" : "neutral"}
										>
											{u.role}
										</StatusBadge>
									</td>
									<td className="font-num px-3 py-2.5 text-right">
										{u.role === "PENJAGA"
											? `${u.profitShareWeightBps / 100}%`
											: "-"}
									</td>
									<td className="font-num px-3 py-2.5 text-right">
										{u.role === "PENJAGA"
											? formatIdrString(u.fixedSalaryIdr)
											: "-"}
									</td>
									<td className="px-3 py-2.5">
										<StatusBadge tone={u.isActive ? "profit" : "warn"}>
											{u.isActive ? "Aktif" : "Nonaktif"}
										</StatusBadge>
									</td>
									<td className="px-3 py-2.5 text-right">
										<Button
											variant="secondary"
											size="sm"
											onClick={() => openEditUser(u)}
										>
											<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
											Ubah / Reset PIN
										</Button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</Card>

			<Card className="space-y-3">
				<div className="flex items-center gap-2">
					<ShieldCheck
						className="h-5 w-5 text-[var(--brand-primary-text)]"
						aria-hidden="true"
					/>
					<div>
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Jejak Audit Operasional Terbaru
						</h2>
						<p className="text-xs text-[var(--ink-muted)]">
							Mencatat setiap perubahan produk, harga, Quick-Pad, rincian
							kulakan, pelunasan sales, dan Posting Opname Darurat oleh Penjaga.
						</p>
					</div>
				</div>

				{!auditLogs || auditLogs.length === 0 ? (
					<EmptyPanel
						title="Belum ada catatan audit"
						description="Aktivitas operasional sensitif dari Penjaga maupun Juragan akan tampil otomatis di sini."
					/>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-[700px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Waktu</th>
									<th className="px-3 py-2">Pelaku</th>
									<th className="px-3 py-2">Objek &amp; Aksi</th>
									<th className="px-3 py-2">Keterangan / Alasan</th>
								</tr>
							</thead>
							<tbody>
								{auditLogs.map((log) => (
									<tr
										key={log.id}
										className="border-b border-[var(--border-default)] align-top"
									>
										<td className="font-num px-3 py-2 text-xs text-[var(--ink-muted)]">
											{formatDateTimeWib(log.createdAt)}
										</td>
										<td className="px-3 py-2">
											<p className="text-xs font-bold text-[var(--ink-primary)]">
												{log.actorName}
											</p>
											<span className="text-[11px] text-[var(--ink-muted)]">
												{log.actorRole === "JURAGAN" ? "Juragan" : "Penjaga"}
											</span>
										</td>
										<td className="px-3 py-2">
											<StatusBadge
												tone={
													log.entityType === "STOCK_OPNAME_EMERGENCY"
														? "warn"
														: log.action === "VOID"
															? "danger"
															: "neutral"
												}
											>
												{log.entityType === "STOCK_OPNAME_EMERGENCY"
													? "OPNAME DARURAT"
													: `${log.entityType} (${log.action})`}
											</StatusBadge>
										</td>
										<td className="px-3 py-2 text-xs text-[var(--ink-primary)]">
											{log.reason || "-"}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</Card>

			<Modal
				open={userOpen}
				onClose={() => setUserOpen(false)}
				title={editUserId ? "Ubah Akun & Reset PIN" : "Tambah Akun Baru"}
				footer={
					<>
						<Button variant="secondary" onClick={() => setUserOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={
								busy ||
								uUsername.trim().length < 2 ||
								uDisplay.trim().length < 2
							}
							onClick={() => void handleSaveUser()}
						>
							Simpan Akun
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="u-disp">Nama Lengkap</FieldLabel>
							<input
								id="u-disp"
								value={uDisplay}
								onChange={(e) => setUDisplay(e.target.value)}
								className={inputClass}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="u-uname">Username Login</FieldLabel>
							<input
								id="u-uname"
								value={uUsername}
								onChange={(e) => setUUsername(e.target.value)}
								className={`${inputClass} font-num`}
							/>
						</div>
					</div>
					<div className="grid grid-cols-2 gap-3">
						<div>
							<FieldLabel htmlFor="u-role">Peran</FieldLabel>
							<select
								id="u-role"
								value={uRole}
								onChange={(e) =>
									setURole(e.target.value as "JURAGAN" | "PENJAGA")
								}
								className={inputClass}
							>
								<option value="PENJAGA">Penjaga Toko</option>
								<option value="JURAGAN">Juragan / Pemilik</option>
							</select>
						</div>
						<div>
							<FieldLabel
								htmlFor="u-pin"
								hint={
									editUserId ? "Kosongkan bila tidak ganti" : "Wajib 6 angka"
								}
							>
								PIN 6 Digit
							</FieldLabel>
							<input
								id="u-pin"
								type="password"
								inputMode="numeric"
								maxLength={6}
								value={uPin}
								onChange={(e) => setUPin(e.target.value.replace(/[^0-9]/g, ""))}
								placeholder="6 digit angka"
								className={`${inputClass} font-num`}
							/>
						</div>
					</div>
					{uRole === "PENJAGA" ? (
						<div className="grid grid-cols-2 gap-3">
							<div>
								<FieldLabel htmlFor="u-w">Bobot Bagi Hasil (%)</FieldLabel>
								<input
									id="u-w"
									type="number"
									min={0}
									max={100}
									value={uWeightPct}
									onChange={(e) => setUWeightPct(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
							<div>
								<FieldLabel htmlFor="u-sal">Gaji Pokok / Tetap (Rp)</FieldLabel>
								<input
									id="u-sal"
									type="number"
									step={1}
									value={uSalary}
									onChange={(e) => setUSalary(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
						</div>
					) : null}
					<label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
						<input
							type="checkbox"
							checked={uActive}
							onChange={(e) => setUActive(e.target.checked)}
							className="h-5 w-5"
						/>
						Akun Aktif
					</label>
				</div>
			</Modal>
		</div>
	);
}
