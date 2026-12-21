import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
	AlertTriangle,
	BookCheck,
	CheckCircle2,
	Download,
	Lock,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
	Button,
	Card,
	ErrorPanel,
	FieldLabel,
	inputClass,
	LoadingPanel,
	StatusBadge,
} from "#/components/ui";
import type { DistributionMode, LossPolicy } from "#/domain/closing";
import type { WalletCode } from "#/domain/ledger";
import { formatBpsPercent } from "#/domain/money";
import { downloadClosingHandoverPdf } from "#/lib/closing-pdf";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	finalizeClosingFn,
	listClosedPeriodsFn,
	previewClosingFn,
} from "#/server/fn/closing.fn";

export const Route = createFileRoute("/_juragan/juragan/tutup-buku")({
	component: JuraganTutupBukuPage,
});

interface ClosingPreviewData {
	period: {
		id: string;
		periodCode: string;
		periodType: string;
		startAt: string;
		closingDate: string;
		openingCapitalIdr: string;
		capitalAdjustmentsIdr: string;
	};
	storeDefaults: {
		distributionMode: DistributionMode;
		ownerRatioBps: number;
		keeperRatioBps: number;
		lossPolicy: LossPolicy;
	};
	blockers: Array<{
		code: string;
		severity: "BLOCK" | "WARN";
		message: string;
	}>;
	hasHardBlocker: boolean;
	pnlSummary: {
		totalSalesIdr: string;
		totalHppIdr: string;
		totalOpexInclMealIdr: string;
		totalSpoilageIdr: string;
		rentAmortizationIdr: string;
		hppRevaluationIdr: string;
	};
	assetsSummary: {
		physicalInventoryIdr: string;
		pendingUnitemizedPurchaseIdr: string;
		bookLaciIdr: string;
		physicalWallets: {
			kasLaciIdr: string;
			rekeningJuraganIdr: string;
			celenganIdr: string;
			transitorisIdr: string;
		};
		goodReceivablesIdr: string;
		totalKeeperAdvancesIdr: string;
		supplierPayablesIdr: string;
	};
	dualView: {
		effectiveOpeningCapitalIdr: string;
		posNetProfitIdr: string;
		totalLiquidWalletsIdr: string;
		realNetAssetsEndingIdr: string;
		realNetProfitIdr: string;
		theoreticalNetProfitIdr: string;
		zeroDiffGapIdr: string;
		isZeroDiffValid: boolean;
		totalProfitDiffIdr: string;
		stockVarianceIdr: string;
		cashVarianceIdr: string;
		badDebtWriteoffIdr: string;
		unexplainedVarianceIdr: string;
		shrinkageRateBps: number;
		totalLossInclSpoilageBps: number;
	};
	distribution: {
		keeperSettlements: Array<{
			keeperUserId: string;
			keeperName: string;
			shareWeightBps: number;
			baseSalaryIdr: string;
			profitShareIdr: string;
			grossEntitlementIdr: string;
			totalBonIdr: string;
			netCashPayoutIdr: string;
			carryoverDebtIdr: string;
		}>;
		totalKeeperCashPayoutIdr: string;
		juraganProfitShareIdr: string;
		rentReimbursementToJuraganIdr: string;
		juraganEntitlementIdr: string;
		availableCashAfterKeepersIdr: string;
		hasLiquidityDeficit: boolean;
		juraganRealizedWithdrawalIdr: string;
		retainedEarningsAdditionIdr: string;
		nextOpeningCapitalIdr: string;
		remainingPhysicalNetAssetsIdr: string;
		rolloverBalanceDiffIdr: string;
		isRolloverBalanced: boolean;
	};
}

