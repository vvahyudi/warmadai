import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	AlertTriangle,
	BookCheck,
	CheckCircle2,
	ClipboardCheck,
	Clock,
	Landmark,
	Receipt,
} from "lucide-react";
import { Card, ErrorPanel, LoadingPanel, StatusBadge } from "#/components/ui";
import { formatBpsPercent } from "#/domain/money";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import { getExecutiveDashboardFn } from "#/server/fn/closing.fn";

export const Route = createFileRoute("/_juragan/juragan/")({
	component: JuraganDashboardPage,
});

interface ExecutiveDashboardPayload {
	storeName: string;
	periodCode: string;
	periodStartAt: string;
	openingCapitalIdr: string;
	wallets: {
		kasLaciIdr: string;
		rekeningJuraganIdr: string;
		celenganIdr: string;
		transitorisIdr: string;
	};
	totalLiquidWalletsIdr: string;
	physicalInventoryIdr: string;
	pendingUnitemizedPurchaseIdr: string;
	goodReceivablesIdr: string;
	totalKeeperAdvancesIdr: string;
	supplierPayablesIdr: string;
	totalSalesIdr: string;
	posNetProfitIdr: string;
	realNetProfitIdr: string;
	isZeroDiffValid: boolean;
	shrinkageRateBps: number;
	blockers: Array<{
		code: string;
		severity: "BLOCK" | "WARN";
		message: string;
	}>;
	contractAlerts: Array<{
		id: string;
		landlordName: string;
		endDate: string;
		remainingDays: number;
		isExpired: boolean;
	}>;
	emergencyOpnames?: Array<{
		id: string;
		postedAt: string | null;
		totalVarianceIdr: string;
		actorName: string;
		notes: string;
	}>;
	openShift: {
		id: string;
		shiftLabel: string;
		openedAt: string;
		keeperName: string;
	} | null;
	lowStockProducts: Array<{
		id: string;
		name: string;
		stockDisplay: string;
		minDisplay: string;
	}>;
}

