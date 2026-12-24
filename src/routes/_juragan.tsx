import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Outlet,
	redirect,
	useNavigate,
	useRouterState,
} from "@tanstack/react-router";
import {
	BookCheck,
	Boxes,
	Building2,
	ClipboardCheck,
	Landmark,
	LayoutDashboard,
	LogOut,
	Menu,
	Receipt,
	Scale,
	Settings,
	ShoppingBag,
	X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ThemeSwitch } from "#/components/ui";
import { clearOfflineStorage } from "#/lib/offline-db";
import { getSessionFn, logoutFn } from "#/server/fn/auth.fn";

export const Route = createFileRoute("/_juragan")({
	ssr: "data-only",
	beforeLoad: async () => {
		const session = await getSessionFn();
		if (!session) {
			throw redirect({ to: "/login" });
		}
		if (session.role !== "JURAGAN") {
			throw redirect({ to: "/kasir" });
		}
		return { session };
	},
	component: JuraganLayout,
});

const NAV_GROUPS = [
	{
		label: "Pantauan",
		items: [
			{
				to: "/juragan",
				label: "Dashboard",
				icon: LayoutDashboard,
				exact: true,
			},
			{
				to: "/juragan/dompet",
				label: "Multi-Dompet",
				icon: Landmark,
				exact: false,
			},
		],
	},
	{
		label: "Operasional & Stok",
		items: [
			{
				to: "/juragan/katalog",
				label: "Katalog & Quick-Pad",
				icon: Boxes,
				exact: false,
			},
			{
				to: "/juragan/kulakan",
				label: "Kulakan & Spoilage",
				icon: Receipt,
				exact: false,
			},
			{
				to: "/juragan/utang-piutang",
				label: "Kasbon, Bon & Utang",
				icon: Scale,
				exact: false,
			},
			{
				to: "/juragan/kontrak",
				label: "Kontrak Sewa",
				icon: Building2,
				exact: false,
			},
		],
	},
	{
		label: "Audit & Bagi Hasil",
		items: [
			{
				to: "/juragan/opname",
				label: "Stock Opname",
				icon: ClipboardCheck,
				exact: false,
			},
			{
				to: "/juragan/tutup-buku",
				label: "Tutup Buku",
				icon: BookCheck,
				exact: false,
			},
			{
				to: "/juragan/pengaturan",
				label: "Pengaturan & PIN",
				icon: Settings,
				exact: false,
			},
		],
	},
] as const;

