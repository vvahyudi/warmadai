import { createFileRoute } from "@tanstack/react-router";
import { Boxes, ClipboardCheck, Receipt } from "lucide-react";
import { useState } from "react";
import { CatalogWorkspace } from "#/components/ops/CatalogWorkspace";
import { OpnameWorkspace } from "#/components/ops/OpnameWorkspace";
import { PurchasesWorkspace } from "#/components/ops/PurchasesWorkspace";

export const Route = createFileRoute("/_kasir/kasir/stok")({
	component: KasirStokHubPage,
});

function KasirStokHubPage() {
	const { session } = Route.useRouteContext();
	const [section, setSection] = useState<"KULAKAN" | "PRODUK" | "OPNAME">(
		"KULAKAN",
	);

	return (
		<div className="space-y-4">
			<div>
				<h1 className="text-xl font-bold text-[var(--ink-primary)]">
					Operasional Stok, Kulakan, &amp; Opname
				</h1>
				<p className="text-sm text-[var(--ink-muted)]">
					Rinci nota kulakan agar stok langsung bertambah, tambah produk atau
					ubah harga jual, bayar sales dari Kas Laci, serta lakukan Stock
					Opname. Seluruh perubahan tercatat di jejak audit Juragan.
				</p>
			</div>

			<div
				className="mui-tray grid grid-cols-1 gap-1 p-1 sm:grid-cols-3"
				role="tablist"
				aria-label="Bagian operasional stok kasir"
			>
				{(
					[
						{
							id: "KULAKAN",
							label: "Kulakan, Rinci Stok & Sales",
							icon: Receipt,
						},
						{
							id: "PRODUK",
							label: "Produk, Harga & Quick-Pad",
							icon: Boxes,
						},
						{
							id: "OPNAME",
							label: "Stock Opname & Darurat",
							icon: ClipboardCheck,
						},
					] as const
				).map((tab) => {
					const Icon = tab.icon;
					const active = section === tab.id;
					return (
						<button
							key={tab.id}
							type="button"
							role="tab"
							aria-selected={active}
							onClick={() => setSection(tab.id)}
							className={`flex min-h-11 items-center justify-center gap-2 rounded-[calc(var(--mui-radius-control-sm)*var(--corner-scale))] px-3 py-2 text-sm transition-all ${
								active
									? "bg-[var(--mui-surface-raised)] font-semibold text-[var(--mui-primary-text)] shadow-[var(--mui-shadow-raised)]"
									: "font-medium text-[var(--mui-text-muted)] hover:text-[var(--mui-text-strong)]"
							}`}
						>
							<Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{tab.label}</span>
						</button>
					);
				})}
			</div>

			{section === "KULAKAN" ? (
				<PurchasesWorkspace role={session.role} embedded />
			) : section === "PRODUK" ? (
				<CatalogWorkspace role={session.role} embedded />
			) : (
				<OpnameWorkspace
					role={session.role}
					currentUserId={session.userId}
					embedded
				/>
			)}
		</div>
	);
}
