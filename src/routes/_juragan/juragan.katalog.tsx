import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { History, Plus, Save, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { Modal } from "#/components/Modal";
import {
	Button,
	Card,
	ErrorPanel,
	FieldLabel,
	inputClass,
	LoadingPanel,
	StatusBadge,
} from "#/components/ui";
import { formatDateTimeWib, formatIdrString } from "#/lib/format";
import {
	getCatalogBundleFn,
	listProductMovementsFn,
	saveQuickPadFn,
	upsertProductFn,
} from "#/server/fn/catalog.fn";

export const Route = createFileRoute("/_juragan/juragan/katalog")({
	component: JuraganKatalogPage,
});

type CatalogData = Awaited<ReturnType<typeof getCatalogBundleFn>>;

interface UnitFormRow {
	rowKey: string;
	id?: string;
	tierOrder: number;
	unitName: string;
	conversionFactor: string;
	initialPackQty: string;
	priceRegularIdr: string;
	priceMemberIdr: string;
	barcode: string;
}

function JuraganKatalogPage() {
	const queryClient = useQueryClient();
	const [tab, setTab] = useState<"PRODUCTS" | "QUICKPAD">("PRODUCTS");
	const [search, setSearch] = useState("");
	const [feedback, setFeedback] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// Product modal state
	const [modalOpen, setModalOpen] = useState(false);
	const [editId, setEditId] = useState<string | undefined>(undefined);
	const [name, setName] = useState("");
	const [skuCode, setSkuCode] = useState("");
	const [barcode, setBarcode] = useState("");
	const [categoryId, setCategoryId] = useState("");
	const [productType, setProductType] = useState<
		"DISCRETE_MULTI_UOM" | "BULK_CURAH" | "DIGITAL"
	>("DISCRETE_MULTI_UOM");
	const [baseUnitName, setBaseUnitName] = useState("Pcs");
	const [hppPerBaseIdr, setHppPerBaseIdr] = useState("0");
	const [minStock, setMinStock] = useState("5");
	const [unitRows, setUnitRows] = useState<UnitFormRow[]>([
		{
			rowKey: "init-tier-0",
			tierOrder: 0,
			unitName: "Pcs",
			conversionFactor: "1",
			initialPackQty: "0",
			priceRegularIdr: "0",
			priceMemberIdr: "",
			barcode: "",
		},
	]);

	// Stock card modal
	const [stockCardProduct, setStockCardProduct] = useState<{
		id: string;
		name: string;
		baseUnitName: string;
	} | null>(null);

	// QuickPad editor draft
	const [quickPadDraft, setQuickPadDraft] = useState<
		Array<{
			rowKey: string;
			productId: string;
			productUnitId: string;
			label: string;
			presetMode: "UNIT_QTY" | "BULK_RUPIAH";
			presetQtyMilli: string;
			presetRupiahIdr: string;
		}>
	>([]);
	const [qpInitialized, setQpInitialized] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["juragan", "catalog"],
		queryFn: () => getCatalogBundleFn(),
		staleTime: 0,
	});

	const { data: movements, isLoading: loadingMoves } = useQuery({
		queryKey: ["juragan", "stock-card", stockCardProduct?.id],
		queryFn: () =>
			stockCardProduct
				? listProductMovementsFn({ data: { productId: stockCardProduct.id } })
				: Promise.resolve([]),
		enabled: Boolean(stockCardProduct),
	});

	if (isLoading)
		return <LoadingPanel label="Memuat master katalog produk..." />;
	if (error || !data) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Gagal memuat katalog."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	if (!qpInitialized && data.quickPads.length >= 0) {
		setQuickPadDraft(
			data.quickPads.map((q) => ({
				rowKey: q.id,
				productId: q.productId,
				productUnitId: q.productUnitId,
				label: q.label,
				presetMode: q.presetMode,
				presetQtyMilli: q.presetQtyMilli,
				presetRupiahIdr: q.presetRupiahIdr ?? "",
			})),
		);
		setQpInitialized(true);
	}

	const openCreateProduct = () => {
		setEditId(undefined);
		setName("");
		setSkuCode(`SKU-${Math.floor(1000 + Math.random() * 9000)}`);
		setBarcode("");
		setCategoryId(data.categories[0]?.id ?? "");
		setProductType("DISCRETE_MULTI_UOM");
		setBaseUnitName("Batang");
		setHppPerBaseIdr("2000");
		setMinStock("10");
		setUnitRows([
			{
				rowKey: crypto.randomUUID(),
				tierOrder: 0,
				unitName: "Batang",
				conversionFactor: "1",
				initialPackQty: "0",
				priceRegularIdr: "2500",
				priceMemberIdr: "",
				barcode: "",
			},
			{
				rowKey: crypto.randomUUID(),
				tierOrder: 1,
				unitName: "Bungkus",
				conversionFactor: "12",
				initialPackQty: "0",
				priceRegularIdr: "26000",
				priceMemberIdr: "25000",
				barcode: "",
			},
		]);
		setModalOpen(true);
	};

	const openEditProduct = (p: CatalogData["products"][number]) => {
		setEditId(p.id);
		setName(p.name);
		setSkuCode(p.skuCode);
		setBarcode(p.barcode ?? "");
		setCategoryId(p.categoryId);
		setProductType(p.productType);
		setBaseUnitName(p.baseUnitName);
		setHppPerBaseIdr(p.currentHppPerBaseIdr);
		setMinStock(String(Number(p.minStockMilli) / 1000));
		setUnitRows(
			p.units.map((u) => ({
				rowKey: u.id,
				id: u.id,
				tierOrder: u.tierOrder,
				unitName: u.unitName,
				conversionFactor: String(Number(u.conversionMilli) / 1000),
				initialPackQty: "0",
				priceRegularIdr: u.priceRegularIdr,
				priceMemberIdr: u.priceMemberIdr ?? "",
				barcode: u.barcode ?? "",
			})),
		);
		setModalOpen(true);
	};

	const handleSaveProduct = async () => {
		setBusy(true);
		setFeedback(null);
		try {
			await upsertProductFn({
				data: {
					id: editId,
					categoryId,
					skuCode,
					barcode: barcode.trim() || null,
					name,
					productType,
					baseUnitName,
					hppPerBaseIdr: hppPerBaseIdr.replace(/[^0-9]/g, "") || "0",
					minStockMilli: String(Math.round(Number(minStock || "0") * 1000)),
					units: unitRows.map((u, idx) => {
						const convMilli = Math.max(
							1,
							Math.round(Number(u.conversionFactor || "1") * 1000),
						);
						const initQty =
							idx === 0
								? Math.round(Number(u.initialPackQty || "0") * 1000)
								: Math.round(Number(u.initialPackQty || "0"));
						return {
							id: u.id,
							tierOrder: idx,
							unitName: u.unitName,
							conversionMilli: String(idx === 0 ? 1000 : convMilli),
							initialOnHandPackQty: editId ? undefined : String(initQty),
							priceRegularIdr: u.priceRegularIdr.replace(/[^0-9]/g, "") || "0",
							priceMemberIdr: u.priceMemberIdr.trim()
								? u.priceMemberIdr.replace(/[^0-9]/g, "")
								: null,
							barcode: u.barcode.trim() || null,
						};
					}),
				},
			});
			setModalOpen(false);
			setFeedback(`Produk "${name}" berhasil disimpan.`);
			void queryClient.invalidateQueries({ queryKey: ["juragan", "catalog"] });
			void queryClient.invalidateQueries({ queryKey: ["pos", "catalog"] });
		} catch (err) {
			setFeedback(
				err instanceof Error ? err.message : "Gagal menyimpan produk.",
			);
		} finally {
			setBusy(false);
		}
	};

	const handleSaveQuickPad = async () => {
		setBusy(true);
		setFeedback(null);
		try {
			await saveQuickPadFn({
				data: {
					items: quickPadDraft.map((item) => ({
						productId: item.productId,
						productUnitId: item.productUnitId,
						label: item.label,
						presetMode: item.presetMode,
						presetQtyMilli: item.presetQtyMilli || "1000",
						presetRupiahIdr:
							item.presetMode === "BULK_RUPIAH" && item.presetRupiahIdr
								? item.presetRupiahIdr.replace(/[^0-9]/g, "")
								: null,
					})),
				},
			});
			setFeedback(
				`Susunan Quick-Pad (${quickPadDraft.length} tombol) berhasil diperbarui.`,
			);
			void queryClient.invalidateQueries({ queryKey: ["juragan", "catalog"] });
			void queryClient.invalidateQueries({ queryKey: ["pos", "catalog"] });
		} catch (err) {
			setFeedback(
				err instanceof Error ? err.message : "Gagal menyimpan Quick-Pad.",
			);
		} finally {
			setBusy(false);
		}
	};

	const filtered = data.products.filter((p) => {
		const q = search.trim().toLowerCase();
		if (!q) return true;
		return (
			p.name.toLowerCase().includes(q) ||
			p.skuCode.toLowerCase().includes(q) ||
			p.categoryName.toLowerCase().includes(q)
		);
	});

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-xl font-bold text-[var(--ink-primary)]">
						Katalog Multi-Satuan & Quick-Pad Kasir
					</h1>
					<p className="text-sm text-[var(--ink-muted)]">
						Metode HPP aktif:{" "}
						<strong className="text-[var(--ink-primary)]">
							{data.store?.hppMethod === "LAST_PURCHASE_PRICE"
								? "Harga Kulakan Terakhir"
								: "Rata-Rata Tertimbang (Moving Average)"}
						</strong>
					</p>
				</div>
				<Button variant="primary" onClick={openCreateProduct}>
					<Plus className="h-4 w-4" aria-hidden="true" />
					Tambah Produk Multi-UOM
				</Button>
			</div>

			{feedback ? (
				<output className="block rounded-[10px] border border-[var(--accent-profit)] bg-[var(--accent-tint)] p-3 text-sm font-semibold text-[var(--accent-profit-text)]">
					{feedback}
				</output>
			) : null}

			<div className="flex gap-2" role="tablist">
				<button
					type="button"
					role="tab"
					aria-selected={tab === "PRODUCTS"}
					onClick={() => setTab("PRODUCTS")}
					className={`min-h-11 rounded-lg border px-4 text-sm font-bold ${
						tab === "PRODUCTS"
							? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
							: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
					}`}
				>
					Master Produk ({data.products.length})
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "QUICKPAD"}
					onClick={() => setTab("QUICKPAD")}
					className={`min-h-11 rounded-lg border px-4 text-sm font-bold ${
						tab === "QUICKPAD"
							? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
							: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
					}`}
				>
					<SlidersHorizontal
						className="mr-1.5 inline h-4 w-4"
						aria-hidden="true"
					/>
					Editor Quick-Pad ({quickPadDraft.length}/30)
				</button>
			</div>

			{tab === "PRODUCTS" ? (
				<Card className="space-y-3">
					<div className="max-w-md">
						<label htmlFor="kat-search" className="sr-only">
							Cari produk
						</label>
						<input
							id="kat-search"
							type="search"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							placeholder="Cari nama produk, SKU, atau kategori..."
							className={inputClass}
						/>
					</div>

					<div className="overflow-x-auto">
						<table className="w-full min-w-[820px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2.5">Produk & Kategori</th>
									<th className="px-3 py-2.5">Pecahan Stok Rak</th>
									<th className="px-3 py-2.5 text-right">HPP / Dasar</th>
									<th className="px-3 py-2.5 text-right">Nilai Aset Stok</th>
									<th className="px-3 py-2.5">Harga Satuan</th>
									<th className="px-3 py-2.5 text-right">Aksi</th>
								</tr>
							</thead>
							<tbody>
								{filtered.map((p) => (
									<tr
										key={p.id}
										className="border-b border-[var(--border-default)] align-top"
									>
										<td className="px-3 py-2.5">
											<p className="font-bold text-[var(--ink-primary)]">
												{p.name}
											</p>
											<p className="font-num text-xs text-[var(--ink-muted)]">
												{p.skuCode} | {p.categoryName}
											</p>
										</td>
										<td className="px-3 py-2.5">
											<p className="font-num text-xs font-bold text-[var(--ink-primary)]">
												{p.tierBreakdownText}
											</p>
											<p className="font-num text-xs text-[var(--ink-muted)]">
												Total: {p.stockQtyDisplay}
											</p>
											{p.isLowStock ? (
												<div className="mt-1">
													<StatusBadge tone="warn">Stok Tipis</StatusBadge>
												</div>
											) : null}
										</td>
										<td className="font-num px-3 py-2.5 text-right">
											{formatIdrString(p.currentHppPerBaseIdr)}
										</td>
										<td className="font-num px-3 py-2.5 text-right font-bold">
											{formatIdrString(p.stockTotalCostIdr)}
										</td>
										<td className="px-3 py-2.5 text-xs">
											{p.units.map((u) => (
												<div key={u.id} className="font-num">
													{u.unitName}: {formatIdrString(u.priceRegularIdr)}
													{u.priceMemberIdr
														? ` (Lgn ${formatIdrString(u.priceMemberIdr)})`
														: ""}
												</div>
											))}
										</td>
										<td className="px-3 py-2.5 text-right">
											<div className="inline-flex gap-1.5">
												<Button
													variant="secondary"
													size="sm"
													onClick={() =>
														setStockCardProduct({
															id: p.id,
															name: p.name,
															baseUnitName: p.baseUnitName,
														})
													}
												>
													<History className="h-3.5 w-3.5" aria-hidden="true" />
													Kartu
												</Button>
												<Button
													variant="secondary"
													size="sm"
													onClick={() => openEditProduct(p)}
												>
													Ubah
												</Button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</Card>
			) : (
				<Card className="space-y-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 className="text-base font-bold text-[var(--ink-primary)]">
								Kustomisasi Tombol Quick-Pad Kasir (Maks 30 SKU Fast-Moving)
							</h2>
							<p className="text-xs text-[var(--ink-muted)]">
								Tambahkan kombinasi produk + satuan atau preset nominal curah
								(mis. Bensin Rp 10rb).
							</p>
						</div>
						<div className="flex gap-2">
							<Button
								variant="secondary"
								disabled={
									quickPadDraft.length >= 30 || data.products.length === 0
								}
								onClick={() => {
									const firstProd = data.products[0];
									const firstUnit = firstProd?.units[0];
									if (!firstProd || !firstUnit) return;
									setQuickPadDraft((prev) => [
										...prev,
										{
											rowKey: crypto.randomUUID(),
											productId: firstProd.id,
											productUnitId: firstUnit.id,
											label: `${firstProd.name.slice(0, 18)} (${firstUnit.unitName})`,
											presetMode: "UNIT_QTY",
											presetQtyMilli: "1000",
											presetRupiahIdr: "",
										},
									]);
								}}
							>
								<Plus className="h-4 w-4" aria-hidden="true" />
								Tambah Slot
							</Button>
							<Button
								variant="accent"
								disabled={busy}
								onClick={() => void handleSaveQuickPad()}
							>
								<Save className="h-4 w-4" aria-hidden="true" />
								Simpan Quick-Pad
							</Button>
						</div>
					</div>

					<div className="space-y-2">
						{quickPadDraft.map((slot, idx) => {
							const prod = data.products.find((p) => p.id === slot.productId);
							return (
								<div
									key={slot.rowKey}
									className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 md:grid-cols-12"
								>
									<div className="md:col-span-3">
										<select
											aria-label="Produk slot quick-pad"
											value={slot.productId}
											onChange={(e) => {
												const nextP = data.products.find(
													(x) => x.id === e.target.value,
												);
												setQuickPadDraft((prev) =>
													prev.map((row, i) =>
														i === idx
															? {
																	...row,
																	productId: e.target.value,
																	productUnitId: nextP?.units[0]?.id ?? "",
																	label: nextP?.name.slice(0, 22) ?? row.label,
																}
															: row,
													),
												);
											}}
											className={inputClass}
										>
											{data.products.map((p) => (
												<option key={p.id} value={p.id}>
													{p.name}
												</option>
											))}
										</select>
									</div>
									<div className="md:col-span-2">
										<select
											aria-label="Satuan slot quick-pad"
											value={slot.productUnitId}
											onChange={(e) =>
												setQuickPadDraft((prev) =>
													prev.map((row, i) =>
														i === idx
															? { ...row, productUnitId: e.target.value }
															: row,
													),
												)
											}
											className={inputClass}
										>
											{(prod?.units ?? []).map((u) => (
												<option key={u.id} value={u.id}>
													{u.unitName}
												</option>
											))}
										</select>
									</div>
									<div className="md:col-span-3">
										<input
											aria-label="Label tombol quick-pad"
											value={slot.label}
											onChange={(e) =>
												setQuickPadDraft((prev) =>
													prev.map((row, i) =>
														i === idx ? { ...row, label: e.target.value } : row,
													),
												)
											}
											placeholder="Label pendek di tombol"
											className={inputClass}
										/>
									</div>
									<div className="md:col-span-2">
										<select
											aria-label="Mode preset"
											value={slot.presetMode}
											onChange={(e) =>
												setQuickPadDraft((prev) =>
													prev.map((row, i) =>
														i === idx
															? {
																	...row,
																	presetMode: e.target.value as
																		| "UNIT_QTY"
																		| "BULK_RUPIAH",
																}
															: row,
													),
												)
											}
											className={inputClass}
										>
											<option value="UNIT_QTY">1 Satuan</option>
											<option value="BULK_RUPIAH">Nominal Rp</option>
										</select>
									</div>
									<div className="flex items-center gap-1.5 md:col-span-2">
										{slot.presetMode === "BULK_RUPIAH" ? (
											<input
												aria-label="Nominal rupiah curah"
												type="number"
												step={1}
												value={slot.presetRupiahIdr}
												onChange={(e) =>
													setQuickPadDraft((prev) =>
														prev.map((row, i) =>
															i === idx
																? { ...row, presetRupiahIdr: e.target.value }
																: row,
														),
													)
												}
												placeholder="10000"
												className={`${inputClass} font-num`}
											/>
										) : (
											<span className="flex-1 text-center text-xs text-[var(--ink-muted)]">
												1x tap
											</span>
										)}
										<button
											type="button"
											aria-label="Hapus slot"
											onClick={() =>
												setQuickPadDraft((prev) =>
													prev.filter((_, i) => i !== idx),
												)
											}
											className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
										>
											<Trash2 className="h-4 w-4" aria-hidden="true" />
										</button>
									</div>
								</div>
							);
						})}
					</div>
				</Card>
			)}

			<Modal
				open={modalOpen}
				onClose={() => setModalOpen(false)}
				title={
					editId ? "Ubah Produk Multi-Satuan" : "Tambah Produk Multi-Satuan"
				}
				subtitle="Tier 0 adalah satuan eceran terkecil; tier di atasnya otomatis dipecah saat stok eceran habis."
				size="landscape"
				footer={
					<>
						<Button variant="secondary" onClick={() => setModalOpen(false)}>
							Batal
						</Button>
						<Button
							variant="primary"
							disabled={busy || !name.trim() || !categoryId}
							onClick={() => void handleSaveProduct()}
						>
							{busy ? "Menyimpan..." : "Simpan Produk"}
						</Button>
					</>
				}
			>
				<div className="grid grid-cols-1 gap-5 md:grid-cols-12">
					<div className="space-y-3 md:col-span-5">
						<div>
							<FieldLabel htmlFor="p-name">Nama Produk</FieldLabel>
							<input
								id="p-name"
								value={name}
								onChange={(e) => setName(e.target.value)}
								className={inputClass}
							/>
						</div>
						<div className="grid grid-cols-2 gap-2.5">
							<div>
								<FieldLabel htmlFor="p-sku">Kode SKU</FieldLabel>
								<input
									id="p-sku"
									value={skuCode}
									onChange={(e) => setSkuCode(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
							<div>
								<FieldLabel htmlFor="p-barcode">Barcode (Opsional)</FieldLabel>
								<input
									id="p-barcode"
									value={barcode}
									onChange={(e) => setBarcode(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
						</div>
						<div className="grid grid-cols-2 gap-2.5">
							<div>
								<FieldLabel htmlFor="p-cat">Kategori</FieldLabel>
								<select
									id="p-cat"
									value={categoryId}
									onChange={(e) => setCategoryId(e.target.value)}
									className={inputClass}
								>
									{data.categories.map((c) => (
										<option key={c.id} value={c.id}>
											{c.name}
										</option>
									))}
								</select>
							</div>
							<div>
								<FieldLabel htmlFor="p-type">Jenis Barang</FieldLabel>
								<select
									id="p-type"
									value={productType}
									onChange={(e) =>
										setProductType(
											e.target.value as
												| "DISCRETE_MULTI_UOM"
												| "BULK_CURAH"
												| "DIGITAL",
										)
									}
									className={inputClass}
								>
									<option value="DISCRETE_MULTI_UOM">
										Eceran / Multi-Satuan
									</option>
									<option value="BULK_CURAH">Curah (Beras/Bensin/Telur)</option>
									<option value="DIGITAL">Digital / Pulsa / Token</option>
								</select>
							</div>
						</div>
						<div className="grid grid-cols-3 gap-2.5">
							<div>
								<FieldLabel htmlFor="p-base">Satuan Dasar</FieldLabel>
								<input
									id="p-base"
									value={baseUnitName}
									onChange={(e) => {
										setBaseUnitName(e.target.value);
										setUnitRows((prev) =>
											prev.map((r, i) =>
												i === 0 ? { ...r, unitName: e.target.value } : r,
											),
										);
									}}
									className={inputClass}
								/>
							</div>
							<div>
								<FieldLabel htmlFor="p-hpp">HPP / Dasar</FieldLabel>
								<input
									id="p-hpp"
									type="number"
									step={1}
									disabled={Boolean(editId)}
									value={hppPerBaseIdr}
									onChange={(e) => setHppPerBaseIdr(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
							<div>
								<FieldLabel htmlFor="p-min">Stok Min</FieldLabel>
								<input
									id="p-min"
									type="number"
									step="any"
									value={minStock}
									onChange={(e) => setMinStock(e.target.value)}
									className={`${inputClass} font-num`}
								/>
							</div>
						</div>
					</div>

					<div className="space-y-3 md:col-span-7">
						<div className="flex items-center justify-between">
							<h3 className="text-sm font-bold text-[var(--ink-primary)]">
								Tingkatan Satuan & Harga (Umum vs Langganan)
							</h3>
							<Button
								variant="secondary"
								size="sm"
								onClick={() =>
									setUnitRows((prev) => [
										...prev,
										{
											rowKey: crypto.randomUUID(),
											tierOrder: prev.length,
											unitName: "",
											conversionFactor: "10",
											initialPackQty: "0",
											priceRegularIdr: "0",
											priceMemberIdr: "",
											barcode: "",
										},
									])
								}
							>
								<Plus className="h-3.5 w-3.5" aria-hidden="true" />
								Tambah Tingkat
							</Button>
						</div>

						<div className="space-y-2">
							{unitRows.map((u, idx) => (
								<div
									key={u.rowKey}
									className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 sm:grid-cols-6"
								>
									<div>
										<span className="text-[11px] font-semibold text-[var(--ink-muted)]">
											Nama Tier {idx}
										</span>
										<input
											value={u.unitName}
											onChange={(e) =>
												setUnitRows((prev) =>
													prev.map((r, i) =>
														i === idx ? { ...r, unitName: e.target.value } : r,
													),
												)
											}
											placeholder="Bungkus/Slop"
											className={inputClass}
										/>
									</div>
									<div>
										<span className="text-[11px] font-semibold text-[var(--ink-muted)]">
											Isi ({baseUnitName})
										</span>
										<input
											type="number"
											step="any"
											disabled={idx === 0}
											value={idx === 0 ? "1" : u.conversionFactor}
											onChange={(e) =>
												setUnitRows((prev) =>
													prev.map((r, i) =>
														i === idx
															? { ...r, conversionFactor: e.target.value }
															: r,
													),
												)
											}
											className={`${inputClass} font-num`}
										/>
									</div>
									<div>
										<span className="text-[11px] font-semibold text-[var(--ink-muted)]">
											Harga Umum
										</span>
										<input
											type="number"
											step={1}
											value={u.priceRegularIdr}
											onChange={(e) =>
												setUnitRows((prev) =>
													prev.map((r, i) =>
														i === idx
															? { ...r, priceRegularIdr: e.target.value }
															: r,
													),
												)
											}
											className={`${inputClass} font-num`}
										/>
									</div>
									<div>
										<span className="text-[11px] font-semibold text-[var(--ink-muted)]">
											Langganan
										</span>
										<input
											type="number"
											step={1}
											value={u.priceMemberIdr}
											onChange={(e) =>
												setUnitRows((prev) =>
													prev.map((r, i) =>
														i === idx
															? { ...r, priceMemberIdr: e.target.value }
															: r,
													),
												)
											}
											placeholder="Opsional"
											className={`${inputClass} font-num`}
										/>
									</div>
									{!editId ? (
										<div>
											<span className="text-[11px] font-semibold text-[var(--ink-muted)]">
												Stok Awal
											</span>
											<input
												type="number"
												step="any"
												value={u.initialPackQty}
												onChange={(e) =>
													setUnitRows((prev) =>
														prev.map((r, i) =>
															i === idx
																? { ...r, initialPackQty: e.target.value }
																: r,
														),
													)
												}
												className={`${inputClass} font-num`}
											/>
										</div>
									) : (
										<div />
									)}
									<div className="flex items-end justify-end">
										{idx > 0 ? (
											<button
												type="button"
												onClick={() =>
													setUnitRows((prev) =>
														prev.filter((_, i) => i !== idx),
													)
												}
												className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--danger-text)]"
												aria-label="Hapus tier satuan"
											>
												<Trash2 className="h-4 w-4" aria-hidden="true" />
											</button>
										) : (
											<StatusBadge tone="neutral">Dasar</StatusBadge>
										)}
									</div>
								</div>
							))}
						</div>
					</div>
				</div>
			</Modal>

			<Modal
				open={Boolean(stockCardProduct)}
				onClose={() => setStockCardProduct(null)}
				title={`Kartu Stok & Jejak Auto-Break: ${stockCardProduct?.name ?? ""}`}
				size="landscape"
			>
				{loadingMoves ? (
					<LoadingPanel label="Memuat mutasi kartu stok..." />
				) : !movements || movements.length === 0 ? (
					<p className="text-sm text-[var(--ink-muted)]">
						Belum ada mutasi stok tercatat untuk produk ini.
					</p>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-[700px] border-collapse text-sm">
							<thead>
								<tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs text-[var(--ink-muted)]">
									<th className="px-3 py-2">Waktu</th>
									<th className="px-3 py-2">Jenis Mutasi</th>
									<th className="px-3 py-2 text-right">Perubahan Qty</th>
									<th className="px-3 py-2 text-right">Saldo Qty</th>
									<th className="px-3 py-2 text-right">Nilai HPP</th>
									<th className="px-3 py-2">Pelaku & Catatan</th>
								</tr>
							</thead>
							<tbody>
								{movements.map((m) => (
									<tr
										key={m.id}
										className="border-b border-[var(--border-default)]"
									>
										<td className="font-num px-3 py-2 text-xs">
											{formatDateTimeWib(m.occurredAt)}
										</td>
										<td className="px-3 py-2">
											<StatusBadge
												tone={
													m.movementType === "AUTO_BREAK"
														? "warn"
														: m.movementType === "RESTOCK"
															? "profit"
															: "neutral"
												}
											>
												{m.movementType}
											</StatusBadge>
										</td>
										<td className="font-num px-3 py-2 text-right font-semibold">
											{m.qtyDeltaDisplay} {stockCardProduct?.baseUnitName}
										</td>
										<td className="font-num px-3 py-2 text-right">
											{m.stockAfterDisplay} {stockCardProduct?.baseUnitName}
										</td>
										<td className="font-num px-3 py-2 text-right">
											{formatIdrString(m.totalCostIdr)}
										</td>
										<td className="px-3 py-2 text-xs text-[var(--ink-muted)]">
											<strong className="text-[var(--ink-primary)]">
												{m.actorName}
											</strong>{" "}
											| {m.notes}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</Modal>
		</div>
	);
}
