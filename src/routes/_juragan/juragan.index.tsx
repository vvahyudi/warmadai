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
						className="mui-btn mui-btn-primary mui-btn-md"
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
						<div key={eo.id} className="mui-alert mui-alert-warn items-center">
							<div className="min-w-0 flex-1">
								<p className="text-sm font-bold">
									Opname Darurat Diposting Penjaga ({eo.actorName})
								</p>
								<p className="font-num text-xs font-bold text-[var(--mui-text-strong)]">
									Selisih: {formatIdrString(eo.totalVarianceIdr)}
									{eo.postedAt ? ` | ${formatDateTimeWib(eo.postedAt)}` : ""}
								</p>
								<p className="mt-0.5 line-clamp-2 text-xs text-[var(--mui-text-body)]">
									{eo.notes}
								</p>
							</div>
							<Link
								to="/juragan/opname"
								className="mui-btn mui-btn-primary mui-btn-sm shrink-0"
							>
								Audit Opname
							</Link>
						</div>
					))}
					{hasPendingTransitoris ? (
						<div className="mui-alert mui-alert-warn items-center">
							<div>
								<p className="text-sm font-bold">
									Setoran Transitoris Menunggu Konfirmasi
								</p>
								<p className="font-num text-base font-bold text-[var(--mui-text-strong)]">
									{formatIdrString(data.wallets.transitorisIdr)}
								</p>
							</div>
							<Link
								to="/juragan/dompet"
								className="mui-btn mui-btn-primary mui-btn-sm shrink-0"
							>
								Konfirmasi
							</Link>
						</div>
					) : null}

					{hasPendingPurchase ? (
						<div className="mui-alert mui-alert-warn items-center">
							<div>
								<p className="text-sm font-bold">
									Nota Kulakan Cepat Belum Dirinci SKU
								</p>
								<p className="font-num text-base font-bold text-[var(--mui-text-strong)]">
									{formatIdrString(data.pendingUnitemizedPurchaseIdr)}
								</p>
							</div>
							<Link
								to="/juragan/kulakan"
								className="mui-btn mui-btn-primary mui-btn-sm shrink-0"
							>
								Rinci SKU
							</Link>
						</div>
					) : null}

					{data.contractAlerts.map((ca) => (
						<div
							key={ca.id}
							className="mui-alert mui-alert-danger items-center"
						>
							<div>
								<p className="text-sm font-bold">
									{ca.isExpired
										? "Kontrak Sewa Kios Telah Berakhir"
										: `Pengingat Kontrak Sewa: Sisa ${ca.remainingDays} Hari`}
								</p>
								<p className="text-xs text-[var(--mui-text-strong)]">
									{ca.landlordName} (Jatuh tempo {ca.endDate})
								</p>
							</div>
							<Link
								to="/juragan/kontrak"
								className="mui-btn mui-btn-danger mui-btn-sm shrink-0"
							>
								Lihat Kontrak
							</Link>
						</div>
					))}
				</div>
			) : null}

			<section aria-labelledby="heading-dompet" className="space-y-2.5">
				<div className="flex items-center justify-between gap-2">
					<h2
						id="heading-dompet"
						className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]"
					>
						Posisi 4 Dompet Kas Warung
					</h2>
					<Link
						to="/juragan/dompet"
						className="mui-btn mui-btn-sm mui-btn-quiet text-[var(--mui-primary-text)]"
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
							<p className="text-xs font-medium text-[var(--mui-text-muted)]">
								{w.label}
							</p>
							<p
								className={`font-num mt-1.5 text-xl font-bold tracking-tight ${
									w.highlight
										? "text-[var(--mui-success)]"
										: "text-[var(--mui-text-strong)]"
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
					<h2 className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
						Ringkasan Neraca & Laba Periode {data.periodCode}
					</h2>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
						<div className="mui-well p-3">
							<p className="text-xs text-[var(--mui-text-muted)]">Modal Awal</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--mui-text-strong)]">
								{formatIdrString(data.openingCapitalIdr)}
							</p>
						</div>
						<div className="mui-well p-3">
							<p className="text-xs text-[var(--mui-text-muted)]">
								Nilai Aset Stok (HPP)
							</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--mui-text-strong)]">
								{formatIdrString(data.physicalInventoryIdr)}
							</p>
						</div>
						<div className="mui-well p-3">
							<p className="text-xs text-[var(--mui-text-muted)]">
								Omzet Penjualan
							</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--mui-success)]">
								{formatIdrString(data.totalSalesIdr)}
							</p>
						</div>
						<div className="mui-well p-3">
							<p className="text-xs text-[var(--mui-text-muted)]">
								Kasbon Pelanggan
							</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--mui-text-strong)]">
								{formatIdrString(data.goodReceivablesIdr)}
							</p>
						</div>
						<div className="mui-well p-3">
							<p className="text-xs text-[var(--mui-text-muted)]">
								Bon/Prive Penjaga
							</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--mui-warning)]">
								{formatIdrString(data.totalKeeperAdvancesIdr)}
							</p>
						</div>
						<div className="mui-well p-3">
							<p className="text-xs text-[var(--mui-text-muted)]">
								Utang Supplier
							</p>
							<p className="font-num mt-1 text-base font-bold text-[var(--mui-danger)]">
								{formatIdrString(data.supplierPayablesIdr)}
							</p>
						</div>
					</div>

					<div className="grid grid-cols-1 gap-3 border-t border-[var(--mui-line-hair)] pt-3 sm:grid-cols-3">
						<div>
							<p className="text-xs text-[var(--mui-text-muted)]">
								Laba Bersih POS
							</p>
							<p className="font-num text-lg font-bold tracking-tight text-[var(--mui-text-strong)]">
								{formatIdrString(data.posNetProfitIdr)}
							</p>
						</div>
						<div>
							<p className="text-xs text-[var(--mui-text-muted)]">
								Laba Bersih Riil (Cek Aset)
							</p>
							<p className="font-num text-lg font-bold tracking-tight text-[var(--mui-success)]">
								{formatIdrString(data.realNetProfitIdr)}
							</p>
						</div>
						<div>
							<p className="text-xs text-[var(--mui-text-muted)]">
								Rasio Kebocoran
							</p>
							<p className="font-num text-lg font-bold tracking-tight text-[var(--mui-text-strong)]">
								{formatBpsPercent(data.shrinkageRateBps)}
							</p>
						</div>
					</div>
				</Card>

				<div className="space-y-4 lg:col-span-5">
					<Card className="space-y-2.5">
						<div className="flex items-center justify-between gap-2">
							<h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
								<Clock className="h-4 w-4" aria-hidden="true" />
								Operasional Shift 24 Jam
							</h2>
							<StatusBadge
								tone={data.openShift ? "profit" : "warn"}
								dot={Boolean(data.openShift)}
							>
								{data.openShift ? "Shift Aktif" : "Belum Buka"}
							</StatusBadge>
						</div>
						{data.openShift ? (
							<p className="text-sm text-[var(--mui-text-muted)]">
								Sedang dijaga oleh{" "}
								<strong className="text-[var(--mui-text-strong)]">
									{data.openShift.keeperName}
								</strong>{" "}
								({data.openShift.shiftLabel.replace("_", " ")}) sejak{" "}
								{formatDateTimeWib(data.openShift.openedAt)}.
							</p>
						) : (
							<p className="text-sm text-[var(--mui-text-muted)]">
								Saat ini belum ada sesi shift kasir yang aktif.
							</p>
						)}
						<div className="flex flex-wrap gap-2 pt-1">
							<Link to="/juragan/opname" className="mui-btn mui-btn-sm">
								<ClipboardCheck className="h-4 w-4" aria-hidden="true" />
								Cek Barang / Cycle Count
							</Link>
							<Link to="/juragan/kulakan" className="mui-btn mui-btn-sm">
								<Receipt className="h-4 w-4" aria-hidden="true" />
								Catat Kulakan
							</Link>
							<Link to="/juragan/dompet" className="mui-btn mui-btn-sm">
								<Landmark className="h-4 w-4" aria-hidden="true" />
								Mutasi Dompet
							</Link>
						</div>
					</Card>

					<Card className="space-y-2.5">
						<h2 className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
							Stok Menipis ({data.lowStockProducts.length})
						</h2>
						{data.lowStockProducts.length === 0 ? (
							<p className="text-sm text-[var(--mui-text-muted)]">
								Seluruh stok barang masih di atas batas minimum.
							</p>
						) : (
							<ul className="divide-y divide-[var(--mui-line-hair)] text-sm">
								{data.lowStockProducts.map((item) => (
									<li
										key={item.id}
										className="flex items-center justify-between py-2"
									>
										<span className="font-semibold text-[var(--mui-text-strong)]">
											{item.name}
										</span>
										<span className="font-num text-xs font-bold text-[var(--mui-warning)]">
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
