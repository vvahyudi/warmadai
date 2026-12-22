import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Outlet,
	redirect,
	useNavigate,
	useRouterState,
} from "@tanstack/react-router";
import {
	BookUser,
	Boxes,
	Clock,
	LayoutDashboard,
	LogOut,
	RefreshCw,
	ShoppingBag,
	Wifi,
	WifiOff,
	Zap,
} from "lucide-react";
import { Button, StatusBadge, ThemeSwitch } from "#/components/ui";
import { clearOfflineStorage } from "#/lib/offline-db";
import { useOfflineSync } from "#/lib/sync-engine";
import { getSessionFn, logoutFn } from "#/server/fn/auth.fn";
import { getActiveShiftFn } from "#/server/fn/pos.fn";

export const Route = createFileRoute("/_kasir")({
	ssr: "data-only",
	beforeLoad: async () => {
		const session = await getSessionFn();
		if (!session) {
			throw redirect({ to: "/login" });
		}
		return { session };
	},
	component: KasirLayout,
});

const KASIR_NAV = [
	{
		to: "/kasir",
		label: "Kasir",
		shortLabel: "Kasir",
		icon: ShoppingBag,
		exact: true,
	},
	{
		to: "/kasir/cepat",
		label: "Aksi Cepat",
		shortLabel: "Cepat",
		icon: Zap,
		exact: false,
	},
	{
		to: "/kasir/stok",
		label: "Stok & Kulakan",
		shortLabel: "Stok",
		icon: Boxes,
		exact: false,
	},
	{
		to: "/kasir/kasbon",
		label: "Kasbon",
		shortLabel: "Kasbon",
		icon: BookUser,
		exact: false,
	},
	{
		to: "/kasir/shift",
		label: "Shift",
		shortLabel: "Shift",
		icon: Clock,
		exact: false,
	},
] as const;

function KasirLayout() {
	const { session } = Route.useRouteContext();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const pathname = useRouterState({ select: (s) => s.location.pathname });

	const { data: shiftData } = useQuery({
		queryKey: ["pos", "active-shift"],
		queryFn: () => getActiveShiftFn(),
		staleTime: 10_000,
	});

	const { isOnline, pendingCount, isSyncing, lastSyncNote, flushQueue } =
		useOfflineSync(() => {
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		});

	const handleLogout = async () => {
		await clearOfflineStorage();
		queryClient.clear();
		await logoutFn();
		await navigate({ to: "/login" });
	};

	const activeShift = shiftData?.activeShift;

	return (
		<div className="flex min-h-dvh flex-col bg-transparent">
			<header className="sticky top-0 z-30 border-b border-[var(--border-default)] [background:var(--pastel-header)] shadow-[var(--shadow-soft)]">
				<div className="mx-auto flex min-h-14 max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
					<div className="flex items-center gap-2.5">
						<Link
							to="/kasir"
							className="flex items-center gap-2 rounded-xl pr-1"
						>
							<span className="flex h-9 w-9 items-center justify-center rounded-xl [background:var(--gradient-brand-orchid)] text-sm font-bold text-white shadow-[var(--shadow-brand)]">
								W
							</span>
							<span className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
								WARMADAI
							</span>
						</Link>

						<div className="hidden items-center gap-2 sm:flex">
							{activeShift ? (
								<StatusBadge tone="profit">
									Shift: {activeShift.shiftLabel.replace("_", " ")} (
									{activeShift.keeperName.split(" ")[0]})
								</StatusBadge>
							) : (
								<Link to="/kasir/shift">
									<StatusBadge tone="warn">Shift Belum Dibuka</StatusBadge>
								</Link>
							)}
						</div>
					</div>

					<nav
						aria-label="Navigasi Mode Kasir"
						className="hidden items-center gap-1 md:flex"
					>
						{KASIR_NAV.map((item) => {
							const Icon = item.icon;
							const isActive = item.exact
								? pathname === item.to
								: pathname.startsWith(item.to);
							return (
								<Link
									key={item.to}
									to={item.to}
									aria-current={isActive ? "page" : undefined}
									className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
										isActive
											? "[background:var(--gradient-brand)] text-white shadow-[var(--shadow-brand)]"
											: "text-[var(--ink-primary)] hover:[background:var(--pastel-rose-wash)]"
									}`}
								>
									<Icon className="h-4 w-4" aria-hidden="true" />
									{item.label}
								</Link>
							);
						})}
					</nav>

					<div className="flex items-center gap-1.5 sm:gap-2">
						<div className="flex items-center gap-1.5">
							{isOnline ? (
								<StatusBadge tone="profit">
									<Wifi className="h-3.5 w-3.5" aria-hidden="true" />
									<span className="hidden sm:inline">Online</span>
								</StatusBadge>
							) : (
								<StatusBadge tone="warn">
									<WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Offline</span>
								</StatusBadge>
							)}

							{pendingCount > 0 ? (
								<Button
									variant="secondary"
									size="sm"
									disabled={!isOnline || isSyncing}
									onClick={() => void flushQueue()}
								>
									<RefreshCw
										className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
										aria-hidden="true"
									/>
									<span className="font-num">{pendingCount}</span>
								</Button>
							) : null}
						</div>

						<ThemeSwitch compact />

						{session.role === "JURAGAN" ? (
							<Link
								to="/juragan"
								className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							>
								<LayoutDashboard className="h-4 w-4" aria-hidden="true" />
								<span className="hidden sm:inline">Mode Juragan</span>
							</Link>
						) : null}

						<button
							type="button"
							onClick={() => void handleLogout()}
							aria-label="Ganti akun atau keluar"
							title={`Keluar (${session.displayName})`}
							className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-default)] px-3 py-2 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
						>
							<LogOut className="h-4 w-4" aria-hidden="true" />
							<span className="hidden lg:inline">Aplusan</span>
						</button>
					</div>
				</div>

				{lastSyncNote ? (
					<div className="border-t border-[var(--border-default)] bg-[var(--accent-tint)] px-4 py-1.5 text-center text-xs font-semibold text-[var(--accent-profit-text)]">
						{lastSyncNote}
					</div>
				) : null}
			</header>

			<main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 pb-24 sm:px-4 md:pb-6">
				<Outlet />
			</main>

			<nav
				aria-label="Navigasi Bawah Kasir"
				className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-default)] [background:var(--pastel-header)] px-1.5 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-14px_rgba(34,24,60,0.22)] md:hidden"
			>
				<div className="grid grid-cols-5 gap-1 py-1.5">
					{KASIR_NAV.map((item) => {
						const Icon = item.icon;
						const isActive = item.exact
							? pathname === item.to
							: pathname.startsWith(item.to);
						return (
							<Link
								key={item.to}
								to={item.to}
								aria-current={isActive ? "page" : undefined}
								className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors ${
									isActive
										? "[background:var(--gradient-brand)] text-white shadow-[var(--shadow-brand)]"
										: "text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
								}`}
							>
								<Icon className="h-4 w-4" aria-hidden="true" />
								<span className="truncate">{item.shortLabel}</span>
							</Link>
						);
					})}
				</div>
			</nav>
		</div>
	);
}
