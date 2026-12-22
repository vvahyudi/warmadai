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
					<p className="mb-1.5 px-3 text-xs font-semibold text-[var(--ink-muted)]">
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
										onClick={onNavigate}
										aria-current={isActive ? "page" : undefined}
										className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
											isActive
												? "[background:var(--gradient-brand)] text-white shadow-[var(--shadow-brand)]"
												: "text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
										}`}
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
				className="hidden w-64 shrink-0 flex-col border-r border-[var(--border-default)] [background:var(--pastel-card)] lg:flex"
			>
				<div className="flex h-16 items-center gap-2.5 border-b border-[var(--border-default)] px-4">
					<span className="flex h-9 w-9 items-center justify-center rounded-xl [background:var(--gradient-brand-orchid)] text-sm font-bold text-white shadow-[var(--shadow-brand)]">
						W
					</span>
					<div className="min-w-0">
						<p className="truncate text-base font-bold tracking-tight text-[var(--ink-primary)]">
							WARMADAI
						</p>
						<p className="truncate text-xs text-[var(--ink-muted)]">
							Mode Juragan
						</p>
					</div>
				</div>

				<nav className="flex-1 overflow-y-auto px-3 py-4">
					{renderNavItems()}
				</nav>

				<div className="space-y-2 border-t border-[var(--border-default)] p-3">
					<Link
						to="/kasir"
						className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl [background:var(--gradient-profit)] px-3 py-2 text-sm font-bold text-white shadow-[var(--shadow-profit)] hover:[background:var(--gradient-profit-hover)]"
					>
						<ShoppingBag className="h-4 w-4" aria-hidden="true" />
						Buka Mode Kasir
					</Link>
					<div className="flex items-center justify-between gap-2 pt-1">
						<ThemeSwitch compact />
						<button
							type="button"
							onClick={() => void handleLogout()}
							className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-default)] px-3 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
						>
							<LogOut className="h-4 w-4" aria-hidden="true" />
							Keluar
						</button>
					</div>
				</div>
			</aside>

			<div className="flex min-w-0 flex-1 flex-col">
				<header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 lg:px-6">
					<div className="flex items-center gap-2">
						<button
							type="button"
							aria-expanded={drawerOpen}
							aria-controls="juragan-mobile-drawer"
							onClick={() => setDrawerOpen(true)}
							className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-default)] px-3 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] lg:hidden"
						>
							<Menu className="h-4 w-4" aria-hidden="true" />
							<span>Menu</span>
						</button>
						<div className="min-w-0">
							<p className="truncate text-sm font-bold text-[var(--ink-primary)]">
								{session.displayName}
							</p>
							<p className="text-xs text-[var(--ink-muted)]">
								Kontrol Buku Kas, Stok, dan Bagi Hasil
							</p>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<Link
							to="/kasir"
							className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--accent-profit)] px-3 text-sm font-bold text-white hover:bg-[var(--accent-profit-hover)] lg:hidden"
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
						className="fixed inset-0 bg-black/50"
					/>
					<div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[var(--bg-surface)] shadow-2xl">
						<div className="flex h-14 items-center justify-between border-b border-[var(--border-default)] px-4">
							<span className="font-bold text-[var(--ink-primary)]">
								WARMADAI Juragan
							</span>
							<button
								type="button"
								aria-label="Tutup menu"
								onClick={() => setDrawerOpen(false)}
								className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-default)]"
							>
								<X className="h-5 w-5" aria-hidden="true" />
							</button>
						</div>
						<nav className="flex-1 overflow-y-auto px-3 py-4">
							{renderNavItems(() => setDrawerOpen(false))}
						</nav>
						<div className="flex items-center gap-2 border-t border-[var(--border-default)] p-3">
							<ThemeSwitch />
							<button
								type="button"
								onClick={() => void handleLogout()}
								className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-default)] text-sm font-semibold"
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
