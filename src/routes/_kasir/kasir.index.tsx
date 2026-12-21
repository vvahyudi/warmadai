import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	CheckCircle2,
	LayoutGrid,
	Minus,
	Plus,
	Search,
	ShoppingCart,
	Trash2,
	UserPlus,
	X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { createUuid, formatIdrString } from "#/lib/format";
import {
	enqueueOfflineTx,
	loadCatalogSnapshotOffline,
	saveCatalogSnapshotOffline,
} from "#/lib/offline-db";
import { getCatalogBundleFn } from "#/server/fn/catalog.fn";
import { upsertCustomerFn } from "#/server/fn/finance.fn";
import { checkoutSaleFn, getActiveShiftFn } from "#/server/fn/pos.fn";

export const Route = createFileRoute("/_kasir/kasir/")({
	component: KasirPosPage,
});

interface CartItem {
	key: string;
	productId: string;
	productUnitId: string;
	productName: string;
	unitName: string;
	isBulkRupiah: boolean;
	qtyUnitMilli: bigint;
	unitPriceRegularIdr: bigint;
	unitPriceMemberIdr: bigint | null;
	customRupiahIdr?: bigint;
}

type CatalogBundle = Awaited<ReturnType<typeof getCatalogBundleFn>>;
type KasirTab = "QUICK_PAD" | "ALL" | (string & {});

const KASIR_VIEW_STORAGE_KEY = "warmadai_kasir_view";