function JuraganDashboardPage() {
	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["juragan", "dashboard"],
		queryFn: async () =>
			(await getExecutiveDashboardFn()) as unknown as ExecutiveDashboardPayload,
		staleTime: 0,
		refetchOnMount: "always",
	});

	if (isLoading)
		return (
			<LoadingPanel label="Menghitung posisi dompet, stok, dan laba periode berjalan..." />
		);
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat dashboard."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const hasPendingTransitoris = BigInt(data.wallets.transitorisIdr) > 0n;
	const hasPendingPurchase = BigInt(data.pendingUnitemizedPurchaseIdr) > 0n;
	const emergencyOpnames = data.emergencyOpnames ?? [];

	return (
		<div className="space-y-5">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
						{data.storeName}
					</h1>
					<p className="mt-0.5 text-sm text-[var(--ink-muted)]">
						Periode aktif{" "}
						<strong className="font-num text-[var(--ink-primary)]">
							{data.periodCode}
						</strong>{" "}
						sejak {formatDateTimeWib(data.periodStartAt)}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<StatusBadge tone={data.isZeroDiffValid ? "profit" : "danger"}>
						{data.isZeroDiffValid ? (
							<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
						) : (
							<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
						)}
						{data.isZeroDiffValid
							? "Zero-Diff Teoritis Valid (Rp 0)"
							: "Perlu Audit Selisih"}
					</StatusBadge>
					<Link
						to="/juragan/tutup-buku"
						className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-bold text-white hover:bg-[var(--brand-primary-hover)]"
					>
						<BookCheck className="h-4 w-4" aria-hidden="true" />
						Wizard Tutup Buku
					</Link>
				</div>
			</div>

			{hasPendingTransitoris ||
			hasPendingPurchase ||
			emergencyOpnames.length > 0 ||
			data.contractAlerts.length > 0 ? (
				<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
					{emergencyOpnames.map((eo) => (
						<div
							key={eo.id}
							className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] p-3.5"
						>
							<div className="min-w-0">
								<p className="text-sm font-bold text-[var(--warn-text)]">
									Opname Darurat Diposting Penjaga ({eo.actorName})
								</p>
								<p className="font-num text-xs font-bold text-[var(--ink-primary)]">
									Selisih: {formatIdrString(eo.totalVarianceIdr)}
									{eo.postedAt ? ` | ${formatDateTimeWib(eo.postedAt)}` : ""}
								</p>
								<p className="mt-0.5 line-clamp-2 text-xs text-[var(--ink-primary)]">
									{eo.notes}
								</p>
							</div>
							<Link
								to="/juragan/opname"
								className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-bold text-white"
							>
								Audit Opname
							</Link>
						</div>
					))}
					{hasPendingTransitoris ? (
						<div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] p-3.5">
							<div>
								<p className="text-sm font-bold text-[var(--warn-text)]">
									Setoran Transitoris Menunggu Konfirmasi
								</p>
								<p className="font-num text-base font-bold text-[var(--ink-primary)]">
									{formatIdrString(data.wallets.transitorisIdr)}
								</p>
							</div>
							<Link
								to="/juragan/dompet"
								className="inline-flex min-h-11 items-center rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-bold text-white"
							>
								Konfirmasi
							</Link>
						</div>
					) : null}

					{hasPendingPurchase ? (
						<div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] p-3.5">
							<div>
								<p className="text-sm font-bold text-[var(--warn-text)]">
									Nota Kulakan Cepat Belum Dirinci SKU
								</p>
								<p className="font-num text-base font-bold text-[var(--ink-primary)]">
									{formatIdrString(data.pendingUnitemizedPurchaseIdr)}
								</p>
							</div>
							<Link
								to="/juragan/kulakan"
								className="inline-flex min-h-11 items-center rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-bold text-white"
							>
								Rinci SKU
							</Link>
						</div>
					) : null}

					{data.contractAlerts.map((ca) => (
						<div
							key={ca.id}
							className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--brand-primary)] bg-[var(--danger-bg)] p-3.5"
						>
							<div>
								<p className="text-sm font-bold text-[var(--danger-text)]">
									{ca.isExpired
										? "Kontrak Sewa Kios Telah Berakhir"
										: `Pengingat Kontrak Sewa: Sisa ${ca.remainingDays} Hari`}
								</p>
								<p className="text-xs text-[var(--ink-primary)]">
									{ca.landlordName} (Jatuh tempo {ca.endDate})
								</p>
							</div>
							<Link
								to="/juragan/kontrak"
								className="inline-flex min-h-11 items-center rounded-lg border border-[var(--brand-primary)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--danger-text)]"
							>
								Lihat Kontrak
							</Link>
						</div>
					))}
				</div>
			) : null}

			<section aria-labelledby="heading-dompet" className="space-y-2.5">
				<div className="flex items-center justify-between">
					<h2
						id="heading-dompet"
						className="text-base font-bold text-[var(--ink-primary)]"
					>
						Posisi 4 Dompet Kas Warung
					</h2>
					<Link
						to="/juragan/dompet"
						className="text-sm font-semibold text-[var(--brand-primary-text)] hover:underline"
					>
						Buka Buku Besar
					</Link>
				</div>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{[
						{
							label: "Kas Laci (Modal Harian)",
							val: data.wallets.kasLaciIdr,
							highlight: false,
						},
						{
							label: "Dana Toko di Rek. Juragan",
							val: data.wallets.rekeningJuraganIdr,
							highlight: true,
						},
						{
							label: "Celengan / Brankas Toko",
							val: data.wallets.celenganIdr,
							highlight: false,
						},
						{
							label: "Transitoris / Setoran",
							val: data.wallets.transitorisIdr,
							highlight: false,
						},
					].map((w) => (
						<Card key={w.label}>
							<p className="text-xs font-semibold text-[var(--ink-muted)]">
								{w.label}
							</p>
							<p
								className={`font-num mt-1.5 text-xl font-bold ${
									w.highlight
										? "text-[var(--accent-profit-text)]"
										: "text-[var(--ink-primary)]"
								}`}
							>
								{formatIdrString(w.val)}
							</p>
						</Card>
					))}
				</div>
			</section>

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
				<Card className="space-y-3 lg:col-span-7">
					<h2 className="text-base font-bold text-[var(--ink-primary)]">
						Ringkasan Neraca & Laba Periode {data.periodCode}
					</h2>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
						<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
							<p className="text-xs text-[var(--ink-muted)]">Modal Awal</p>
							<p className="font-num mt-1 text-base font-bold">
								{formatIdrString(data.openingCapitalIdr)}
							</p>
						</div>
						<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
							<p className="text-xs text-[var(--ink-muted)]">
								Nilai Aset Stok (HPP)
							</p>
							<p className="font-num mt-1 text-base font-bold">
								{formatIdrString(data.physicalInventoryIdr)}
							</p>
						</div>
						<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
							<p className="text-xs text-[var(--ink-muted)]">Omzet Penjualan</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--accent-profit-text)]">
								{formatIdrString(data.totalSalesIdr)}
							</p>
						</div>
						<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
							<p className="text-xs text-[var(--ink-muted)]">
								Kasbon Pelanggan
							</p>
							<p className="font-num mt-1 text-base font-bold">
								{formatIdrString(data.goodReceivablesIdr)}
							</p>
						</div>
						<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
							<p className="text-xs text-[var(--ink-muted)]">
								Bon/Prive Penjaga
							</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--warn-text)]">
								{formatIdrString(data.totalKeeperAdvancesIdr)}
							</p>
						</div>
						<div className="rounded-lg bg-[var(--bg-subtle)] p-3">
							<p className="text-xs text-[var(--ink-muted)]">Utang Supplier</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--danger-text)]">
								{formatIdrString(data.supplierPayablesIdr)}
							</p>
						</div>
					</div>

					<div className="grid grid-cols-1 gap-3 border-t border-[var(--border-default)] pt-3 sm:grid-cols-3">
						<div>
							<p className="text-xs text-[var(--ink-muted)]">Laba Bersih POS</p>
							<p className="font-num text-lg font-bold text-[var(--ink-primary)]">
								{formatIdrString(data.posNetProfitIdr)}
							</p>
						</div>
						<div>
							<p className="text-xs text-[var(--ink-muted)]">
								Laba Bersih Riil (Cek Aset)
							</p>
							<p className="font-num text-lg font-bold text-[var(--accent-profit-text)]">
								{formatIdrString(data.realNetProfitIdr)}
							</p>
						</div>
						<div>
							<p className="text-xs text-[var(--ink-muted)]">Rasio Kebocoran</p>
							<p className="font-num text-lg font-bold text-[var(--ink-primary)]">
								{formatBpsPercent(data.shrinkageRateBps)}
							</p>
						</div>
					</div>
				</Card>

				<div className="space-y-4 lg:col-span-5">
					<Card className="space-y-2.5">
						<div className="flex items-center justify-between">
							<h2 className="flex items-center gap-2 text-base font-bold text-[var(--ink-primary)]">
								<Clock className="h-4 w-4" aria-hidden="true" />
								Operasional Shift 24 Jam
							</h2>
							<StatusBadge tone={data.openShift ? "profit" : "warn"}>
								{data.openShift ? "Shift Aktif" : "Belum Buka"}
							</StatusBadge>
						</div>
						{data.openShift ? (
							<p className="text-sm text-[var(--ink-muted)]">
								Sedang dijaga oleh{" "}
								<strong className="text-[var(--ink-primary)]">
									{data.openShift.keeperName}
								</strong>{" "}
								({data.openShift.shiftLabel.replace("_", " ")}) sejak{" "}
								{formatDateTimeWib(data.openShift.openedAt)}.
							</p>
						) : (
							<p className="text-sm text-[var(--ink-muted)]">
								Saat ini belum ada sesi shift kasir yang aktif.
							</p>
						)}
						<div className="flex flex-wrap gap-2 pt-1">
							<Link
								to="/juragan/opname"
								className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							>
								<ClipboardCheck className="h-4 w-4" aria-hidden="true" />
								Cek Barang / Cycle Count
							</Link>
							<Link
								to="/juragan/kulakan"
								className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							>
								<Receipt className="h-4 w-4" aria-hidden="true" />
								Catat Kulakan
							</Link>
							<Link
								to="/juragan/dompet"
								className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							>
								<Landmark className="h-4 w-4" aria-hidden="true" />
								Mutasi Dompet
							</Link>
						</div>
					</Card>

					<Card className="space-y-2.5">
						<h2 className="text-base font-bold text-[var(--ink-primary)]">
							Stok Menipis ({data.lowStockProducts.length})
						</h2>
						{data.lowStockProducts.length === 0 ? (
							<p className="text-sm text-[var(--ink-muted)]">
								Seluruh stok barang masih di atas batas minimum.
							</p>
						) : (
							<ul className="divide-y divide-[var(--border-default)] text-sm">
								{data.lowStockProducts.map((item) => (
									<li
										key={item.id}
										className="flex items-center justify-between py-2"
									>
										<span className="font-semibold text-[var(--ink-primary)]">
											{item.name}
										</span>
										<span className="font-num text-xs font-bold text-[var(--warn-text)]">
											{item.stockDisplay} (min {item.minDisplay})
										</span>
									</li>
								))}
							</ul>
						)}
					</Card>
				</div>
			</div>
		</div>
	);
}
