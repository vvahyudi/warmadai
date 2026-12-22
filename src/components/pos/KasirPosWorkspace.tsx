import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogClose,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { Button as UiButton } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import {
	createDialogController,
	Dialog,
	DialogBackdrop,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
	Drawer,
	DrawerBackdrop,
	DrawerClose,
	DrawerContent,
	DrawerDescription,
	DrawerTitle,
	DrawerTrigger,
} from "@ui-sdk/react/drawer";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input, InputClear, InputGroup } from "@ui-sdk/react/input";
import {
	SegmentedControl,
	SegmentedControlIndicator,
	SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
	Select,
	SelectContent,
	SelectEmpty,
	SelectInput,
	SelectItem,
	SelectItemIndicator,
	SelectList,
	SelectTrigger,
	SelectValue,
} from "@ui-sdk/react/select";
import {
	Tabs,
	TabsList,
	TabsPanel,
	TabsTab,
	TabsTabIcon,
} from "@ui-sdk/react/tabs";
import {
	AlertTriangle,
	Check,
	CheckCircle2,
	ChevronDown,
	LayoutGrid,
	Minus,
	Plus,
	QrCode,
	Scale,
	Search,
	ShoppingCart,
	Trash2,
	UserPlus,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { cn, EmptyPanel, StatusBadge } from "#/components/ui";
import { formatIdrString } from "#/lib/format";

export interface KasirProductUnit {
	id: string;
	unitName: string;
	tierOrder: number;
	isSellable: boolean;
	barcode?: string | null;
	priceRegularIdr: string;
	priceMemberIdr: string | null;
}

export interface KasirProduct {
	id: string;
	name: string;
	skuCode: string;
	barcode?: string | null;
	categoryId: string | null;
	productType: string;
	baseUnitName: string;
	isActive: boolean;
	isLowStock: boolean;
	tierBreakdownText: string;
	stockQtyDisplay: string;
	units: KasirProductUnit[];
}

export interface KasirCategory {
	id: string;
	name: string;
}

export interface KasirQuickPad {
	id: string;
	label: string;
	productId: string;
	productUnitId: string;
	presetMode: string;
	presetQtyMilli: string;
	presetRupiahIdr: string | null;
}

export interface KasirCustomer {
	id: string;
	name: string;
	phone?: string | null;
	isSubscriber: boolean;
	outstandingDebtIdr: string;
}

export interface KasirCatalogBundle {
	categories: KasirCategory[];
	products: KasirProduct[];
	quickPads: KasirQuickPad[];
	customers: KasirCustomer[];
}

export interface KasirActiveShift {
	id: string;
	shiftLabel: string;
	keeperName: string;
}

export interface KasirCheckoutPayload {
	shiftId?: string;
	customerId: string | null;
	pricingTier: "REGULAR" | "MEMBER";
	paymentMethod: "CASH" | "QRIS_TRANSFER" | "KASBON";
	cashAmountIdr: string;
	qrisAmountIdr: string;
	kasbonAmountIdr: string;
	discountIdr: string;
	cashReceivedIdr: string;
	items: Array<{
		productId: string;
		productUnitId: string;
		isBulkRupiah: boolean;
		qtyUnitMilli: string;
		customRupiahIdr?: string;
	}>;
}

export type KasirCheckoutResult =
	| {
			status: "online";
			receiptNo: string;
			totalIdr: string;
			changeIdr: string;
			autoBreakMessages: string[];
	  }
	| {
			status: "offline";
			totalIdr: string;
			changeIdr: string;
			offlineReason: "offline" | "network";
	  };

export interface KasirCreateCustomerInput {
	name: string;
	phone: string;
	isSubscriber: boolean;
}

export interface KasirPosWorkspaceProps {
	catalog: KasirCatalogBundle;
	activeShift: KasirActiveShift | null | undefined;
	openShiftAction?: ReactNode;
	onCheckout: (payload: KasirCheckoutPayload) => Promise<KasirCheckoutResult>;
	onCreateCustomer: (
		input: KasirCreateCustomerInput,
	) => Promise<{ id: string }>;
}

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

type KasirTab = "QUICK_PAD" | "ALL" | (string & {});

const KASIR_VIEW_STORAGE_KEY = "warmadai_kasir_view";

const BULK_PRESETS = [
	{ value: "5000", label: "Nominal Rp 5.000", short: "Rp 5.000" },
	{ value: "10000", label: "Nominal Rp 10.000", short: "Rp 10.000" },
	{ value: "15000", label: "Nominal Rp 15.000", short: "Rp 15.000" },
	{ value: "20000", label: "Nominal Rp 20.000", short: "Rp 20.000" },
] as const;

const PAYMENT_OPTIONS = [
	{ value: "CASH", label: "Tunai" },
	{ value: "QRIS_TRANSFER", label: "QRIS" },
	{ value: "KASBON", label: "Kasbon" },
] as const;

function formatBulkEstimate(
	nominalStr: string,
	product: KasirProduct | undefined,
	pricingTier: "REGULAR" | "MEMBER",
): string | null {
	if (!product) return null;
	const cleaned = nominalStr.replace(/[^0-9]/g, "");
	if (!cleaned) return null;
	const nominal = Number(cleaned);
	if (!Number.isFinite(nominal) || nominal <= 0) return null;
	const baseUnit =
		product.units.find((u) => u.tierOrder === 0) ?? product.units[0];
	if (!baseUnit) return null;
	const rawPrice =
		pricingTier === "MEMBER" && baseUnit.priceMemberIdr
			? baseUnit.priceMemberIdr
			: baseUnit.priceRegularIdr;
	const unitPrice = Number(rawPrice);
	if (!Number.isFinite(unitPrice) || unitPrice <= 0) return null;
	const qty = nominal / unitPrice;
	const formattedQty = new Intl.NumberFormat("id-ID", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 3,
	}).format(qty);
	return `Perkiraan takaran: ${formattedQty} ${product.baseUnitName} (tarif ${formatIdrString(rawPrice)}/${product.baseUnitName})`;
}