function KasirPosPage() {
	const queryClient = useQueryClient();
	const searchInputRef = useRef<HTMLInputElement>(null);
	const [search, setSearch] = useState("");
	const [activeTab, setActiveTab] = useState<KasirTab>(() => {
		if (typeof window === "undefined") return "QUICK_PAD";
		const saved = window.localStorage.getItem(KASIR_VIEW_STORAGE_KEY);
		return saved === "ALL" || saved === "QUICK_PAD" ? saved : "QUICK_PAD";
	});
	const [pricingTier, setPricingTier] = useState<"REGULAR" | "MEMBER">(
		"REGULAR",
	);
	const [cart, setCart] = useState<CartItem[]>([]);
	const [paymentMethod, setPaymentMethod] = useState<
		"CASH" | "QRIS_TRANSFER" | "KASBON"
	>("CASH");
	const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
	const [cashReceivedInput, setCashReceivedInput] = useState<string>("");
	const [isCheckingOut, setIsCheckingOut] = useState(false);
	const [checkoutBanner, setCheckoutBanner] = useState<{
		tone: "profit" | "warn" | "danger";
		title: string;
		details: string[];
	} | null>(null);

	const [bulkModalProduct, setBulkModalProduct] = useState<
		CatalogBundle["products"][number] | null
	>(null);
	const [bulkNominalInput, setBulkNominalInput] = useState("10000");

	const [newCustomerOpen, setNewCustomerOpen] = useState(false);
	const [newCustName, setNewCustName] = useState("");
	const [newCustPhone, setNewCustPhone] = useState("");
	const [newCustSubscriber, setNewCustSubscriber] = useState(false);
	const [mobileCartOpen, setMobileCartOpen] = useState(false);

	const {
		data: catalog,
		isLoading,
		error,
		refetch,
	} = useQuery({
		queryKey: ["pos", "catalog"],
		queryFn: async () => {
			try {
				const fresh = await getCatalogBundleFn();
				await saveCatalogSnapshotOffline(fresh);
				return fresh;
			} catch (err) {
				const cached = await loadCatalogSnapshotOffline<CatalogBundle>();
				if (cached) return cached;
				throw err;
			}
		},
		staleTime: 30_000,
	});

	const { data: shiftData } = useQuery({
		queryKey: ["pos", "active-shift"],
		queryFn: () => getActiveShiftFn(),
		staleTime: 10_000,
	});

	const activeShift = shiftData?.activeShift;

	const activeProducts = useMemo(
		() => (catalog?.products ?? []).filter((p) => p.isActive),
		[catalog],
	);

	const productById = useMemo(
		() => new Map((catalog?.products ?? []).map((p) => [p.id, p])),
		[catalog],
	);

	const categoryNameById = useMemo(
		() => new Map((catalog?.categories ?? []).map((c) => [c.id, c.name])),
		[catalog],
	);

	const productCountByCategory = useMemo(() => {
		const counts = new Map<string, number>();
		for (const p of activeProducts) {
			if (!p.categoryId) continue;
			counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
		}
		return counts;
	}, [activeProducts]);

	const hasQuickPads = (catalog?.quickPads.length ?? 0) > 0;
	const effectiveTab: KasirTab =
		activeTab === "QUICK_PAD" && !hasQuickPads ? "ALL" : activeTab;
	const isSearching = search.trim().length > 0;

	const selectTab = (nextTab: KasirTab) => {
		setActiveTab(nextTab);
		if (search.trim().length > 0) {
			setSearch("");
		}
		if (
			typeof window !== "undefined" &&
			(nextTab === "QUICK_PAD" || nextTab === "ALL")
		) {
			window.localStorage.setItem(KASIR_VIEW_STORAGE_KEY, nextTab);
		}
	};

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) {
				return;
			}
			const target = event.target as HTMLElement | null;
			const tag = target?.tagName;
			if (
				tag === "INPUT" ||
				tag === "TEXTAREA" ||
				tag === "SELECT" ||
				target?.isContentEditable
			) {
				return;
			}
			event.preventDefault();
			searchInputRef.current?.focus();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const filteredProducts = useMemo(() => {
		const q = search.trim().toLowerCase();
		return activeProducts.filter((p) => {
			if (q) {
				const unitBarcodeMatch = p.units.some((u) =>
					(u.barcode ?? "").toLowerCase().includes(q),
				);
				const catName = (
					(p.categoryId ? categoryNameById.get(p.categoryId) : "") ?? ""
				).toLowerCase();
				return (
					p.name.toLowerCase().includes(q) ||
					p.skuCode.toLowerCase().includes(q) ||
					(p.barcode ?? "").toLowerCase().includes(q) ||
					unitBarcodeMatch ||
					catName.includes(q)
				);
			}
			if (effectiveTab === "ALL" || effectiveTab === "QUICK_PAD") {
				return true;
			}
			return p.categoryId === effectiveTab;
		});
	}, [activeProducts, categoryNameById, search, effectiveTab]);

	const cartUnitQtyMap = useMemo(() => {
		const map = new Map<string, bigint>();
		for (const item of cart) {
			if (!item.isBulkRupiah) {
				const k = `${item.productId}:${item.productUnitId}`;
				map.set(k, (map.get(k) ?? 0n) + item.qtyUnitMilli);
			}
		}
		return map;
	}, [cart]);

	const cartBulkPresetCountMap = useMemo(() => {
		const map = new Map<string, number>();
		for (const item of cart) {
			if (!item.isBulkRupiah || !item.customRupiahIdr) continue;
			const parts = item.key.split(":bulk:");
			const presetStr = parts[1];
			if (!presetStr) continue;
			const presetIdr = BigInt(presetStr);
			if (presetIdr > 0n) {
				const k = `${item.productId}:${presetStr}`;
				map.set(
					k,
					(map.get(k) ?? 0) + Number(item.customRupiahIdr / presetIdr),
				);
			}
		}
		return map;
	}, [cart]);

	const cartBulkCountMap = useMemo(() => {
		const map = new Map<string, number>();
		for (const item of cart) {
			if (item.isBulkRupiah) {
				map.set(item.productId, (map.get(item.productId) ?? 0) + 1);
			}
		}
		return map;
	}, [cart]);

	const addUnitToCart = (
		product: CatalogBundle["products"][number],
		unit: CatalogBundle["products"][number]["units"][number],
		qtyMilli = 1_000n,
	) => {
		const key = `${product.id}:${unit.id}:std`;
		setCart((prev) => {
			const idx = prev.findIndex((i) => i.key === key);
			if (idx >= 0) {
				const copy = [...prev];
				copy[idx] = {
					...copy[idx],
					qtyUnitMilli: copy[idx].qtyUnitMilli + qtyMilli,
				};
				return copy;
			}
			return [
				...prev,
				{
					key,
					productId: product.id,
					productUnitId: unit.id,
					productName: product.name,
					unitName: unit.unitName,
					isBulkRupiah: false,
					qtyUnitMilli: qtyMilli,
					unitPriceRegularIdr: BigInt(unit.priceRegularIdr),
					unitPriceMemberIdr: unit.priceMemberIdr
						? BigInt(unit.priceMemberIdr)
						: null,
				},
			];
		});
	};

	const addBulkRupiahToCart = (
		product: CatalogBundle["products"][number],
		rupiahIdr: bigint,
	) => {
		if (rupiahIdr <= 0n) return;
		const baseUnit =
			product.units.find((u) => u.tierOrder === 0) ?? product.units[0];
		if (!baseUnit) return;
		const key = `${product.id}:${baseUnit.id}:bulk:${rupiahIdr.toString()}`;
		setCart((prev) => {
			const idx = prev.findIndex((i) => i.key === key);
			if (idx >= 0) {
				const copy = [...prev];
				const nextRp = (copy[idx].customRupiahIdr ?? 0n) + rupiahIdr;
				copy[idx] = { ...copy[idx], customRupiahIdr: nextRp };
				return copy;
			}
			return [
				...prev,
				{
					key,
					productId: product.id,
					productUnitId: baseUnit.id,
					productName: product.name,
					unitName: `Curah (${product.baseUnitName})`,
					isBulkRupiah: true,
					qtyUnitMilli: 1_000n,
					unitPriceRegularIdr: BigInt(baseUnit.priceRegularIdr),
					unitPriceMemberIdr: baseUnit.priceMemberIdr
						? BigInt(baseUnit.priceMemberIdr)
						: null,
					customRupiahIdr: rupiahIdr,
				},
			];
		});
	};

	const handleQuickPadTap = (qp: CatalogBundle["quickPads"][number]) => {
		const product = productById.get(qp.productId);
		if (!product) return;
		if (qp.presetMode === "BULK_RUPIAH" && qp.presetRupiahIdr) {
			addBulkRupiahToCart(product, BigInt(qp.presetRupiahIdr));
			return;
		}
		const unit = product.units.find((u) => u.id === qp.productUnitId);
		if (!unit) return;
		addUnitToCart(product, unit, BigInt(qp.presetQtyMilli || "1000"));
	};

	const handleBarcodeEnter = () => {
		const q = search.trim();
		if (!q || !catalog) return;
		for (const p of catalog.products) {
			if (p.barcode === q) {
				const base = p.units.find((u) => u.tierOrder === 0) ?? p.units[0];
				if (base) {
					addUnitToCart(p, base);
					setSearch("");
					return;
				}
			}
			const matchedUnit = p.units.find((u) => u.barcode === q);
			if (matchedUnit) {
				addUnitToCart(p, matchedUnit);
				setSearch("");
				return;
			}
		}
	};

	const cartTotalIdr = useMemo(() => {
		return cart.reduce((sum, item) => {
			if (item.isBulkRupiah) {
				return sum + (item.customRupiahIdr ?? 0n);
			}
			const unitPrice =
				pricingTier === "MEMBER" && item.unitPriceMemberIdr !== null
					? item.unitPriceMemberIdr
					: item.unitPriceRegularIdr;
			return sum + (item.qtyUnitMilli * unitPrice) / 1_000n;
		}, 0n);
	}, [cart, pricingTier]);

	useEffect(() => {
		if (selectedCustomerId && catalog) {
			const cust = catalog.customers.find((c) => c.id === selectedCustomerId);
			if (cust?.isSubscriber) {
				setPricingTier("MEMBER");
			}
		}
	}, [selectedCustomerId, catalog]);

	const cashReceivedIdr = useMemo(() => {
		const cleaned = cashReceivedInput.replace(/[^0-9]/g, "");
		if (!cleaned) return cartTotalIdr;
		return BigInt(cleaned);
	}, [cashReceivedInput, cartTotalIdr]);

	const changeIdr =
		paymentMethod === "CASH" && cashReceivedIdr > cartTotalIdr
			? cashReceivedIdr - cartTotalIdr
			: 0n;

	const handleCheckout = async () => {
		if (cart.length === 0 || isCheckingOut) return;
		if (paymentMethod === "KASBON" && !selectedCustomerId) {
			setCheckoutBanner({
				tone: "danger",
				title: "Pilih nama pelanggan untuk transaksi Kasbon.",
				details: [],
			});
			return;
		}
		if (paymentMethod === "CASH" && cashReceivedIdr < cartTotalIdr) {
			setCheckoutBanner({
				tone: "danger",
				title: "Uang tunai diterima kurang dari total belanja.",
				details: [],
			});
			return;
		}

		const clientTxId = createUuid();
		const payload = {
			shiftId: activeShift?.id,
			customerId: selectedCustomerId || null,
			pricingTier,
			paymentMethod,
			cashAmountIdr: paymentMethod === "CASH" ? cartTotalIdr.toString() : "0",
			qrisAmountIdr:
				paymentMethod === "QRIS_TRANSFER" ? cartTotalIdr.toString() : "0",
			kasbonAmountIdr:
				paymentMethod === "KASBON" ? cartTotalIdr.toString() : "0",
			discountIdr: "0",
			cashReceivedIdr:
				paymentMethod === "CASH" ? cashReceivedIdr.toString() : "0",
			items: cart.map((item) => ({
				productId: item.productId,
				productUnitId: item.productUnitId,
				isBulkRupiah: item.isBulkRupiah,
				qtyUnitMilli: item.qtyUnitMilli.toString(),
				customRupiahIdr: item.customRupiahIdr?.toString(),
			})),
		};

		setIsCheckingOut(true);
		setCheckoutBanner(null);

		try {
			if (typeof navigator !== "undefined" && !navigator.onLine) {
				await enqueueOfflineTx({
					clientTxId,
					type: "SALE_CHECKOUT",
					occurredAt: new Date().toISOString(),
					payload,
				});
				setCheckoutBanner({
					tone: "warn",
					title: `Tersimpan offline (${formatIdrString(cartTotalIdr)}). Akan sinkron otomatis saat internet aktif.`,
					details:
						changeIdr > 0n
							? [`Kembalian tunai: ${formatIdrString(changeIdr)}`]
							: [],
				});
				setCart([]);
				setCashReceivedInput("");
				setMobileCartOpen(false);
				return;
			}

			const res = await checkoutSaleFn({
				data: { clientTxId, ...payload },
			});

			const details: string[] = [];
			if (BigInt(res.changeIdr) > 0n) {
				details.push(`Kembalian: ${formatIdrString(res.changeIdr)}`);
			}
			for (const msg of res.autoBreakMessages) {
				details.push(msg);
			}

			setCheckoutBanner({
				tone: "profit",
				title: `Transaksi ${res.receiptNo} selesai (${formatIdrString(res.totalIdr)})`,
				details,
			});
			setCart([]);
			setCashReceivedInput("");
			setMobileCartOpen(false);
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
		} catch (err) {
			const msg =
				err instanceof Error ? err.message : "Gagal memproses transaksi.";
			if (
				msg.toLowerCase().includes("fetch") ||
				msg.toLowerCase().includes("network")
			) {
				await enqueueOfflineTx({
					clientTxId,
					type: "SALE_CHECKOUT",
					occurredAt: new Date().toISOString(),
					payload,
				});
				setCheckoutBanner({
					tone: "warn",
					title: `Koneksi terputus. Transaksi ${formatIdrString(cartTotalIdr)} disimpan ke antrean offline.`,
					details: [],
				});
				setCart([]);
				setCashReceivedInput("");
			} else {
				setCheckoutBanner({
					tone: "danger",
					title: msg,
					details: [],
				});
			}
		} finally {
			setIsCheckingOut(false);
		}
	};

	const handleQuickAddCustomer = async () => {
		if (newCustName.trim().length < 2) return;
		const res = await upsertCustomerFn({
			data: {
				name: newCustName.trim(),
				phone: newCustPhone.trim(),
				isSubscriber: newCustSubscriber,
			},
		});
		await queryClient.invalidateQueries({ queryKey: ["pos", "catalog"] });
		setSelectedCustomerId(res.id);
		setNewCustName("");
		setNewCustPhone("");
		setNewCustSubscriber(false);
		setNewCustomerOpen(false);
	};

	if (isLoading) {
		return (
			<LoadingPanel label="Memuat katalog produk dan Quick-Pad kasir..." />
		);
	}

	if (error || !catalog) {
		return (
			<ErrorPanel
				message={
					error instanceof Error ? error.message : "Katalog tidak dapat dimuat."
				}
				onRetry={() => void refetch()}
			/>
		);
	}

	const renderCartPanel = (scope: "desktop" | "mobile") => (
		<div className="flex flex-col gap-3">
			<div className="flex items-center justify-between gap-2">
				<h2 className="text-base font-bold text-[var(--ink-primary)]">
					Keranjang ({cart.length})
				</h2>
				<fieldset
					className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
					aria-label="Tingkat harga"
				>
					<button
						type="button"
						onClick={() => setPricingTier("REGULAR")}
						aria-pressed={pricingTier === "REGULAR"}
						className={`min-h-9 rounded-md px-2.5 text-xs font-semibold ${
							pricingTier === "REGULAR"
								? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
								: "text-[var(--ink-muted)]"
						}`}
					>
						Umum
					</button>
					<button
						type="button"
						onClick={() => setPricingTier("MEMBER")}
						aria-pressed={pricingTier === "MEMBER"}
						className={`min-h-9 rounded-md px-2.5 text-xs font-semibold ${
							pricingTier === "MEMBER"
								? "bg-[var(--brand-primary)] text-white"
								: "text-[var(--ink-muted)]"
						}`}
					>
						Langganan
					</button>
				</fieldset>
			</div>

			{cart.length === 0 ? (
				<div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/40 px-4 py-8 text-center">
					<p className="text-sm font-semibold text-[var(--ink-primary)]">
						Keranjang masih kosong
					</p>
					<p className="mt-1 text-xs text-[var(--ink-muted)]">
						Ketuk tombol Quick-Pad atau pilih satuan produk di samping.
					</p>
				</div>
			) : (
				<ul className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
					{cart.map((item) => {
						const unitPrice =
							pricingTier === "MEMBER" && item.unitPriceMemberIdr !== null
								? item.unitPriceMemberIdr
								: item.unitPriceRegularIdr;
						const lineTotal = item.isBulkRupiah
							? (item.customRupiahIdr ?? 0n)
							: (item.qtyUnitMilli * unitPrice) / 1_000n;
						const qtyDisplay = item.isBulkRupiah
							? formatIdrString(item.customRupiahIdr ?? 0n)
							: `${Number(item.qtyUnitMilli) / 1000} ${item.unitName}`;

						return (
							<li
								key={item.key}
								className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
							>
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
										{item.productName}
									</p>
									<p className="font-num text-xs text-[var(--ink-muted)]">
										{qtyDisplay} | {formatIdrString(lineTotal)}
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-1">
									{!item.isBulkRupiah ? (
										<>
											<button
												type="button"
												aria-label={`Kurangi ${item.productName}`}
												onClick={() =>
													setCart((prev) =>
														prev
															.map((c) =>
																c.key === item.key
																	? {
																			...c,
																			qtyUnitMilli: c.qtyUnitMilli - 1_000n,
																		}
																	: c,
															)
															.filter((c) => c.qtyUnitMilli > 0n),
													)
												}
												className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
											>
												<Minus className="h-4 w-4" aria-hidden="true" />
											</button>
											<button
												type="button"
												aria-label={`Tambah ${item.productName}`}
												onClick={() =>
													setCart((prev) =>
														prev.map((c) =>
															c.key === item.key
																? {
																		...c,
																		qtyUnitMilli: c.qtyUnitMilli + 1_000n,
																	}
																: c,
														),
													)
												}
												className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
											>
												<Plus className="h-4 w-4" aria-hidden="true" />
											</button>
										</>
									) : null}
									<button
										type="button"
										aria-label={`Hapus ${item.productName} dari keranjang`}
										onClick={() =>
											setCart((prev) => prev.filter((c) => c.key !== item.key))
										}
										className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
									>
										<Trash2 className="h-4 w-4" aria-hidden="true" />
									</button>
								</div>
							</li>
						);
					})}
				</ul>
			)}

			<div className="border-t border-[var(--border-default)] pt-3">
				<div className="flex items-baseline justify-between">
					<span className="text-sm font-semibold text-[var(--ink-muted)]">
						Total Bayar
					</span>
					<span className="font-num text-2xl font-bold text-[var(--ink-primary)]">
						{formatIdrString(cartTotalIdr)}
					</span>
				</div>

				<fieldset
					className="mt-3 grid grid-cols-3 gap-1.5"
					aria-label="Metode pembayaran"
				>
					{(
						[
							{ id: "CASH", label: "Tunai" },
							{ id: "QRIS_TRANSFER", label: "QRIS" },
							{ id: "KASBON", label: "Kasbon" },
						] as const
					).map((m) => (
						<button
							key={m.id}
							type="button"
							aria-pressed={paymentMethod === m.id}
							onClick={() => setPaymentMethod(m.id)}
							className={`min-h-11 rounded-lg border text-sm font-bold ${
								paymentMethod === m.id
									? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
									: "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							}`}
						>
							{m.label}
						</button>
					))}
				</fieldset>

				{paymentMethod === "CASH" && cartTotalIdr > 0n ? (
					<div className="mt-3 space-y-2">
						<FieldLabel
							htmlFor={`${scope}-cash-received`}
							hint={`Kembalian: ${formatIdrString(changeIdr)}`}
						>
							Uang Diterima (Rp)
						</FieldLabel>
						<input
							id={`${scope}-cash-received`}
							type="number"
							inputMode="numeric"
							step={1}
							min={0}
							placeholder={cartTotalIdr.toString()}
							value={cashReceivedInput}
							onChange={(e) => setCashReceivedInput(e.target.value)}
							className={`${inputClass} font-num text-base font-bold`}
						/>
						<div className="grid grid-cols-3 gap-1.5">
							{[
								{ label: "Uang Pas", val: cartTotalIdr },
								{ label: "Rp 10rb", val: 10_000n },
								{ label: "Rp 20rb", val: 20_000n },
								{ label: "Rp 50rb", val: 50_000n },
								{ label: "Rp 100rb", val: 100_000n },
								{ label: "Reset", val: 0n },
							].map((chip) => (
								<button
									key={chip.label}
									type="button"
									onClick={() =>
										setCashReceivedInput(
											chip.val === 0n ? "" : chip.val.toString(),
										)
									}
									className="font-num min-h-10 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
								>
									{chip.label}
								</button>
							))}
						</div>
					</div>
				) : null}

				{paymentMethod === "KASBON" ? (
					<div className="mt-3 space-y-2">
						<div className="flex items-center justify-between">
							<label
								htmlFor={`${scope}-kasbon-customer`}
								className="text-sm font-semibold text-[var(--ink-primary)]"
							>
								Nama Pelanggan Kasbon
							</label>
							<button
								type="button"
								onClick={() => setNewCustomerOpen(true)}
								className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[var(--brand-primary-text)] hover:bg-[var(--brand-tint)]"
							>
								<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
								Baru
							</button>
						</div>
						<select
							id={`${scope}-kasbon-customer`}
							value={selectedCustomerId}
							onChange={(e) => setSelectedCustomerId(e.target.value)}
							className={inputClass}
						>
							<option value="">-- Pilih pelanggan --</option>
							{catalog.customers.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name} {c.isSubscriber ? "(Langganan)" : ""} | Utang:{" "}
									{formatIdrString(c.outstandingDebtIdr)}
								</option>
							))}
						</select>
					</div>
				) : null}

				<Button
					variant="accent"
					size="lg"
					className="mt-4 w-full"
					disabled={cart.length === 0 || isCheckingOut || !activeShift}
					onClick={() => void handleCheckout()}
				>
					{!activeShift
						? "Buka Shift Dulu untuk Checkout"
						: isCheckingOut
							? "Menyimpan Transaksi..."
							: `Selesaikan ${paymentMethod === "CASH" ? "Tunai" : paymentMethod === "QRIS_TRANSFER" ? "QRIS" : "Kasbon"}`}
				</Button>
			</div>
		</div>
	);

	return (
		<div className="space-y-4">
			{!activeShift ? (
				<div className="flex flex-col items-start justify-between gap-3 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] p-4 sm:flex-row sm:items-center">
					<div>
						<p className="text-sm font-bold text-[var(--warn-text)]">
							Sesi shift belum dibuka
						</p>
						<p className="text-sm text-[var(--ink-primary)]">
							Buka shift dengan hitung kas awal laci terlebih dahulu agar
							seluruh transaksi 24 jam tercatat rapi.
						</p>
					</div>
					<Link
						to="/kasir/shift"
						className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-primary)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--brand-primary-hover)]"
					>
						Buka Shift Sekarang
					</Link>
				</div>
			) : null}

			{checkoutBanner ? (
				<output
					className={`block rounded-[10px] border p-3.5 ${
						checkoutBanner.tone === "profit"
							? "border-[var(--accent-profit)] bg-[var(--accent-tint)] text-[var(--accent-profit-text)]"
							: checkoutBanner.tone === "warn"
								? "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn-text)]"
								: "border-[var(--brand-primary)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
					}`}
				>
					<div className="flex items-start justify-between gap-2">
						<div className="flex items-start gap-2">
							<CheckCircle2
								className="mt-0.5 h-5 w-5 shrink-0"
								aria-hidden="true"
							/>
							<div>
								<p className="text-sm font-bold">{checkoutBanner.title}</p>
								{checkoutBanner.details.map((d) => (
									<p
										key={d}
										className="mt-0.5 text-xs font-medium text-[var(--ink-primary)]"
									>
										{d}
									</p>
								))}
							</div>
						</div>
						<button
							type="button"
							onClick={() => setCheckoutBanner(null)}
							className="text-xs font-bold underline"
						>
							Tutup
						</button>
					</div>
				</output>
			) : null}

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
				<section className="min-w-0 space-y-3 lg:col-span-8">
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h1 className="text-lg font-bold text-[var(--ink-primary)]">
							Kasir Penjualan
						</h1>
						<span className="text-xs text-[var(--ink-muted)]">
							Ketik cari barang kapan saja atau pindah tab Quick-Pad &amp;
							Kategori
						</span>
					</div>

					<div className="space-y-2.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
						<div className="relative">
							<Search
								className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
								aria-hidden="true"
							/>
							<label htmlFor="pos-search" className="sr-only">
								Cari produk, SKU, kategori, atau scan barcode
							</label>
							<input
								ref={searchInputRef}
								id="pos-search"
								type="text"
								value={search}
								onChange={(e) => setSearch(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										handleBarcodeEnter();
									} else if (e.key === "Escape" && search) {
										e.preventDefault();
										setSearch("");
									}
								}}
								placeholder="Cari barang, SKU, atau barcode..."
								className={`${inputClass} pl-9 ${search ? "pr-12" : ""}`}
							/>
							{search ? (
								<button
									type="button"
									onClick={() => {
										setSearch("");
										searchInputRef.current?.focus();
									}}
									aria-label="Hapus pencarian"
									className="absolute top-1/2 right-1 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
								>
									<X className="h-4 w-4" aria-hidden="true" />
								</button>
							) : null}
						</div>

						<fieldset
							aria-label="Pilih tampilan barang"
							className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
						>
							<button
								type="button"
								onClick={() => selectTab("QUICK_PAD")}
								aria-pressed={!isSearching && effectiveTab === "QUICK_PAD"}
								className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
									!isSearching && effectiveTab === "QUICK_PAD"
										? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
										: "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--brand-primary)]"
								}`}
							>
								<LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
								<span>Quick-Pad ({catalog.quickPads.length})</span>
							</button>

							<button
								type="button"
								onClick={() => selectTab("ALL")}
								aria-pressed={!isSearching && effectiveTab === "ALL"}
								className={`inline-flex min-h-11 shrink-0 items-center rounded-lg border px-3 text-xs font-semibold transition-colors ${
									!isSearching && effectiveTab === "ALL"
										? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
										: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
								}`}
							>
								Semua ({activeProducts.length})
							</button>

							{catalog.categories.map((cat) => {
								const count = productCountByCategory.get(cat.id) ?? 0;
								return (
									<button
										key={cat.id}
										type="button"
										onClick={() => selectTab(cat.id)}
										aria-pressed={!isSearching && effectiveTab === cat.id}
										className={`inline-flex min-h-11 shrink-0 items-center rounded-lg border px-3 text-xs font-semibold transition-colors ${
											!isSearching && effectiveTab === cat.id
												? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
												: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
										}`}
									>
										{cat.name} ({count})
									</button>
								);
							})}
						</fieldset>
					</div>

					{!isSearching && effectiveTab === "QUICK_PAD" ? (
						<div className="space-y-2.5">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<p className="text-xs font-semibold text-[var(--ink-muted)]">
									Quick-Pad 1-Tap: ketuk langsung masuk keranjang
								</p>
								<button
									type="button"
									onClick={() => selectTab("ALL")}
									className="min-h-9 rounded-md px-2 text-xs font-bold text-[var(--brand-primary-text)] hover:bg-[var(--brand-tint)]"
								>
									Lihat semua barang ({activeProducts.length})
								</button>
							</div>

							{catalog.quickPads.length === 0 ? (
								<EmptyPanel
									title="Quick-Pad belum diatur"
									description="Atur hingga 30 produk paling laris dari Mode Juragan > Katalog agar kasir bisa 1-tap checkout."
									action={
										<Button
											variant="secondary"
											size="sm"
											onClick={() => selectTab("ALL")}
										>
											Buka Semua Barang
										</Button>
									}
								/>
							) : (
								<div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
									{catalog.quickPads.map((qp) => {
										const prod = productById.get(qp.productId);
										const unit = prod?.units.find(
											(u) => u.id === qp.productUnitId,
										);
										const displayPrice =
											qp.presetMode === "BULK_RUPIAH" && qp.presetRupiahIdr
												? formatIdrString(qp.presetRupiahIdr)
												: unit
													? formatIdrString(
															pricingTier === "MEMBER" && unit.priceMemberIdr
																? unit.priceMemberIdr
																: unit.priceRegularIdr,
														)
													: "-";
										const inCartUnits =
											qp.presetMode === "BULK_RUPIAH" && qp.presetRupiahIdr
												? (cartBulkPresetCountMap.get(
														`${qp.productId}:${qp.presetRupiahIdr}`,
													) ?? 0)
												: Number(
														cartUnitQtyMap.get(
															`${qp.productId}:${qp.productUnitId}`,
														) ?? 0n,
													) / 1000;

										return (
											<button
												key={qp.id}
												type="button"
												onClick={() => handleQuickPadTap(qp)}
												className="flex min-h-20 flex-col justify-between rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)]/40 active:scale-[0.98]"
											>
												<div className="flex items-start justify-between gap-1.5">
													<span className="line-clamp-2 text-sm font-bold leading-snug text-[var(--ink-primary)]">
														{qp.label}
													</span>
													{inCartUnits > 0 ? (
														<span className="font-num shrink-0 rounded-md bg-[var(--accent-profit)] px-1.5 py-0.5 text-[11px] font-bold text-white">
															x{inCartUnits}
														</span>
													) : null}
												</div>
												<div className="mt-1.5 flex items-baseline justify-between gap-1">
													<span className="font-num text-sm font-bold text-[var(--brand-primary-text)]">
														{displayPrice}
													</span>
													{prod?.isLowStock ? (
														<span className="text-[11px] font-semibold text-[var(--warn-text)]">
															Tipis
														</span>
													) : null}
												</div>
											</button>
										);
									})}
								</div>
							)}
						</div>
					) : (
						<div className="space-y-2.5">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<p className="text-xs font-semibold text-[var(--ink-muted)]">
									{isSearching
										? `Hasil pencarian "${search.trim()}" dari seluruh katalog (${filteredProducts.length} barang)`
										: effectiveTab === "ALL"
											? `Menampilkan semua barang (${filteredProducts.length})`
											: `Kategori ${categoryNameById.get(effectiveTab) ?? ""} (${filteredProducts.length} barang)`}
								</p>
								{isSearching ? (
									<button
										type="button"
										onClick={() => {
											setSearch("");
											searchInputRef.current?.focus();
										}}
										className="min-h-9 rounded-md px-2 text-xs font-bold text-[var(--brand-primary-text)] hover:bg-[var(--brand-tint)]"
									>
										Reset pencarian
									</button>
								) : hasQuickPads ? (
									<button
										type="button"
										onClick={() => selectTab("QUICK_PAD")}
										className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-bold text-[var(--brand-primary-text)] hover:bg-[var(--brand-tint)]"
									>
										<LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
										Ke Quick-Pad
									</button>
								) : null}
							</div>

							{filteredProducts.length === 0 ? (
								<EmptyPanel
									title={
										isSearching
											? `Barang "${search.trim()}" tidak ditemukan`
											: "Belum ada barang di kategori ini"
									}
									description={
										isSearching
											? "Periksa ejaan nama barang, SKU, atau kode barcode lalu coba lagi."
											: "Pilih kategori lain atau buka semua barang untuk melanjutkan transaksi."
									}
									action={
										<Button
											variant="secondary"
											size="sm"
											onClick={() => {
												setSearch("");
												selectTab("ALL");
											}}
										>
											{isSearching
												? "Hapus Pencarian"
												: "Tampilkan Semua Barang"}
										</Button>
									}
								/>
							) : (
								<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
									{filteredProducts.map((product) => {
										const bulkInCart = cartBulkCountMap.get(product.id) ?? 0;
										return (
											<div
												key={product.id}
												className="flex flex-col justify-between gap-2.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3"
											>
												<div className="flex items-start justify-between gap-2">
													<div className="min-w-0">
														<p className="font-bold text-[var(--ink-primary)]">
															{product.name}
														</p>
														<p className="font-num text-xs text-[var(--ink-muted)]">
															Stok: {product.tierBreakdownText} (
															{product.stockQtyDisplay})
														</p>
													</div>
													{product.isLowStock ? (
														<StatusBadge tone="warn">Menipis</StatusBadge>
													) : null}
												</div>

												<div className="flex flex-wrap gap-1.5">
													{product.units
														.filter((u) => u.isSellable)
														.map((u) => {
															const price =
																pricingTier === "MEMBER" && u.priceMemberIdr
																	? u.priceMemberIdr
																	: u.priceRegularIdr;
															const qtyInCart =
																Number(
																	cartUnitQtyMap.get(`${product.id}:${u.id}`) ??
																		0n,
																) / 1000;
															return (
																<button
																	key={u.id}
																	type="button"
																	onClick={() => addUnitToCart(product, u)}
																	className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)]/40"
																>
																	<span>+ {u.unitName}</span>
																	<span className="font-num text-[var(--brand-primary-text)]">
																		{formatIdrString(price)}
																	</span>
																	{qtyInCart > 0 ? (
																		<span className="font-num rounded bg-[var(--accent-profit)] px-1.5 py-0.5 text-[11px] font-bold text-white">
																			x{qtyInCart}
																		</span>
																	) : null}
																</button>
															);
														})}

													{product.productType === "BULK_CURAH" ? (
														<button
															type="button"
															onClick={() => {
																setBulkModalProduct(product);
																setBulkNominalInput("10000");
															}}
															className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--accent-profit)] bg-[var(--accent-tint)] px-2.5 py-1.5 text-xs font-bold text-[var(--accent-profit-text)]"
														>
															<span>Curah Rp</span>
															{bulkInCart > 0 ? (
																<span className="font-num rounded bg-[var(--accent-profit)] px-1.5 py-0.5 text-[11px] font-bold text-white">
																	x{bulkInCart}
																</span>
															) : null}
														</button>
													) : null}
												</div>
											</div>
										);
									})}
								</div>
							)}
						</div>
					)}
				</section>

				<aside className="hidden lg:col-span-4 lg:block">
					<Card className="sticky top-20">{renderCartPanel("desktop")}</Card>
				</aside>
			</div>

			{cart.length > 0 ? (
				<div className="fixed inset-x-3 bottom-18 z-20 lg:hidden">
					<button
						type="button"
						onClick={() => setMobileCartOpen(true)}
						className="flex min-h-14 w-full items-center justify-between rounded-xl bg-[var(--accent-profit)] px-4 py-3 text-white shadow-lg"
					>
						<span className="flex items-center gap-2 text-sm font-bold">
							<ShoppingCart className="h-5 w-5" aria-hidden="true" />
							{cart.length} item di keranjang
						</span>
						<span className="font-num text-base font-bold">
							{formatIdrString(cartTotalIdr)}
						</span>
					</button>
				</div>
			) : null}

			<Modal
				open={mobileCartOpen}
				onClose={() => setMobileCartOpen(false)}
				title="Selesaikan Belanja"
				size="md"
			>
				{renderCartPanel("mobile")}
			</Modal>

			<Modal
				open={Boolean(bulkModalProduct)}
				onClose={() => setBulkModalProduct(null)}
				title={`Penjualan Curah: ${bulkModalProduct?.name ?? ""}`}
				subtitle="Masukkan nominal Rupiah yang dibeli pelanggan, sistem menghitung berat/liter dan HPP otomatis."
				footer={
					<>
						<Button
							variant="secondary"
							onClick={() => setBulkModalProduct(null)}
						>
							Batal
						</Button>
						<Button
							variant="accent"
							onClick={() => {
								if (!bulkModalProduct) return;
								const cleaned = bulkNominalInput.replace(/[^0-9]/g, "");
								if (cleaned && BigInt(cleaned) > 0n) {
									addBulkRupiahToCart(bulkModalProduct, BigInt(cleaned));
								}
								setBulkModalProduct(null);
							}}
						>
							Tambah ke Keranjang
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<FieldLabel htmlFor="bulk-nominal">Nominal Beli (Rp)</FieldLabel>
					<input
						id="bulk-nominal"
						type="number"
						step={1}
						min={500}
						value={bulkNominalInput}
						onChange={(e) => setBulkNominalInput(e.target.value)}
						className={`${inputClass} font-num text-lg font-bold`}
					/>
					<div className="grid grid-cols-4 gap-2">
						{["5000", "10000", "15000", "20000"].map((v) => (
							<button
								key={v}
								type="button"
								onClick={() => setBulkNominalInput(v)}
								className="font-num min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-bold text-[var(--ink-primary)]"
							>
								{formatIdrString(v)}
							</button>
						))}
					</div>
				</div>
			</Modal>

			<Modal
				open={newCustomerOpen}
				onClose={() => setNewCustomerOpen(false)}
				title="Tambah Pelanggan Baru"
				footer={
					<>
						<Button
							variant="secondary"
							onClick={() => setNewCustomerOpen(false)}
						>
							Batal
						</Button>
						<Button
							variant="primary"
							onClick={() => void handleQuickAddCustomer()}
						>
							Simpan Pelanggan
						</Button>
					</>
				}
			>
				<div className="space-y-3">
					<div>
						<FieldLabel htmlFor="new-cust-name">Nama Pelanggan</FieldLabel>
						<input
							id="new-cust-name"
							value={newCustName}
							onChange={(e) => setNewCustName(e.target.value)}
							placeholder="Nama pelanggan atau warung"
							className={inputClass}
						/>
					</div>
					<div>
						<FieldLabel htmlFor="new-cust-phone">No. HP (Opsional)</FieldLabel>
						<input
							id="new-cust-phone"
							value={newCustPhone}
							onChange={(e) => setNewCustPhone(e.target.value)}
							placeholder="08..."
							className={inputClass}
						/>
					</div>
					<label className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-[var(--ink-primary)]">
						<input
							type="checkbox"
							checked={newCustSubscriber}
							onChange={(e) => setNewCustSubscriber(e.target.checked)}
							className="h-5 w-5"
						/>
						Dapat Harga Langganan
					</label>
				</div>
			</Modal>
		</div>
	);
}