function JuraganLayout() {
	const { session } = Route.useRouteContext();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const [drawerOpen, setDrawerOpen] = useState(false);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setDrawerOpen(false);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const handleLogout = async () => {
		await clearOfflineStorage();
		queryClient.clear();
		await logoutFn();
		await navigate({ to: "/login" });
	};

	const renderNavItems = (onNavigate?: () => void) => (
		<div className="flex flex-col gap-5">
			{NAV_GROUPS.map((group) => (
				<div key={group.label}>
					<p className="mb-1.5 px-3 text-xs font-semibold text-[var(--mui-text-muted)]">
						{group.label}
					</p>
					<ul className="flex flex-col gap-1">
						{group.items.map((item) => {
							const Icon = item.icon;
							const isActive = item.exact
								? pathname === item.to
								: pathname.startsWith(item.to);
							return (
								<li key={item.to}>
									<Link
										to={item.to}
										activeOptions={{ exact: item.exact }}
										onClick={onNavigate}
										aria-current={isActive ? "page" : undefined}
										className="mui-nav-item"
									>
										<Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
										<span className="truncate">{item.label}</span>
									</Link>
								</li>
							);
						})}
					</ul>
				</div>
			))}
		</div>
	);

	return (
		<div className="flex min-h-dvh bg-transparent">
			<aside
				aria-label="Menu Mode Juragan"
				className="hidden w-64 shrink-0 flex-col border-r border-[var(--mui-line-divider)] bg-[var(--mui-surface-tray)] lg:flex"
			>
				<div className="flex h-16 items-center gap-2.5 border-b border-[var(--mui-line-hair)] px-4">
					<span className="mui-brand-mark h-9 w-9 text-sm">W</span>
					<div className="min-w-0">
						<p className="truncate text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
							WARMADAI
						</p>
						<p className="truncate text-xs text-[var(--mui-text-muted)]">
							Mode Juragan
						</p>
					</div>
				</div>

				<nav className="flex-1 overflow-y-auto px-3 py-4">
					{renderNavItems()}
				</nav>

				<div className="space-y-2 border-t border-[var(--mui-line-hair)] p-3">
					<Link
						to="/kasir"
						className="mui-btn mui-btn-md mui-btn-accent w-full"
					>
						<ShoppingBag className="h-4 w-4" aria-hidden="true" />
						Buka Mode Kasir
					</Link>
					<div className="flex items-center justify-between gap-2 pt-1">
						<ThemeSwitch compact />
						<button
							type="button"
							onClick={() => void handleLogout()}
							className="mui-btn mui-btn-sm flex-1"
						>
							<LogOut className="h-4 w-4" aria-hidden="true" />
							Keluar
						</button>
					</div>
				</div>
			</aside>

			<div className="flex min-w-0 flex-1 flex-col">
				<header className="mui-navbar sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 px-3 py-2 lg:px-6">
					<div className="flex items-center gap-2.5">
						<button
							type="button"
							aria-expanded={drawerOpen}
							aria-controls="juragan-mobile-drawer"
							onClick={() => setDrawerOpen(true)}
							className="mui-btn mui-btn-sm lg:hidden"
						>
							<Menu className="h-4 w-4" aria-hidden="true" />
							<span>Menu</span>
						</button>
						<div className="min-w-0">
							<p className="truncate text-sm font-bold text-[var(--mui-text-strong)]">
								{session.displayName}
							</p>
							<p className="text-xs text-[var(--mui-text-muted)]">
								Kontrol Buku Kas, Stok, dan Bagi Hasil
							</p>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<Link
							to="/kasir"
							className="mui-btn mui-btn-sm mui-btn-accent lg:hidden"
						>
							<ShoppingBag className="h-4 w-4" aria-hidden="true" />
							<span>Kasir</span>
						</Link>
						<div className="hidden lg:block">
							<ThemeSwitch />
						</div>
					</div>
				</header>

				<main className="mx-auto w-full max-w-[1320px] flex-1 px-3 py-5 sm:px-5 lg:px-6">
					<Outlet />
				</main>
			</div>

			{drawerOpen ? (
				<div
					id="juragan-mobile-drawer"
					role="dialog"
					aria-modal="true"
					aria-label="Menu Navigasi Mode Juragan"
					className="fixed inset-0 z-50 flex lg:hidden"
				>
					<button
						type="button"
						aria-label="Tutup menu"
						onClick={() => setDrawerOpen(false)}
						className="fixed inset-0 bg-[var(--mui-surface-scrim)] backdrop-blur-[3px]"
					/>
					<div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[var(--mui-surface-floating)] shadow-[var(--mui-shadow-overlay)]">
						<div className="flex h-14 items-center justify-between border-b border-[var(--mui-line-hair)] px-4">
							<div className="flex items-center gap-2">
								<span className="mui-brand-mark h-7 w-7 text-xs">W</span>
								<span className="font-bold tracking-tight text-[var(--mui-text-strong)]">
									WARMADAI Juragan
								</span>
							</div>
							<button
								type="button"
								aria-label="Tutup menu"
								onClick={() => setDrawerOpen(false)}
								className="mui-btn mui-btn-quiet mui-btn-square"
							>
								<X className="h-4 w-4" aria-hidden="true" />
							</button>
						</div>
						<nav className="flex-1 overflow-y-auto px-3 py-4">
							{renderNavItems(() => setDrawerOpen(false))}
						</nav>
						<div className="flex items-center gap-2 border-t border-[var(--mui-line-hair)] bg-[var(--mui-surface-tray)] p-3">
							<ThemeSwitch />
							<button
								type="button"
								onClick={() => void handleLogout()}
								className="mui-btn mui-btn-sm flex-1"
							>
								<LogOut className="h-4 w-4" aria-hidden="true" />
								Keluar
							</button>
						</div>
					</div>
				</div>
			) : null}
		</div>
	);
}