export function KasirPosWorkspace({
	catalog,
	activeShift,
	openShiftAction,
	onCheckout,
	onCreateCustomer,
}: KasirPosWorkspaceProps) {
	const searchInputRef = useRef<HTMLInputElement>(null);
	const [bulkDialog] = useState(() => createDialogController<KasirProduct>());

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

	const [bulkNominalInput, setBulkNominalInput] = useState("10000");

	const [newCustomerOpen, setNewCustomerOpen] = useState(false);
	const [newCustName, setNewCustName] = useState("");
	const [newCustPhone, setNewCustPhone] = useState("");
	const [newCustSubscriber, setNewCustSubscriber] = useState(false);
	const [newCustError, setNewCustError] = useState<string | null>(null);
	const [isSavingCustomer, setIsSavingCustomer] = useState(false);

	const [mobileCartOpen, setMobileCartOpen] = useState(false);

	const activeProducts = useMemo(
		() => catalog.products.filter((p) => p.isActive),
		[catalog.products],
	);

	const productById = useMemo(
		() => new Map(catalog.products.map((p) => [p.id, p])),
		[catalog.products],
	);

	const categoryNameById = useMemo(
		() => new Map(catalog.categories.map((c) => [c.id, c.name])),
		[catalog.categories],
	);

	const productCountByCategory = useMemo(() => {
		const counts = new Map<string, number>();
		for (const p of activeProducts) {
			if (!p.categoryId) continue;
			counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
		}
		return counts;
	}, [activeProducts]);

	const customerSelectItems = useMemo(
		() =>
			catalog.customers.map((c) => ({
				value: c.id,
				label: c.name,
			})),
		[catalog.customers],
	);

	const selectedCustomer = useMemo(
		() => catalog.customers.find((c) => c.id === selectedCustomerId) ?? null,
		[catalog.customers, selectedCustomerId],
	);

	const hasQuickPads = catalog.quickPads.length > 0;
	const validTabIds = useMemo(() => {
		const ids = new Set<string>([
			"ALL",
			...catalog.categories.map((c) => c.id),
		]);
		if (hasQuickPads) ids.add("QUICK_PAD");
		return ids;
	}, [catalog.categories, hasQuickPads]);

	const effectiveTab: KasirTab = validTabIds.has(activeTab)
		? activeTab
		: hasQuickPads
			? "QUICK_PAD"
			: "ALL";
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
		product: KasirProduct,
		unit: KasirProductUnit,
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

	const addBulkRupiahToCart = (product: KasirProduct, rupiahIdr: bigint) => {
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

	const handleQuickPadTap = (qp: KasirQuickPad) => {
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
		if (!q) return;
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
		if (selectedCustomer?.isSubscriber) {
			setPricingTier("MEMBER");
		}
	}, [selectedCustomer]);

	const cashReceivedIdr = useMemo(() => {
		const cleaned = cashReceivedInput.replace(/[^0-9]/g, "");
		if (!cleaned) return cartTotalIdr;
		return BigInt(cleaned);
	}, [cashReceivedInput, cartTotalIdr]);

	const cashShortfallIdr =
		paymentMethod === "CASH" &&
		cashReceivedInput.trim().length > 0 &&
		cashReceivedIdr < cartTotalIdr
			? cartTotalIdr - cashReceivedIdr
			: 0n;

	const changeIdr =
		paymentMethod === "CASH" && cashReceivedIdr > cartTotalIdr
			? cashReceivedIdr - cartTotalIdr
			: 0n;

	const clearCart = () => {
		setCart([]);
		setCashReceivedInput("");
		setMobileCartOpen(false);
	};

	const handleCheckout = async () => {
		if (cart.length === 0 || isCheckingOut || !activeShift) return;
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

		const payload: KasirCheckoutPayload = {
			shiftId: activeShift.id,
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
			const res = await onCheckout(payload);
			if (res.status === "offline") {
				const details =
					BigInt(res.changeIdr) > 0n
						? [`Kembalian tunai: ${formatIdrString(res.changeIdr)}`]
						: [];
				setCheckoutBanner({
					tone: "warn",
					title:
						res.offlineReason === "network"
							? `Koneksi terputus. Transaksi ${formatIdrString(res.totalIdr)} disimpan ke antrean offline.`
							: `Tersimpan offline (${formatIdrString(res.totalIdr)}). Akan sinkron otomatis saat internet aktif.`,
					details,
				});
			} else {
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
			}
			clearCart();
		} catch (err) {
			setCheckoutBanner({
				tone: "danger",
				title:
					err instanceof Error ? err.message : "Gagal memproses transaksi.",
				details: [],
			});
		} finally {
			setIsCheckingOut(false);
		}
	};

	const handleQuickAddCustomer = async () => {
		const trimmedName = newCustName.trim();
		if (trimmedName.length < 2) {
			setNewCustError("Nama pelanggan minimal 2 huruf.");
			return;
		}
		setNewCustError(null);
		setIsSavingCustomer(true);
		try {
			const res = await onCreateCustomer({
				name: trimmedName,
				phone: newCustPhone.trim(),
				isSubscriber: newCustSubscriber,
			});
			setSelectedCustomerId(res.id);
			if (newCustSubscriber) {
				setPricingTier("MEMBER");
			}
			setNewCustName("");
			setNewCustPhone("");
			setNewCustSubscriber(false);
			setNewCustomerOpen(false);
		} catch (err) {
			setNewCustError(
				err instanceof Error ? err.message : "Gagal menyimpan pelanggan.",
			);
		} finally {
			setIsSavingCustomer(false);
		}
	};

	const paymentLabel =
		paymentMethod === "CASH"
			? "Tunai"
			: paymentMethod === "QRIS_TRANSFER"
				? "QRIS"
				: "Kasbon";

	const checkoutConfirmText = `Menyimpan transaksi penjualan ${paymentLabel} senilai ${formatIdrString(cartTotalIdr)} ke buku kas dan memotong stok`;

	const renderProductCatalogGrid = () => {
		if (filteredProducts.length === 0) {
			return (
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
						<UiButton
							type="button"
							onClick={() => {
								setSearch("");
								selectTab("ALL");
							}}
							className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
						>
							{isSearching ? "Bersihkan Pencarian" : "Tampilkan Semua Barang"}
						</UiButton>
					}
				/>
			);
		}

		return (
			<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
				{filteredProducts.map((product) => {
					const bulkInCart = cartBulkCountMap.get(product.id) ?? 0;
					const categoryLabel = product.categoryId
						? categoryNameById.get(product.categoryId)
						: null;
					return (
						<article
							key={product.id}
							className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[var(--border-default)] [background:var(--pastel-card)] p-3.5 shadow-[var(--shadow-soft)]"
						>
							<div className="flex items-start justify-between gap-2">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-1.5">
										<h3 className="text-sm font-bold leading-snug text-[var(--ink-primary)]">
											{product.name}
										</h3>
										{categoryLabel &&
										(isSearching || effectiveTab === "ALL") ? (
											<span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
												{categoryLabel}
											</span>
										) : null}
									</div>
									<p className="font-num mt-0.5 text-xs text-[var(--ink-muted)]">
										Stok: {product.tierBreakdownText} ({product.stockQtyDisplay}
										)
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
												cartUnitQtyMap.get(`${product.id}:${u.id}`) ?? 0n,
											) / 1000;
										return (
											<UiButton
												key={u.id}
												type="button"
												onClick={() => addUnitToCart(product, u)}
												className={cn(
													"inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors active:scale-[0.98]",
													qtyInCart > 0
														? "border-[var(--accent-profit)] [background:var(--pastel-mint-wash)] text-[var(--ink-primary)]"
														: "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--brand-primary)] hover:[background:var(--pastel-rose-wash)]",
												)}
											>
												<span className="sr-only">{product.name} </span>
												<span>+ {u.unitName}</span>{" "}
												<span className="font-num font-bold text-[var(--brand-primary-text)]">
													{formatIdrString(price)}
												</span>
												{qtyInCart > 0 ? (
													<>
														{" "}
														<span className="font-num rounded-md [background:var(--gradient-profit)] px-1.5 py-0.5 text-[11px] font-bold text-white">
															x{qtyInCart}
														</span>
													</>
												) : null}
											</UiButton>
										);
									})}

								{product.productType === "BULK_CURAH" ? (
									<DialogTrigger
										controller={bulkDialog}
										payload={product}
										className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--accent-profit)] [background:var(--pastel-mint-wash)] px-2.5 py-1.5 text-xs font-bold text-[var(--accent-profit-text)] transition-colors hover:opacity-90 active:scale-[0.98]"
									>
										<Scale className="h-3.5 w-3.5" aria-hidden="true" />
										<span>Curah Rp</span>
										<span className="sr-only"> {product.name}</span>
										{bulkInCart > 0 ? (
											<span className="font-num rounded-md [background:var(--gradient-profit)] px-1.5 py-0.5 text-[11px] font-bold text-white">
												x{bulkInCart}
											</span>
										) : null}
									</DialogTrigger>
								) : null}
							</div>
						</article>
					);
				})}
			</div>
		);
	};

	const renderCartLedger = (mode: "desktop" | "drawer") => (
		<div
			className={cn(
				"flex min-h-0 flex-1 flex-col",
				mode === "desktop" ? "gap-2.5" : "gap-3 px-4 pb-4",
			)}
		>
			<div className="shrink-0 space-y-2">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						{mode === "desktop" ? (
							<>
								<h2 className="text-base font-bold text-[var(--ink-primary)]">
									Keranjang
								</h2>
								<span className="font-num inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 text-xs font-bold text-[var(--ink-primary)]">
									{cart.length}
								</span>
							</>
						) : (
							<span className="font-num inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 text-xs font-bold text-[var(--ink-primary)]">
								{cart.length} item dipilih
							</span>
						)}
					</div>

					{cart.length > 0 ? (
						<AlertDialog
							onOpenChange={(open, details) => {
								if (!open && details.returnValue === "confirm") {
									clearCart();
								}
							}}
						>
							<AlertDialogTrigger className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--danger-text)] hover:border-[var(--brand-primary)] hover:bg-[var(--danger-bg)]">
								<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
								Kosongkan Keranjang
							</AlertDialogTrigger>
							<AlertDialogBackdrop />
							<AlertDialogContent>
								<div className="space-y-2 p-5">
									<AlertDialogTitle className="text-base font-bold text-[var(--ink-primary)]">
										Kosongkan keranjang belanja?
									</AlertDialogTitle>
									<AlertDialogDescription className="text-sm text-[var(--ink-muted)]">
										Seluruh {cart.length} item di keranjang (
										{formatIdrString(cartTotalIdr)}) akan dihapus dari daftar
										transaksi saat ini.
									</AlertDialogDescription>
								</div>
								<div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-5 py-3">
									<AlertDialogClose className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]">
										Tetap Lanjut
									</AlertDialogClose>
									<AlertDialogClose
										value="confirm"
										data-agent-confirm="Menghapus seluruh item dari keranjang kasir saat ini"
										className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-bold text-white hover:bg-[var(--brand-primary-hover)]"
									>
										Ya, Bersihkan Keranjang
									</AlertDialogClose>
								</div>
							</AlertDialogContent>
						</AlertDialog>
					) : null}
				</div>

				<SegmentedControl
					aria-label="Tingkat harga"
					value={pricingTier}
					onValueChange={(next) => {
						if (next === "REGULAR" || next === "MEMBER") {
							setPricingTier(next);
						}
					}}
					className="grid w-full grid-cols-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1"
				>
					<SegmentedControlIndicator className="[background:var(--gradient-brand)] shadow-[var(--shadow-brand)]" />
					<SegmentedControlItem
						value="REGULAR"
						className="inline-flex min-h-9 items-center justify-center rounded-lg px-3 text-xs font-bold text-[var(--ink-primary)] transition-colors data-[checked]:text-white"
					>
						Umum
					</SegmentedControlItem>
					<SegmentedControlItem
						value="MEMBER"
						className="inline-flex min-h-9 items-center justify-center rounded-lg px-3 text-xs font-bold text-[var(--ink-primary)] transition-colors data-[checked]:text-white"
					>
						Langganan
					</SegmentedControlItem>
				</SegmentedControl>
			</div>

			<div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
				{cart.length === 0 ? (
					<div className="rounded-xl border border-dashed border-[var(--border-strong)] [background:var(--pastel-rose-wash)]/55 px-4 py-8 text-center">
						<p className="text-sm font-semibold text-[var(--ink-primary)]">
							Keranjang masih kosong
						</p>
						<p className="mt-1 text-xs text-[var(--ink-muted)]">
							Ketuk tombol Quick-Pad atau pilih satuan produk di samping.
						</p>
					</div>
				) : (
					<ul className="flex flex-col gap-2">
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
									className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2"
								>
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
											{item.productName}
										</p>
										<p className="font-num text-xs text-[var(--ink-muted)]">
											{qtyDisplay} |{" "}
											<span className="font-bold text-[var(--ink-primary)]">
												{formatIdrString(lineTotal)}
											</span>
										</p>
									</div>
									<div className="flex shrink-0 items-center gap-1">
										{!item.isBulkRupiah ? (
											<>
												<UiButton
													type="button"
													aria-label={`Kurangi ${item.productName} ${item.unitName}`}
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
													className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
												>
													<Minus className="h-4 w-4" aria-hidden="true" />
												</UiButton>
												<UiButton
													type="button"
													aria-label={`Tambah ${item.productName} ${item.unitName}`}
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
													className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
												>
													<Plus className="h-4 w-4" aria-hidden="true" />
												</UiButton>
											</>
										) : null}
										<UiButton
											type="button"
											aria-label={`Hapus ${item.productName} ${item.unitName}`}
											onClick={() =>
												setCart((prev) =>
													prev.filter((c) => c.key !== item.key),
												)
											}
											className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--danger-text)] hover:border-[var(--brand-primary)] hover:bg-[var(--danger-bg)]"
										>
											<Trash2 className="h-4 w-4" aria-hidden="true" />
										</UiButton>
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</div>

			<div className="shrink-0 space-y-2.5 border-t border-[var(--border-default)] pt-2.5">
				<div className="flex items-baseline justify-between gap-2 rounded-xl border border-[var(--border-default)] [background:var(--pastel-summary-wash)] px-3 py-2">
					<span className="text-sm font-semibold text-[var(--ink-muted)]">
						Total Bayar
					</span>
					<output
						aria-label="Total Bayar"
						className="font-num text-xl font-bold text-[var(--ink-primary)] sm:text-2xl"
					>
						{formatIdrString(cartTotalIdr)}
					</output>
				</div>

				<SegmentedControl
					aria-label="Metode pembayaran"
					value={paymentMethod}
					onValueChange={(next) => {
						if (
							next === "CASH" ||
							next === "QRIS_TRANSFER" ||
							next === "KASBON"
						) {
							setPaymentMethod(next);
						}
					}}
					className="grid w-full grid-cols-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1"
				>
					<SegmentedControlIndicator className="[background:var(--gradient-brand)] shadow-[var(--shadow-brand)]" />
					{PAYMENT_OPTIONS.map((m) => (
						<SegmentedControlItem
							key={m.value}
							value={m.value}
							className="inline-flex min-h-10 items-center justify-center rounded-lg px-2 text-xs font-bold text-[var(--ink-primary)] transition-colors sm:text-sm data-[checked]:text-white"
						>
							{m.label}
						</SegmentedControlItem>
					))}
				</SegmentedControl>

				{paymentMethod === "CASH" && cartTotalIdr > 0n ? (
					<div className="space-y-2">
						<Field className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<FieldLabel className="text-xs font-semibold text-[var(--ink-primary)]">
									Uang Diterima (Rp)
								</FieldLabel>
								{cashShortfallIdr > 0n ? (
									<span className="font-num rounded bg-[var(--danger-bg)] px-2 py-0.5 text-xs font-bold text-[var(--danger-text)]">
										Kurang {formatIdrString(cashShortfallIdr)}
									</span>
								) : (
									<span
										className={cn(
											"font-num rounded px-2 py-0.5 text-xs font-bold",
											changeIdr > 0n
												? "bg-[var(--accent-tint)] text-[var(--accent-profit-text)]"
												: "bg-[var(--bg-subtle)] text-[var(--ink-muted)]",
										)}
									>
										Kembalian: {formatIdrString(changeIdr)}
									</span>
								)}
							</div>
							<Input
								type="text"
								inputMode="numeric"
								placeholder={cartTotalIdr.toString()}
								value={cashReceivedInput}
								onValueChange={(val) => {
									setCashReceivedInput(val.replace(/[^0-9]/g, ""));
								}}
								className="font-num min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-base font-bold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
							/>
						</Field>

						<div className="grid grid-cols-3 gap-1.5">
							{[
								{ label: "Uang Pas", val: cartTotalIdr },
								{ label: "Bayar 10rb", val: 10_000n },
								{ label: "Bayar 20rb", val: 20_000n },
								{ label: "Bayar 50rb", val: 50_000n },
								{ label: "Bayar 100rb", val: 100_000n },
								{ label: "Reset Tunai", val: 0n },
							].map((chip) => (
								<UiButton
									key={chip.label}
									type="button"
									onClick={() =>
										setCashReceivedInput(
											chip.val === 0n ? "" : chip.val.toString(),
										)
									}
									className="font-num min-h-11 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] lg:min-h-9"
								>
									{chip.label}
								</UiButton>
							))}
						</div>
					</div>
				) : null}

				{paymentMethod === "QRIS_TRANSFER" && cartTotalIdr > 0n ? (
					<div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 p-3">
						<QrCode
							className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary-text)]"
							aria-hidden="true"
						/>
						<p className="text-xs leading-relaxed text-[var(--ink-primary)]">
							Pastikan bukti transfer QRIS sebesar{" "}
							<strong className="font-num">
								{formatIdrString(cartTotalIdr)}
							</strong>{" "}
							sudah masuk sebelum menyelesaikan transaksi.
						</p>
					</div>
				) : null}

				{paymentMethod === "KASBON" ? (
					<div className="space-y-2">
						<Field className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<FieldLabel className="text-xs font-semibold text-[var(--ink-primary)]">
									Pelanggan Kasbon
								</FieldLabel>
								<Dialog
									open={newCustomerOpen}
									onOpenChange={(open) => {
										setNewCustomerOpen(open);
										if (!open) setNewCustError(null);
									}}
								>
									<DialogTrigger className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-bold text-[var(--brand-primary-text)] hover:bg-[var(--brand-tint)]">
										<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
										Tambah Pelanggan Baru
									</DialogTrigger>
									<DialogBackdrop />
									<DialogContent>
										<div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] [background:var(--pastel-rose-wash)] px-5 py-4">
											<div>
												<DialogTitle className="text-base font-bold text-[var(--ink-primary)]">
													Daftar Pelanggan Baru
												</DialogTitle>
												<DialogDescription className="mt-0.5 text-xs text-[var(--ink-muted)]">
													Catat pelanggan untuk kasbon atau harga khusus
													langganan.
												</DialogDescription>
											</div>
											<DialogClose
												aria-label="Tutup form pelanggan baru"
												className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
											>
												<X className="h-4 w-4" aria-hidden="true" />
											</DialogClose>
										</div>

										<div className="space-y-3 p-5">
											{newCustError ? (
												<p
													role="alert"
													className="rounded-lg border border-[var(--brand-primary)] bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger-text)]"
												>
													{newCustError}
												</p>
											) : null}
											<Field className="space-y-1.5">
												<FieldLabel className="text-sm font-semibold text-[var(--ink-primary)]">
													Nama Pelanggan Baru
												</FieldLabel>
												<Input
													value={newCustName}
													onValueChange={setNewCustName}
													placeholder="Nama pelanggan atau warung"
													className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
												/>
											</Field>
											<Field className="space-y-1.5">
												<FieldLabel className="text-sm font-semibold text-[var(--ink-primary)]">
													Nomor HP Pelanggan
												</FieldLabel>
												<Input
													value={newCustPhone}
													onValueChange={setNewCustPhone}
													placeholder="08..."
													className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
												/>
											</Field>
											<Field className="flex flex-row items-start gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-3">
												<Checkbox
													checked={newCustSubscriber}
													onCheckedChange={(checked) =>
														setNewCustSubscriber(checked === true)
													}
													className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] text-white data-[checked]:border-[var(--brand-primary)] data-[checked]:bg-[var(--brand-primary)]"
												>
													<CheckboxIndicator>
														<Check className="h-3.5 w-3.5" aria-hidden="true" />
													</CheckboxIndicator>
												</Checkbox>
												<div className="space-y-0.5">
													<FieldLabel className="text-sm font-semibold text-[var(--ink-primary)]">
														Aktifkan Harga Langganan
													</FieldLabel>
													<FieldDescription className="text-xs text-[var(--ink-muted)]">
														Tarif langganan aktif otomatis saat pelanggan ini
														dipilih.
													</FieldDescription>
												</div>
											</Field>
										</div>

										<div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-5 py-3">
											<DialogClose className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]">
												Batal Tambah
											</DialogClose>
											<UiButton
												type="button"
												disabled={isSavingCustomer}
												onClick={() => void handleQuickAddCustomer()}
												className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-bold text-white hover:bg-[var(--brand-primary-hover)]"
											>
												{isSavingCustomer ? "Menyimpan..." : "Simpan Pelanggan"}
											</UiButton>
										</div>
									</DialogContent>
								</Dialog>
							</div>

							<Select
								items={customerSelectItems}
								value={selectedCustomerId || null}
								onValueChange={(next) => setSelectedCustomerId(next ?? "")}
								placeholder="Pilih pelanggan kasbon..."
								presentation="auto"
							>
								<SelectTrigger className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-left text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]/50">
									<SelectValue className="truncate data-[placeholder]:text-[var(--ink-muted)]" />
									<ChevronDown
										className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
										aria-hidden="true"
									/>
								</SelectTrigger>
								<SelectContent>
									<div className="border-b border-[var(--border-default)] pb-1.5">
										<SelectInput
											aria-label="Cari nama pelanggan kasbon"
											placeholder="Cari nama pelanggan..."
											className="min-h-10 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
										/>
									</div>
									<SelectEmpty className="px-3 py-4 text-center text-xs text-[var(--ink-muted)] empty:hidden">
										Pelanggan tidak ditemukan.
									</SelectEmpty>
									<SelectList className="pt-1">
										{catalog.customers.map((c) => (
											<SelectItem
												key={c.id}
												value={c.id}
												label={c.name}
												className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm text-[var(--ink-primary)]"
											>
												<div className="min-w-0 flex-1">
													<p className="truncate font-semibold">
														{c.name}
														{c.isSubscriber ? " (Langganan)" : ""}
													</p>
													<p className="font-num text-xs text-[var(--ink-muted)]">
														Utang: {formatIdrString(c.outstandingDebtIdr)}
													</p>
												</div>
												<SelectItemIndicator className="shrink-0 text-[var(--brand-primary-text)]">
													<Check className="h-4 w-4" aria-hidden="true" />
												</SelectItemIndicator>
											</SelectItem>
										))}
									</SelectList>
								</SelectContent>
							</Select>
						</Field>

						{selectedCustomer ? (
							<div className="flex items-center justify-between rounded-xl border border-[var(--warn-border)] [background:var(--pastel-peach-wash)] px-3 py-2 text-xs">
								<span className="font-semibold text-[var(--warn-text)]">
									Saldo Kasbon {selectedCustomer.name}
								</span>
								<span className="font-num font-bold text-[var(--ink-primary)]">
									{formatIdrString(selectedCustomer.outstandingDebtIdr)}
								</span>
							</div>
						) : null}
					</div>
				) : null}

				<UiButton
					type="button"
					disabled={cart.length === 0 || isCheckingOut || !activeShift}
					data-agent-confirm={checkoutConfirmText}
					onClick={() => void handleCheckout()}
					className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl [background:var(--gradient-profit)] px-4 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-profit)] transition-colors hover:[background:var(--gradient-profit-hover)] active:scale-[0.99] sm:text-base"
				>
					{!activeShift
						? "Buka Shift Dulu untuk Checkout"
						: isCheckingOut
							? "Menyimpan Transaksi..."
							: `Selesaikan Pembayaran ${paymentLabel}`}
				</UiButton>
			</div>
		</div>
	);

	return (
		<div className="space-y-3.5">
			{!activeShift ? (
				<div
					role="alert"
					className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[var(--warn-border)] [background:var(--pastel-peach-wash)] p-3.5 shadow-[var(--shadow-soft)] sm:flex-row sm:items-center"
				>
					<div className="flex items-start gap-2.5">
						<AlertTriangle
							className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warn-text)]"
							aria-hidden="true"
						/>
						<div>
							<p className="text-sm font-bold text-[var(--warn-text)]">
								Sesi shift belum dibuka
							</p>
							<p className="text-xs text-[var(--ink-primary)] sm:text-sm">
								Buka shift dengan hitung kas awal laci terlebih dahulu agar
								seluruh transaksi 24 jam tercatat rapi.
							</p>
						</div>
					</div>
					{openShiftAction}
				</div>
			) : null}

			{checkoutBanner ? (
				<output
					aria-live="polite"
					className={cn(
						"block rounded-[10px] border p-3.5",
						checkoutBanner.tone === "profit"
							? "border-[var(--accent-profit)] bg-[var(--accent-tint)] text-[var(--accent-profit-text)]"
							: checkoutBanner.tone === "warn"
								? "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn-text)]"
								: "border-[var(--brand-primary)] bg-[var(--danger-bg)] text-[var(--danger-text)]",
					)}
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
						<UiButton
							type="button"
							onClick={() => setCheckoutBanner(null)}
							className="min-h-9 rounded-md px-2 text-xs font-bold underline"
						>
							Tutup Notifikasi
						</UiButton>
					</div>
				</output>
			) : null}

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
				<section className="min-w-0 space-y-3 lg:col-span-8">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex items-center gap-2">
							<h1 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
								Kasir 24 Jam
							</h1>
							<span className="font-num rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-semibold text-[var(--ink-muted)]">
								{activeProducts.length} produk aktif
							</span>
						</div>
						<p className="hidden text-xs text-[var(--ink-muted)] sm:block">
							Tekan{" "}
							<kbd className="font-num rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ink-primary)]">
								/
							</kbd>{" "}
							untuk fokus cari atau scan barcode
						</p>
					</div>

					<Tabs
						value={effectiveTab}
						onValueChange={(next) => {
							if (next) selectTab(next);
						}}
						className="space-y-3"
					>
						<div className="space-y-2.5 rounded-2xl border border-[var(--border-default)] [background:var(--pastel-card)] p-3 shadow-[var(--shadow-soft)]">
							<Field>
								<FieldLabel className="sr-only">
									Cari barang, SKU, atau barcode
								</FieldLabel>
								<InputGroup className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3">
									<Search
										className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
										aria-hidden="true"
									/>
									<Input
										ref={searchInputRef}
										type="text"
										value={search}
										onValueChange={setSearch}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
												e.preventDefault();
												handleBarcodeEnter();
											}
										}}
										placeholder="Cari barang, SKU, atau scan barcode..."
										className="min-h-10 min-w-0 flex-1 bg-transparent py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
									/>
									<InputClear
										aria-label="Hapus kata pencarian"
										className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
									>
										<X className="h-4 w-4" aria-hidden="true" />
									</InputClear>
								</InputGroup>
							</Field>

							<TabsList
								aria-label="Kategori katalog kasir"
								className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible"
							>
								{hasQuickPads ? (
									<TabsTab
										value="QUICK_PAD"
										onClick={() => {
											if (isSearching) setSearch("");
										}}
										className={cn(
											"inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors",
											isSearching
												? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
												: "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--brand-primary)] data-[selected]:border-transparent data-[selected]:[background:var(--gradient-brand)] data-[selected]:text-white data-[selected]:shadow-[var(--shadow-brand)]",
										)}
									>
										<TabsTabIcon>
											<LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
										</TabsTabIcon>
										Quick-Pad ({catalog.quickPads.length})
									</TabsTab>
								) : null}

								<TabsTab
									value="ALL"
									onClick={() => {
										if (isSearching) setSearch("");
									}}
									className={cn(
										"inline-flex min-h-11 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition-colors",
										isSearching
											? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
											: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] data-[selected]:border-transparent data-[selected]:[background:var(--gradient-brand)] data-[selected]:text-white data-[selected]:shadow-[0_6px_16px_-8px_rgba(176,46,83,0.55)]",
									)}
								>
									Semua Barang ({activeProducts.length})
								</TabsTab>

								{catalog.categories.map((cat) => {
									const count = productCountByCategory.get(cat.id) ?? 0;
									return (
										<TabsTab
											key={cat.id}
											value={cat.id}
											onClick={() => {
												if (isSearching) setSearch("");
											}}
											className={cn(
												"inline-flex min-h-11 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition-colors",
												isSearching
													? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
													: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] data-[selected]:border-transparent data-[selected]:[background:var(--gradient-brand)] data-[selected]:text-white data-[selected]:shadow-[var(--shadow-brand)]",
											)}
										>
											{cat.name} ({count})
										</TabsTab>
									);
								})}
							</TabsList>
						</div>

						{hasQuickPads ? (
							<TabsPanel value="QUICK_PAD" className="space-y-2.5">
								{isSearching ? (
									<div className="space-y-2.5">
										<p className="text-xs font-semibold text-[var(--ink-muted)]">
											Hasil pencarian "{search.trim()}" dari seluruh katalog (
											{filteredProducts.length} barang)
										</p>
										{renderProductCatalogGrid()}
									</div>
								) : (
									<>
										<div className="flex flex-wrap items-center justify-between gap-2">
											<p className="text-xs font-semibold text-[var(--ink-muted)]">
												Quick-Pad 1-Tap: ketuk langsung masuk keranjang
											</p>
											<UiButton
												type="button"
												onClick={() => selectTab("ALL")}
												className="min-h-9 rounded-md px-2 text-xs font-bold text-[var(--brand-primary-text)] hover:bg-[var(--brand-tint)]"
											>
												Lihat Katalog Lengkap
											</UiButton>
										</div>

										<div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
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
																	pricingTier === "MEMBER" &&
																		unit.priceMemberIdr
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
													<UiButton
														key={qp.id}
														type="button"
														onClick={() => handleQuickPadTap(qp)}
														className={cn(
															"flex min-h-[88px] flex-col justify-between rounded-2xl border p-3 text-left shadow-[var(--shadow-soft)] transition-colors active:scale-[0.98]",
															inCartUnits > 0
																? "border-[var(--accent-profit)] [background:var(--pastel-mint-wash)]"
																: "border-[var(--border-default)] [background:var(--pastel-card)] hover:border-[var(--brand-primary)] hover:[background:var(--pastel-rose-wash)]",
														)}
													>
														<div className="flex w-full items-start justify-between gap-1.5">
															<span className="line-clamp-2 text-sm font-bold leading-snug text-[var(--ink-primary)]">
																{qp.label}
															</span>
															{inCartUnits > 0 ? (
																<>
																	{" "}
																	<span className="font-num shrink-0 rounded-md [background:var(--gradient-profit)] px-1.5 py-0.5 text-[11px] font-bold text-white">
																		x{inCartUnits}
																	</span>
																</>
															) : null}
														</div>{" "}
														<div className="mt-2 flex w-full items-baseline justify-between gap-1">
															<span className="font-num text-sm font-bold text-[var(--brand-primary-text)]">
																{displayPrice}
															</span>{" "}
															{prod?.isLowStock ? (
																<span className="rounded-md bg-[var(--warn-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--warn-text)]">
																	Tipis
																</span>
															) : unit ? (
																<span className="truncate rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
																	{qp.presetMode === "BULK_RUPIAH"
																		? "Curah"
																		: unit.unitName}
																</span>
															) : null}
														</div>
													</UiButton>
												);
											})}
										</div>
									</>
								)}
							</TabsPanel>
						) : null}

						<TabsPanel value="ALL" className="space-y-2.5">
							<p className="text-xs font-semibold text-[var(--ink-muted)]">
								{isSearching
									? `Hasil pencarian "${search.trim()}" dari seluruh katalog (${filteredProducts.length} barang)`
									: `Menampilkan semua barang (${filteredProducts.length})`}
							</p>
							{renderProductCatalogGrid()}
						</TabsPanel>

						{catalog.categories.map((cat) => (
							<TabsPanel key={cat.id} value={cat.id} className="space-y-2.5">
								<p className="text-xs font-semibold text-[var(--ink-muted)]">
									{isSearching
										? `Hasil pencarian "${search.trim()}" dari seluruh katalog (${filteredProducts.length} barang)`
										: `Kategori ${cat.name} (${filteredProducts.length} barang)`}
								</p>
								{renderProductCatalogGrid()}
							</TabsPanel>
						))}
					</Tabs>
				</section>

				<aside
					aria-label="Panel keranjang kasir"
					className="hidden lg:col-span-4 lg:block"
				>
					<div className="flex flex-col rounded-2xl border border-[var(--border-default)] [background:var(--pastel-card)] p-3.5 shadow-[var(--shadow-soft)] lg:sticky lg:top-[4.25rem] lg:max-h-[calc(100dvh-5.25rem)]">
						{/* Unmount desktop controls while the mobile drawer is open so only one set of cart controls exists in the DOM. */}
						{!mobileCartOpen ? renderCartLedger("desktop") : null}
					</div>
				</aside>
			</div>

			{cart.length > 0 || mobileCartOpen ? (
				<Drawer
					side="bottom"
					open={mobileCartOpen}
					onOpenChange={setMobileCartOpen}
				>
					{cart.length > 0 ? (
						<div className="fixed inset-x-3 bottom-18 z-20 lg:hidden">
							<DrawerTrigger className="flex min-h-14 w-full items-center justify-between rounded-2xl [background:var(--gradient-profit)] px-4 py-3 text-white shadow-[var(--shadow-profit)] hover:[background:var(--gradient-profit-hover)]">
								<span className="flex items-center gap-2 text-sm font-bold">
									<ShoppingCart className="h-5 w-5" aria-hidden="true" />
									Buka Keranjang ({cart.length} item)
								</span>{" "}
								<span className="font-num text-base font-bold">
									{formatIdrString(cartTotalIdr)}
								</span>
							</DrawerTrigger>
						</div>
					) : null}
					<DrawerBackdrop />
					<DrawerContent>
						<div className="flex shrink-0 flex-col items-center pt-2.5">
							<div
								aria-hidden="true"
								className="h-1.5 w-11 rounded-full bg-[var(--border-strong)]"
							/>
						</div>
						<div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-2 pb-2">
							<div>
								<DrawerTitle className="text-base font-bold text-[var(--ink-primary)]">
									Ringkasan Belanja
								</DrawerTitle>
								<DrawerDescription className="text-xs text-[var(--ink-muted)]">
									Periksa item lalu pilih pembayaran di bawah.
								</DrawerDescription>
							</div>
							<DrawerClose
								aria-label="Tutup keranjang belanja"
								className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
							>
								<X className="h-4 w-4" aria-hidden="true" />
							</DrawerClose>
						</div>
						{mobileCartOpen ? renderCartLedger("drawer") : null}
					</DrawerContent>
				</Drawer>
			) : null}

			<Dialog
				controller={bulkDialog}
				onOpenChange={(open) => {
					if (open) {
						setBulkNominalInput("10000");
					}
				}}
			>
				<DialogBackdrop />
				<DialogContent<KasirProduct> keepMounted>
					{(state) => {
						const product = state.payload;
						const estimate = formatBulkEstimate(
							bulkNominalInput,
							product,
							pricingTier,
						);
						return (
							<>
								<div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] [background:var(--pastel-rose-wash)] px-5 py-4">
									<div>
										<DialogTitle className="text-base font-bold text-[var(--ink-primary)]">
											{product
												? `Penjualan Curah: ${product.name}`
												: "Penjualan Curah Rupiah"}
										</DialogTitle>
										<DialogDescription className="mt-0.5 text-xs text-[var(--ink-muted)]">
											Masukkan nominal Rupiah yang dibeli pelanggan, sistem
											menghitung takaran dan HPP otomatis.
										</DialogDescription>
									</div>
									{state.open ? (
										<DialogClose
											aria-label="Tutup dialog curah"
											className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
										>
											<X className="h-4 w-4" aria-hidden="true" />
										</DialogClose>
									) : null}
								</div>

								{state.open ? (
									<>
										<div className="space-y-3 p-5">
											<Field className="space-y-1.5">
												<FieldLabel className="text-sm font-semibold text-[var(--ink-primary)]">
													Nominal Beli Curah (Rp)
												</FieldLabel>
												<Input
													type="text"
													inputMode="numeric"
													value={bulkNominalInput}
													onValueChange={(val) =>
														setBulkNominalInput(val.replace(/[^0-9]/g, ""))
													}
													className="font-num min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-lg font-bold text-[var(--ink-primary)]"
												/>
												{estimate ? (
													<FieldDescription className="font-num rounded-lg [background:var(--pastel-mint-wash)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-profit-text)]">
														{estimate}
													</FieldDescription>
												) : null}
											</Field>

											<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
												{BULK_PRESETS.map((preset) => (
													<UiButton
														key={preset.value}
														type="button"
														onClick={() => setBulkNominalInput(preset.value)}
														className={cn(
															"font-num min-h-11 rounded-xl border text-xs font-bold transition-colors",
															bulkNominalInput === preset.value
																? "border-transparent [background:var(--gradient-brand)] text-white"
																: "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--brand-primary)]",
														)}
													>
														<span className="sr-only">Nominal </span>
														{preset.short}
													</UiButton>
												))}
											</div>
										</div>

										<div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-5 py-3">
											<DialogClose className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]">
												Batal Curah
											</DialogClose>
											<DialogClose
												value="add"
												action={() => {
													if (!product) return;
													const cleaned = bulkNominalInput.replace(
														/[^0-9]/g,
														"",
													);
													if (cleaned && BigInt(cleaned) > 0n) {
														addBulkRupiahToCart(product, BigInt(cleaned));
													}
												}}
												className="inline-flex min-h-11 items-center justify-center rounded-xl [background:var(--gradient-profit)] px-4 text-sm font-bold text-white hover:[background:var(--gradient-profit-hover)]"
											>
												Masukkan Curah ke Keranjang
											</DialogClose>
										</div>
									</>
								) : null}
							</>
						);
					}}
				</DialogContent>
			</Dialog>
		</div>
	);
}