function JuraganTutupBukuPage() {
	const queryClient = useQueryClient();
	const [physicalLaciInput, setPhysicalLaciInput] = useState<string>("");
	const [distMode, setDistMode] = useState<DistributionMode>("PROFIT_SHARE");
	const [ownerPct, setOwnerPct] = useState<string>("50");
	const [lossPolicy, setLossPolicy] = useState<LossPolicy>("OWNER_ABSORBS");
	const [juraganWithdrawalInput, setJuraganWithdrawalInput] =
		useState<string>("");
	const [keeperWallet, setKeeperWallet] = useState<WalletCode>("KAS_LACI");
	const [juraganWallet, setJuraganWallet] =
		useState<WalletCode>("REKENING_JURAGAN");
	const [nextCycle, setNextCycle] = useState<
		"MONTHLY" | "QUARTERLY" | "SEMI_ANNUAL" | "CUSTOM_APLUSAN"
	>("MONTHLY");
	const [initialized, setInitialized] = useState(false);
	const [feedback, setFeedback] = useState<{
		tone: "profit" | "danger";
		text: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);

	const ownerRatioBps = Math.min(
		10_000,
		Math.max(0, Math.round(Number(ownerPct || "50") * 100)),
	);
	const keeperRatioBps = 10_000 - ownerRatioBps;

	const {
		data: preview,
		isLoading,
		error,
		refetch,
	} = useQuery({
		queryKey: [
			"juragan",
			"closing-preview",
			physicalLaciInput,
			distMode,
			ownerRatioBps,
			lossPolicy,
			juraganWithdrawalInput,
		],
		queryFn: async () =>
			(await previewClosingFn({
				data: {
					physicalLaciCashIdr: physicalLaciInput
						? physicalLaciInput.replace(/[^0-9]/g, "")
						: undefined,
					distributionMode: initialized ? distMode : undefined,
					ownerRatioBps: initialized ? ownerRatioBps : undefined,
					keeperRatioBps: initialized ? keeperRatioBps : undefined,
					lossPolicy: initialized ? lossPolicy : undefined,
					juraganRealizedWithdrawalIdr: juraganWithdrawalInput
						? juraganWithdrawalInput.replace(/[^0-9]/g, "")
						: undefined,
				},
			})) as unknown as ClosingPreviewData,
		staleTime: 0,
	});

	const { data: closedPeriods } = useQuery({
		queryKey: ["juragan", "closed-periods"],
		queryFn: () => listClosedPeriodsFn(),
		staleTime: 0,
	});

	useEffect(() => {
		if (preview && !initialized) {
			setPhysicalLaciInput(preview.assetsSummary.bookLaciIdr);
			setDistMode(preview.storeDefaults.distributionMode);
			setOwnerPct(String(preview.storeDefaults.ownerRatioBps / 100));
			setLossPolicy(preview.storeDefaults.lossPolicy);
			setJuraganWithdrawalInput(
				preview.distribution.juraganRealizedWithdrawalIdr,
			);
			setInitialized(true);
		}
	}, [preview, initialized]);

	if (isLoading && !preview) {
		return (
			<LoadingPanel label="Menghitung Rekonsiliasi Dual-View, Zero-Diff, dan Bagi Hasil..." />
		);
	}
	if (error || !preview) {
		return (
			<ErrorPanel
				message={
					error instanceof Error
						? error.message
						: "Gagal memuat pratinjau tutup buku."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const handleFinalize = async () => {
		setBusy(true);
		setFeedback(null);
		try {
			const res = await finalizeClosingFn({
				data: {
					nextPeriodType: nextCycle,
					physicalLaciCashIdr:
						physicalLaciInput.replace(/[^0-9]/g, "") ||
						preview.assetsSummary.bookLaciIdr,
					distributionMode: distMode,
					ownerRatioBps,
					keeperRatioBps,
					lossPolicy,
					keeperPayoutWalletCode: keeperWallet,
					juraganWithdrawalWalletCode: juraganWallet,
					juraganRealizedWithdrawalIdr:
						juraganWithdrawalInput.replace(/[^0-9]/g, "") || "0",
				},
			});
			setFeedback({
				tone: "profit",
				text: `Periode ${res.closedPeriodCode} resmi dikunci. Periode baru ${res.nextPeriodCode} otomatis terbuka dengan Modal Awal ${formatIdrString(res.nextOpeningCapitalIdr)}.`,
			});
			setInitialized(false);
			setPhysicalLaciInput("");
			setJuraganWithdrawalInput("");
			void queryClient.invalidateQueries({ queryKey: ["juragan"] });
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			setFeedback({
				tone: "danger",
				text:
					err instanceof Error ? err.message : "Gagal finalisasi tutup buku.",
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-5">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="text-xl font-bold text-[var(--ink-primary)]">
						Wizard Tutup Buku & Bagi Hasil ({preview.period.periodCode})
					</h1>
					<p className="text-sm text-[var(--ink-muted)]">
						Rekonsiliasi Dual-View (POS P&L vs Cek Aset Riil), diagnosa selisih
						3 komponen, add-back bon penjaga, dan rollover modal otomatis.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<StatusBadge
						tone={preview.dualView.isZeroDiffValid ? "profit" : "danger"}
					>
						{preview.dualView.isZeroDiffValid ? (
							<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
						) : (
							<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
						)}
						Zero-Diff: {formatIdrString(preview.dualView.zeroDiffGapIdr)}
					</StatusBadge>
					<StatusBadge
						tone={preview.distribution.isRolloverBalanced ? "profit" : "danger"}
					>
						Rollover Modal:{" "}
						{preview.distribution.isRolloverBalanced
							? "Seimbang Rp 0"
							: "Selisih"}
					</StatusBadge>
				</div>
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

			{/* Step 1: Blocker Guard & Physical Drawer Count */}
			<Card className="space-y-3">
				<h2 className="text-base font-bold text-[var(--ink-primary)]">
					1. Prasyarat Tutup Buku & Hitung Kas Fisik Laci Akhir
				</h2>
				{preview.blockers.length === 0 ? (
					<div className="rounded-lg border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm font-semibold text-[var(--accent-profit-text)]">
						Semua prasyarat terpenuhi (tidak ada shift terbuka, transitoris
						pending, kulakan belum dirinci, atau opname menggantung).
					</div>
				) : (
					<ul className="space-y-2">
						{preview.blockers.map((b) => (
							<li
								key={b.code}
								className={`rounded-lg border px-3.5 py-2.5 text-sm font-semibold ${
									b.severity === "BLOCK"
										? "border-[var(--brand-primary)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
										: "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn-text)]"
								}`}
							>
								[{b.severity === "BLOCK" ? "WAJIB SELESAIKAN" : "SARAN"}]{" "}
								{b.message}
							</li>
						))}
					</ul>
				)}

				<div className="max-w-md pt-1">
					<FieldLabel
						htmlFor="closing-laci"
						hint={`Saldo buku Kas Laci: ${formatIdrString(preview.assetsSummary.bookLaciIdr)}`}
					>
						Hitung Kas Fisik Laci Saat Tutup Buku (Rp)
					</FieldLabel>
					<input
						id="closing-laci"
						type="number"
						step={1}
						min={0}
						value={physicalLaciInput}
						onChange={(e) => setPhysicalLaciInput(e.target.value)}
						className={`${inputClass} font-num text-base font-bold`}
					/>
				</div>
			</Card>

			{/* Step 2: Dual-View Reconciliation */}
			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<Card className="space-y-2.5">
					<h2 className="text-base font-bold text-[var(--ink-primary)]">
						2A. Metode 1: Laba-Rugi Kasir (POS P&L)
					</h2>
					<dl className="divide-y divide-[var(--border-default)] text-sm">
						{[
							["Total Penjualan", preview.pnlSummary.totalSalesIdr],
							["(-) HPP Barang Terjual", `-${preview.pnlSummary.totalHppIdr}`],
							[
								"(-) Biaya Operasional (incl. Uang Makan)",
								`-${preview.pnlSummary.totalOpexInclMealIdr}`,
							],
							[
								"(-) Barang Rusak Tercatat (Spoilage)",
								`-${preview.pnlSummary.totalSpoilageIdr}`,
							],
							[
								"(-) Amortisasi Sewa Kontrak",
								`-${preview.pnlSummary.rentAmortizationIdr}`,
							],
							[
								"(+/-) Penyesuaian Revaluasi HPP",
								preview.pnlSummary.hppRevaluationIdr,
							],
						].map(([label, val]) => (
							<div key={label} className="flex justify-between py-1.5">
								<dt className="text-[var(--ink-muted)]">{label}</dt>
								<dd className="font-num font-semibold">
									{formatIdrString(val)}
								</dd>
							</div>
						))}
						<div className="flex justify-between pt-2.5 text-base font-bold">
							<dt>Laba Bersih POS</dt>
							<dd className="font-num text-[var(--ink-primary)]">
								{formatIdrString(preview.dualView.posNetProfitIdr)}
							</dd>
						</div>
					</dl>
				</Card>

				<Card className="space-y-2.5">
					<h2 className="text-base font-bold text-[var(--ink-primary)]">
						2B. Metode 2: Cek Aset Riil (Neraca Lapangan)
					</h2>
					<dl className="divide-y divide-[var(--border-default)] text-sm">
						{[
							[
								"Nilai Stok Fisik Akhir (HPP)",
								preview.assetsSummary.physicalInventoryIdr,
							],
							[
								"Kas Fisik Laci + Rek. Juragan + Celengan + Transitoris",
								preview.dualView.totalLiquidWalletsIdr,
							],
							[
								"Piutang Pelanggan Lancar",
								preview.assetsSummary.goodReceivablesIdr,
							],
							[
								"(+) Add-Back Bon/Prive Penjaga",
								preview.assetsSummary.totalKeeperAdvancesIdr,
							],
							[
								"(-) Utang Supplier Belum Lunas",
								`-${preview.assetsSummary.supplierPayablesIdr}`,
							],
							[
								"(-) Modal Awal Efektif Periode",
								`-${preview.dualView.effectiveOpeningCapitalIdr}`,
							],
							[
								"(-) Amortisasi Sewa Kontrak",
								`-${preview.pnlSummary.rentAmortizationIdr}`,
							],
						].map(([label, val]) => (
							<div key={label} className="flex justify-between py-1.5">
								<dt className="text-[var(--ink-muted)]">{label}</dt>
								<dd className="font-num font-semibold">
									{formatIdrString(val)}
								</dd>
							</div>
						))}
						<div className="flex justify-between pt-2.5 text-base font-bold">
							<dt>Laba Bersih Riil (Dasar Bagi Hasil)</dt>
							<dd className="font-num text-[var(--accent-profit-text)]">
								{formatIdrString(preview.dualView.realNetProfitIdr)}
							</dd>
						</div>
					</dl>
				</Card>
			</div>

			{/* Variance Diagnosis & Shrinkage */}
			<Card className="space-y-3">
				<h2 className="text-base font-bold text-[var(--ink-primary)]">
					Diagnosa Selisih Otomatis & Rasio Kebocoran (Shrinkage Rate)
				</h2>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
					<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
						<p className="text-xs text-[var(--ink-muted)]">
							Selisih Stok (Opname)
						</p>
						<p className="font-num mt-1 text-sm font-bold">
							{formatIdrString(preview.dualView.stockVarianceIdr)}
						</p>
					</div>
					<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
						<p className="text-xs text-[var(--ink-muted)]">
							Selisih Kas Fisik Laci
						</p>
						<p className="font-num mt-1 text-sm font-bold">
							{formatIdrString(preview.dualView.cashVarianceIdr)}
						</p>
					</div>
					<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
						<p className="text-xs text-[var(--ink-muted)]">
							Hapus Buku Kasbon Macet
						</p>
						<p className="font-num mt-1 text-sm font-bold">
							{formatIdrString(preview.dualView.badDebtWriteoffIdr)}
						</p>
					</div>
					<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
						<p className="text-xs text-[var(--ink-muted)]">
							Selisih Tak Terjelaskan
						</p>
						<p className="font-num mt-1 text-sm font-bold text-[var(--accent-profit-text)]">
							{formatIdrString(preview.dualView.unexplainedVarianceIdr)}
						</p>
					</div>
					<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
						<p className="text-xs text-[var(--ink-muted)]">
							Shrinkage Rate (% Omzet)
						</p>
						<p className="font-num mt-1 text-sm font-bold text-[var(--brand-primary-text)]">
							{formatBpsPercent(preview.dualView.shrinkageRateBps)}
						</p>
					</div>
				</div>
			</Card>

			{/* Step 3 & 4: Profit Sharing, Liquidity Deficit, & Capital Rollover */}
			<div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
				<Card className="space-y-4 lg:col-span-7">
					<h2 className="text-base font-bold text-[var(--ink-primary)]">
						3. Skema Pembagian Hasil & Potongan Bon Penjaga
					</h2>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
						<div>
							<FieldLabel htmlFor="tb-mode">Skema Akad</FieldLabel>
							<select
								id="tb-mode"
								value={distMode}
								onChange={(e) =>
									setDistMode(e.target.value as DistributionMode)
								}
								className={inputClass}
							>
								<option value="PROFIT_SHARE">
									Bagi Hasil (Paron / Kustom)
								</option>
								<option value="FIXED_SALARY">Gaji Tetap</option>
								<option value="HYBRID">Hybrid (Gaji Pokok + Bagi Hasil)</option>
							</select>
						</div>
						<div>
							<FieldLabel
								htmlFor="tb-ratio"
								hint={`Penjaga: ${100 - Number(ownerPct || 50)}%`}
							>
								Porsi Juragan (%)
							</FieldLabel>
							<input
								id="tb-ratio"
								type="number"
								min={0}
								max={100}
								step={1}
								disabled={distMode === "FIXED_SALARY"}
								value={ownerPct}
								onChange={(e) => setOwnerPct(e.target.value)}
								className={`${inputClass} font-num font-bold`}
							/>
						</div>
						<div>
							<FieldLabel htmlFor="tb-loss">Jika Periode Rugi</FieldLabel>
							<select
								id="tb-loss"
								value={lossPolicy}
								onChange={(e) => setLossPolicy(e.target.value as LossPolicy)}
								className={inputClass}
							>
								<option value="OWNER_ABSORBS">Ditanggung Modal/Juragan</option>
								<option value="SHARE_LOSS">Bagi Rugi Proporsional</option>
							</select>
						</div>
					</div>

					<div className="overflow-x-auto">
						<table className="w-full min-w-[540px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-2.5 py-2">Penjaga</th>
									<th className="px-2.5 py-2 text-right">Hak Kotor</th>
									<th className="px-2.5 py-2 text-right">Potong Bon</th>
									<th className="px-2.5 py-2 text-right">Dibayar Tunai</th>
									<th className="px-2.5 py-2 text-right">Sisa Bon Terbawa</th>
								</tr>
							</thead>
							<tbody>
								{preview.distribution.keeperSettlements.map((ks) => (
									<tr
										key={ks.keeperUserId}
										className="border-b border-[var(--border-default)]"
									>
										<td className="px-2.5 py-2 font-semibold">
											{ks.keeperName}
										</td>
										<td className="font-num px-2.5 py-2 text-right">
											{formatIdrString(ks.grossEntitlementIdr)}
										</td>
										<td className="font-num px-2.5 py-2 text-right text-[var(--warn-text)]">
											-{formatIdrString(ks.totalBonIdr)}
										</td>
										<td className="font-num px-2.5 py-2 text-right font-bold text-[var(--accent-profit-text)]">
											{formatIdrString(ks.netCashPayoutIdr)}
										</td>
										<td className="font-num px-2.5 py-2 text-right text-[var(--danger-text)]">
											{formatIdrString(ks.carryoverDebtIdr)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</Card>

				<Card className="space-y-4 lg:col-span-5">
					<h2 className="text-base font-bold text-[var(--ink-primary)]">
						4. Penarikan Juragan & Rollover Modal
					</h2>

					<div className="space-y-1.5 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">
						<div className="flex justify-between">
							<span className="text-[var(--ink-muted)]">
								Porsi Laba Juragan
							</span>
							<span className="font-num font-semibold">
								{formatIdrString(preview.distribution.juraganProfitShareIdr)}
							</span>
						</div>
						<div className="flex justify-between">
							<span className="text-[var(--ink-muted)]">
								(+) Penggantian Amortisasi Kontrak
							</span>
							<span className="font-num font-semibold">
								{formatIdrString(
									preview.distribution.rentReimbursementToJuraganIdr,
								)}
							</span>
						</div>
						<div className="flex justify-between border-t border-[var(--border-default)] pt-1.5 font-bold">
							<span>Total Hak Tarik Juragan</span>
							<span className="font-num">
								{formatIdrString(preview.distribution.juraganEntitlementIdr)}
							</span>
						</div>
						<div className="flex justify-between text-xs text-[var(--ink-muted)]">
							<span>Kas Likuid Tersedia (setelah bayar penjaga)</span>
							<span className="font-num font-bold text-[var(--ink-primary)]">
								{formatIdrString(
									preview.distribution.availableCashAfterKeepersIdr,
								)}
							</span>
						</div>
					</div>

					{preview.distribution.hasLiquidityDeficit ? (
						<div className="rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] p-3 text-xs font-semibold text-[var(--warn-text)]">
							Defisit likuiditas terdeteksi (sebagian laba tertahan di
							penambahan stok/kasbon). Hak penjaga diprioritaskan penuh, dan
							sisa hak Juragan yang belum ditarik otomatis menjadi Laba Ditahan
							/ Modal Kerja.
						</div>
					) : null}

					<div>
						<FieldLabel htmlFor="tb-withdraw">
							Realisasi Penarikan Tunai Juragan (Rp)
						</FieldLabel>
						<input
							id="tb-withdraw"
							type="number"
							step={1}
							min={0}
							value={juraganWithdrawalInput}
							onChange={(e) => setJuraganWithdrawalInput(e.target.value)}
							className={`${inputClass} font-num text-base font-bold`}
						/>
					</div>

					<div className="grid grid-cols-2 gap-2.5">
						<div>
							<FieldLabel htmlFor="tb-kw">Bayar Penjaga Dari</FieldLabel>
							<select
								id="tb-kw"
								value={keeperWallet}
								onChange={(e) => setKeeperWallet(e.target.value as WalletCode)}
								className={inputClass}
							>
								<option value="KAS_LACI">Kas Laci</option>
								<option value="REKENING_JURAGAN">Rekening Juragan</option>
								<option value="CELENGAN">Celengan Toko</option>
							</select>
						</div>
						<div>
							<FieldLabel htmlFor="tb-jw">Tarik Juragan Dari</FieldLabel>
							<select
								id="tb-jw"
								value={juraganWallet}
								onChange={(e) => setJuraganWallet(e.target.value as WalletCode)}
								className={inputClass}
							>
								<option value="REKENING_JURAGAN">Rekening Juragan</option>
								<option value="KAS_LACI">Kas Laci</option>
								<option value="CELENGAN">Celengan Toko</option>
							</select>
						</div>
					</div>

					<div>
						<FieldLabel htmlFor="tb-next">Siklus Periode Baru</FieldLabel>
						<select
							id="tb-next"
							value={nextCycle}
							onChange={(e) =>
								setNextCycle(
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
							<option value="CUSTOM_APLUSAN">Kustom Tanggal Aplusan</option>
						</select>
					</div>

					<div className="rounded-lg border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm">
						<div className="flex justify-between">
							<span>Laba Ditahan / Tambahan Modal</span>
							<span className="font-num font-bold">
								{formatIdrString(
									preview.distribution.retainedEarningsAdditionIdr,
								)}
							</span>
						</div>
						<div className="mt-1 flex justify-between font-bold text-[var(--accent-profit-text)]">
							<span>Modal Awal Periode Berikutnya</span>
							<span className="font-num">
								{formatIdrString(preview.distribution.nextOpeningCapitalIdr)}
							</span>
						</div>
					</div>

					<Button
						variant="primary"
						size="lg"
						className="w-full"
						disabled={
							busy ||
							preview.hasHardBlocker ||
							!preview.dualView.isZeroDiffValid ||
							!preview.distribution.isRolloverBalanced
						}
						onClick={() => void handleFinalize()}
					>
						<Lock className="h-4 w-4" aria-hidden="true" />
						{busy
							? "Mengunci Periode..."
							: "Finalisasi Tutup Buku & Rollover Modal"}
					</Button>
				</Card>
			</div>

			{/* Archived Finalized Periods */}
			<Card className="space-y-3">
				<div className="flex items-center gap-2">
					<BookCheck
						className="h-5 w-5 text-[var(--brand-primary-text)]"
						aria-hidden="true"
					/>
					<h2 className="text-base font-bold text-[var(--ink-primary)]">
						Arsip Periode Tutup Buku Imutabel ({closedPeriods?.length ?? 0})
					</h2>
				</div>
				{!closedPeriods || closedPeriods.length === 0 ? (
					<p className="text-sm text-[var(--ink-muted)]">
						Belum ada periode yang difinalisasi. Setelah tutup buku dikunci,
						berita acara bagi hasil siap diunduh dalam format PDF di sini.
					</p>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-[760px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Periode</th>
									<th className="px-3 py-2 text-right">Omzet</th>
									<th className="px-3 py-2 text-right">Laba Riil</th>
									<th className="px-3 py-2 text-right">Shrinkage</th>
									<th className="px-3 py-2 text-right">Tarik Juragan</th>
									<th className="px-3 py-2 text-right">Modal Awal Baru</th>
									<th className="px-3 py-2 text-right">Berita Acara</th>
								</tr>
							</thead>
							<tbody>
								{closedPeriods.map((cp) => (
									<tr
										key={cp.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="px-3 py-2">
											<p className="font-num font-bold">{cp.periodCode}</p>
											<p className="font-num text-xs text-[var(--ink-muted)]">
												{formatDateTimeWib(cp.startAt)}
											</p>
										</td>
										<td className="font-num px-3 py-2 text-right">
											{formatIdrString(cp.totalSalesIdr)}
										</td>
										<td className="font-num px-3 py-2 text-right font-bold text-[var(--accent-profit-text)]">
											{formatIdrString(cp.realNetProfitIdr)}
										</td>
										<td className="font-num px-3 py-2 text-right">
											{formatBpsPercent(cp.shrinkageRateBps)}
										</td>
										<td className="font-num px-3 py-2 text-right">
											{formatIdrString(cp.juraganRealizedWithdrawalIdr)}
										</td>
										<td className="font-num px-3 py-2 text-right font-bold">
											{formatIdrString(cp.nextOpeningCapitalIdr)}
										</td>
										<td className="px-3 py-2 text-right">
											<Button
												variant="secondary"
												size="sm"
												onClick={() => {
													const snap = cp.closingSnapshotJson as {
														dualView?: ClosingPreviewData["dualView"];
														distribution?: ClosingPreviewData["distribution"];
													} | null;
													void downloadClosingHandoverPdf({
														storeName: "Warmadai",
														periodCode: cp.periodCode,
														startAt: cp.startAt,
														endAt: cp.endAt ?? cp.startAt,
														openingCapitalIdr: cp.openingCapitalIdr,
														posNetProfitIdr: cp.posNetProfitIdr,
														realNetProfitIdr: cp.realNetProfitIdr,
														stockVarianceIdr:
															snap?.dualView?.stockVarianceIdr ?? "0",
														cashVarianceIdr:
															snap?.dualView?.cashVarianceIdr ?? "0",
														badDebtWriteoffIdr:
															snap?.dualView?.badDebtWriteoffIdr ?? "0",
														shrinkageRateBps: cp.shrinkageRateBps,
														juraganProfitShareIdr:
															snap?.distribution?.juraganProfitShareIdr ?? "0",
														rentReimbursementIdr:
															snap?.distribution
																?.rentReimbursementToJuraganIdr ?? "0",
														juraganEntitlementIdr: cp.juraganEntitlementIdr,
														juraganRealizedWithdrawalIdr:
															cp.juraganRealizedWithdrawalIdr,
														retainedEarningsAdditionIdr:
															cp.retainedEarningsAdditionIdr,
														nextOpeningCapitalIdr: cp.nextOpeningCapitalIdr,
														keeperSettlements:
															snap?.distribution?.keeperSettlements ?? [],
													});
												}}
											>
												<Download className="h-3.5 w-3.5" aria-hidden="true" />
												PDF
											</Button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</Card>
		</div>
	);
}
