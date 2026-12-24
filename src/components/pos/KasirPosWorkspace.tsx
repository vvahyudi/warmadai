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
	ChevronRight,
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
	const [drawerProductId, setDrawerProductId] = useState<string | null>(null);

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

	const cartProductCountMap = useMemo(() => {
		const map = new Map<string, number>();
		for (const item of cart) {
			const add = item.isBulkRupiah ? 1 : Number(item.qtyUnitMilli) / 1000;
			map.set(item.productId, (map.get(item.productId) ?? 0) + add);
		}
		return map;
	}, [cart]);

	const drawerProduct = drawerProductId
		? (productById.get(drawerProductId) ?? null)
		: null;

	const openProductDrawer = (product: KasirProduct) => {
		setMobileCartOpen(false);
		setBulkNominalInput("10000");
		setDrawerProductId(product.id);
	};

	const decrementUnitInCart = (productId: string, unitId: string) => {
		const key = `${productId}:${unitId}:std`;
		setCart((prev) =>
			prev
				.map((c) =>
					c.key === key ? { ...c, qtyUnitMilli: c.qtyUnitMilli - 1_000n } : c,
				)
				.filter((c) => c.qtyUnitMilli > 0n),
		);
	};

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
							className="mui-btn mui-btn-md"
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
					const sellableUnits = product.units.filter((u) => u.isSellable);
					const primaryUnit =
						sellableUnits.find((u) => u.tierOrder === 0) ?? sellableUnits[0];
					const primaryPrice = primaryUnit
						? pricingTier === "MEMBER" && primaryUnit.priceMemberIdr
							? primaryUnit.priceMemberIdr
							: primaryUnit.priceRegularIdr
						: null;
					const inCartCount = cartProductCountMap.get(product.id) ?? 0;
					const categoryLabel = product.categoryId
						? categoryNameById.get(product.categoryId)
						: null;
					const isBulkCurah = product.productType === "BULK_CURAH";
					const optionSummaryParts: string[] = [];
					if (sellableUnits.length > 1) {
						optionSummaryParts.push(`${sellableUnits.length} satuan`);
					}
					if (isBulkCurah) {
						optionSummaryParts.push("Curah Rp");
					}
					const optionSummary = optionSummaryParts.join(" · ");

					return (
						<article
							key={product.id}
							className={cn(
								"mui-sheet mui-sheet-interactive relative flex flex-col justify-between gap-3 p-3.5",
								inCartCount > 0 &&
									"bg-[var(--mui-success-surface)] shadow-[inset_0_1px_0_var(--mui-highlight),0_0_0_1.5px_var(--mui-success-line),0_3px_8px_-3px_var(--mui-shade-2)]",
							)}
						>
							<div className="flex items-start justify-between gap-2">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-1.5">
										<h3 className="text-sm font-bold leading-snug text-[var(--mui-text-strong)]">
											{product.name}
										</h3>
										{categoryLabel &&
										(isSearching || effectiveTab === "ALL") ? (
											<span className="mui-badge min-h-5 px-1.5 py-0 text-[11px] font-medium">
												{categoryLabel}
											</span>
										) : null}
									</div>
									<p className="font-num mt-0.5 truncate text-xs text-[var(--mui-text-muted)]">
										Stok: {product.tierBreakdownText} ({product.stockQtyDisplay}
										)
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-1">
									{inCartCount > 0 ? (
										<span className="mui-badge mui-badge-profit font-num min-h-5 px-1.5 py-0 text-[11px]">
											x{inCartCount}
										</span>
									) : null}
									{product.isLowStock ? (
										<StatusBadge tone="warn">Menipis</StatusBadge>
									) : null}
								</div>
							</div>

							<div className="flex items-center justify-between gap-2 border-t border-[var(--mui-line-hair)] pt-2.5">
								<div className="min-w-0">
									{primaryUnit && primaryPrice ? (
										<p className="flex flex-wrap items-baseline gap-1">
											<span className="font-num text-sm font-bold text-[var(--mui-primary-text)]">
												{formatIdrString(primaryPrice)}
											</span>
											<span className="text-xs text-[var(--mui-text-muted)]">
												/ {primaryUnit.unitName}
											</span>
										</p>
									) : null}
									{optionSummary ? (
										<p className="mt-0.5 text-[11px] font-medium text-[var(--mui-text-muted)]">
											{optionSummary}
										</p>
									) : null}
								</div>

								<UiButton
									type="button"
									onClick={() => openProductDrawer(product)}
									className="mui-btn mui-btn-sm static shrink-0 px-3 text-xs after:absolute after:inset-0 after:content-['']"
								>
									<span>Pilih</span>
									<span className="sr-only"> {product.name}</span>
									<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
								</UiButton>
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
								<h2 className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
									Keranjang
								</h2>
								<span className="mui-badge font-num">{cart.length}</span>
							</>
						) : (
							<span className="mui-badge font-num">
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
							<AlertDialogTrigger className="mui-btn mui-btn-sm mui-btn-danger px-2.5 text-xs lg:min-h-9">
								<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
								Kosongkan Keranjang
							</AlertDialogTrigger>
							<AlertDialogBackdrop />
							<AlertDialogContent>
								<div className="space-y-2 p-5">
									<AlertDialogTitle className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
										Kosongkan keranjang belanja?
									</AlertDialogTitle>
									<AlertDialogDescription className="text-sm text-[var(--mui-text-muted)]">
										Seluruh {cart.length} item di keranjang (
										{formatIdrString(cartTotalIdr)}) akan dihapus dari daftar
										transaksi saat ini.
									</AlertDialogDescription>
								</div>
								<div className="flex flex-wrap justify-end gap-2 border-t border-[var(--mui-line-hair)] bg-[var(--mui-surface-tray)] px-5 py-3">
									<AlertDialogClose className="mui-btn mui-btn-md">
										Tetap Lanjut
									</AlertDialogClose>
									<AlertDialogClose
										value="confirm"
										data-agent-confirm="Menghapus seluruh item dari keranjang kasir saat ini"
										className="mui-btn mui-btn-md mui-btn-danger-solid"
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
					className="grid w-full grid-cols-2"
				>
					<SegmentedControlIndicator />
					<SegmentedControlItem
						value="REGULAR"
						className="inline-flex min-h-9 items-center justify-center px-3 text-xs"
					>
						Umum
					</SegmentedControlItem>
					<SegmentedControlItem
						value="MEMBER"
						className="inline-flex min-h-9 items-center justify-center px-3 text-xs"
					>
						Langganan
					</SegmentedControlItem>
				</SegmentedControl>
			</div>

			<div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
				{cart.length === 0 ? (
					<div className="mui-tray px-4 py-8 text-center">
						<p className="text-sm font-semibold text-[var(--mui-text-strong)]">
							Keranjang masih kosong
						</p>
						<p className="mt-1 text-xs text-[var(--mui-text-muted)]">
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
									className="mui-sheet mui-sheet-flat flex items-center justify-between gap-2 rounded-[calc(var(--mui-radius-control-lg)*var(--corner-scale))] px-2.5 py-2"
								>
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-semibold text-[var(--mui-text-strong)]">
											{item.productName}
										</p>
										<p className="font-num text-xs text-[var(--mui-text-muted)]">
											{qtyDisplay} |{" "}
											<span className="font-bold text-[var(--mui-text-strong)]">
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
													className="mui-btn mui-btn-sm h-11 w-11 p-0 lg:h-9 lg:min-h-9 lg:w-9"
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
													className="mui-btn mui-btn-sm h-11 w-11 p-0 lg:h-9 lg:min-h-9 lg:w-9"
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
											className="mui-btn mui-btn-sm mui-btn-danger h-11 w-11 p-0 lg:h-9 lg:min-h-9 lg:w-9"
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

			<div className="shrink-0 space-y-2.5 border-t border-[var(--mui-line-hair)] pt-2.5">
				<div className="mui-well flex items-baseline justify-between gap-2 px-3 py-2.5">
					<span className="text-sm font-semibold text-[var(--mui-text-muted)]">
						Total Bayar
					</span>
					<output
						aria-label="Total Bayar"
						className="font-num text-xl font-bold tracking-tight text-[var(--mui-text-strong)] sm:text-2xl"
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
					className="grid w-full grid-cols-3"
				>
					<SegmentedControlIndicator />
					{PAYMENT_OPTIONS.map((m) => (
						<SegmentedControlItem
							key={m.value}
							value={m.value}
							className="inline-flex min-h-10 items-center justify-center px-2 text-xs sm:text-sm"
						>
							{m.label}
						</SegmentedControlItem>
					))}
				</SegmentedControl>

				{paymentMethod === "CASH" && cartTotalIdr > 0n ? (
					<div className="space-y-2">
						<Field className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<FieldLabel className="text-xs font-semibold text-[var(--mui-text-strong)]">
									Uang Diterima (Rp)
								</FieldLabel>
								{cashShortfallIdr > 0n ? (
									<span className="mui-badge mui-badge-danger font-num">
										Kurang {formatIdrString(cashShortfallIdr)}
									</span>
								) : (
									<span
										className={cn(
											"mui-badge font-num",
											changeIdr > 0n && "mui-badge-profit",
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
								className="mui-input font-num text-base font-bold"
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
									className="mui-btn mui-btn-sm font-num px-2 text-xs lg:min-h-9"
								>
									{chip.label}
								</UiButton>
							))}
						</div>
					</div>
				) : null}

				{paymentMethod === "QRIS_TRANSFER" && cartTotalIdr > 0n ? (
					<div className="mui-alert mui-alert-info flex-nowrap items-start gap-2.5 p-3">
						<QrCode className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
						<p className="text-xs leading-relaxed text-[var(--mui-text-strong)]">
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
								<FieldLabel className="text-xs font-semibold text-[var(--mui-text-strong)]">
									Pelanggan Kasbon
								</FieldLabel>
								<Dialog
									open={newCustomerOpen}
									onOpenChange={(open) => {
										setNewCustomerOpen(open);
										if (!open) setNewCustError(null);
									}}
								>
									<DialogTrigger className="mui-btn mui-btn-sm mui-btn-quiet px-2 text-xs font-semibold text-[var(--mui-primary-text)] lg:min-h-9">
										<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
										Tambah Pelanggan Baru
									</DialogTrigger>
									<DialogBackdrop />
									<DialogContent>
										<div className="flex items-start justify-between gap-3 border-b border-[var(--mui-line-hair)] px-5 py-4">
											<div>
												<DialogTitle className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
													Daftar Pelanggan Baru
												</DialogTitle>
												<DialogDescription className="mt-0.5 text-xs text-[var(--mui-text-muted)]">
													Catat pelanggan untuk kasbon atau harga khusus
													langganan.
												</DialogDescription>
											</div>
											<DialogClose
												aria-label="Tutup form pelanggan baru"
												className="mui-btn mui-btn-quiet mui-btn-square"
											>
												<X className="h-4 w-4" aria-hidden="true" />
											</DialogClose>
										</div>

										<div className="space-y-3 p-5">
											{newCustError ? (
												<p
													role="alert"
													className="mui-alert mui-alert-danger py-2 text-xs font-semibold"
												>
													{newCustError}
												</p>
											) : null}
											<Field className="space-y-1.5">
												<FieldLabel className="text-sm font-semibold text-[var(--mui-text-strong)]">
													Nama Pelanggan Baru
												</FieldLabel>
												<Input
													value={newCustName}
													onValueChange={setNewCustName}
													placeholder="Nama pelanggan atau warung"
													className="mui-input"
												/>
											</Field>
											<Field className="space-y-1.5">
												<FieldLabel className="text-sm font-semibold text-[var(--mui-text-strong)]">
													Nomor HP Pelanggan
												</FieldLabel>
												<Input
													value={newCustPhone}
													onValueChange={setNewCustPhone}
													placeholder="08..."
													className="mui-input"
												/>
											</Field>
											<Field className="mui-well flex flex-row items-start gap-3 p-3">
												<Checkbox
													checked={newCustSubscriber}
													onCheckedChange={(checked) =>
														setNewCustSubscriber(checked === true)
													}
													className="mui-checkbox mt-0.5"
												>
													<CheckboxIndicator>
														<Check className="h-3.5 w-3.5" aria-hidden="true" />
													</CheckboxIndicator>
												</Checkbox>
												<div className="space-y-0.5">
													<FieldLabel className="text-sm font-semibold text-[var(--mui-text-strong)]">
														Aktifkan Harga Langganan
													</FieldLabel>
													<FieldDescription className="text-xs text-[var(--mui-text-muted)]">
														Tarif langganan aktif otomatis saat pelanggan ini
														dipilih.
													</FieldDescription>
												</div>
											</Field>
										</div>

										<div className="flex flex-wrap justify-end gap-2 border-t border-[var(--mui-line-hair)] bg-[var(--mui-surface-tray)] px-5 py-3">
											<DialogClose className="mui-btn mui-btn-md">
												Batal Tambah
											</DialogClose>
											<UiButton
												type="button"
												disabled={isSavingCustomer}
												onClick={() => void handleQuickAddCustomer()}
												className="mui-btn mui-btn-md mui-btn-primary"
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
								<SelectTrigger className="mui-input flex items-center justify-between gap-2 text-left font-medium">
									<SelectValue className="truncate data-[placeholder]:text-[var(--mui-text-muted)]" />
									<ChevronDown
										className="h-4 w-4 shrink-0 text-[var(--mui-text-muted)]"
										aria-hidden="true"
									/>
								</SelectTrigger>
								<SelectContent>
									<div className="border-b border-[var(--mui-line-hair)] pb-1.5">
										<SelectInput
											aria-label="Cari nama pelanggan kasbon"
											placeholder="Cari nama pelanggan..."
											className="mui-input min-h-10 py-1.5 text-sm"
										/>
									</div>
									<SelectEmpty className="px-3 py-4 text-center text-xs text-[var(--mui-text-muted)] empty:hidden">
										Pelanggan tidak ditemukan.
									</SelectEmpty>
									<SelectList className="pt-1">
										{catalog.customers.map((c) => (
											<SelectItem
												key={c.id}
												value={c.id}
												label={c.name}
												className="flex min-h-11 items-center justify-between gap-2 px-2.5 py-1.5 text-sm text-[var(--mui-text-strong)]"
											>
												<div className="min-w-0 flex-1">
													<p className="truncate font-semibold">
														{c.name}
														{c.isSubscriber ? " (Langganan)" : ""}
													</p>
													<p className="font-num text-xs text-[var(--mui-text-muted)]">
														Utang: {formatIdrString(c.outstandingDebtIdr)}
													</p>
												</div>
												<SelectItemIndicator className="shrink-0 text-[var(--mui-primary-text)]">
													<Check className="h-4 w-4" aria-hidden="true" />
												</SelectItemIndicator>
											</SelectItem>
										))}
									</SelectList>
								</SelectContent>
							</Select>
						</Field>

						{selectedCustomer ? (
							<div className="mui-alert mui-alert-warn items-center justify-between px-3 py-2 text-xs">
								<span className="font-semibold">
									Saldo Kasbon {selectedCustomer.name}
								</span>
								<span className="font-num font-bold text-[var(--mui-text-strong)]">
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
					className="mui-btn mui-btn-lg mui-btn-accent w-full"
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
					className="mui-alert mui-alert-warn flex-col items-start justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
				>
					<div className="flex items-start gap-2.5">
						<AlertTriangle
							className="mt-0.5 h-5 w-5 shrink-0"
							aria-hidden="true"
						/>
						<div>
							<p className="text-sm font-bold">Sesi shift belum dibuka</p>
							<p className="text-xs text-[var(--mui-text-strong)] sm:text-sm">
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
						"mui-alert block p-3.5",
						checkoutBanner.tone === "profit"
							? "mui-alert-profit"
							: checkoutBanner.tone === "warn"
								? "mui-alert-warn"
								: "mui-alert-danger",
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
										className="mt-0.5 text-xs font-medium text-[var(--mui-text-strong)]"
									>
										{d}
									</p>
								))}
							</div>
						</div>
						<UiButton
							type="button"
							onClick={() => setCheckoutBanner(null)}
							className="mui-btn mui-btn-sm mui-btn-quiet px-2 text-xs font-semibold lg:min-h-9"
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
							<h1 className="text-lg font-bold tracking-tight text-[var(--mui-text-strong)]">
								Kasir 24 Jam
							</h1>
							<span className="mui-badge font-num">
								{activeProducts.length} produk aktif
							</span>
						</div>
						<p className="hidden text-xs text-[var(--mui-text-muted)] sm:block">
							Tekan <kbd className="mui-kbd">/</kbd> untuk fokus cari atau scan
							barcode
						</p>
					</div>

					<Tabs
						value={effectiveTab}
						onValueChange={(next) => {
							if (next) selectTab(next);
						}}
						className="space-y-3"
					>
						<div className="mui-sheet space-y-2.5 p-3">
							<Field>
								<FieldLabel className="sr-only">
									Cari barang, SKU, atau barcode
								</FieldLabel>
								<InputGroup className="mui-input-group">
									<Search
										className="h-4 w-4 shrink-0 text-[var(--mui-text-muted)]"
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
										className="min-h-10 min-w-0 flex-1 bg-transparent py-2 text-sm text-[var(--mui-text-strong)] placeholder:text-[var(--mui-text-muted)]"
									/>
									<InputClear
										aria-label="Hapus kata pencarian"
										className="mui-btn mui-btn-quiet h-9 w-9 min-h-0 p-0"
									>
										<X className="h-4 w-4" aria-hidden="true" />
									</InputClear>
								</InputGroup>
							</Field>

							<TabsList
								aria-label="Kategori katalog kasir"
								className="mui-tabs -mx-3 px-3"
							>
								{hasQuickPads ? (
									<TabsTab
										value="QUICK_PAD"
										onClick={() => {
											if (isSearching) setSearch("");
										}}
										className={cn("mui-tab", isSearching && "opacity-75")}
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
									className={cn("mui-tab", isSearching && "opacity-75")}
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
											className={cn("mui-tab", isSearching && "opacity-75")}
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
										<p className="text-xs font-semibold text-[var(--mui-text-muted)]">
											Hasil pencarian "{search.trim()}" dari seluruh katalog (
											{filteredProducts.length} barang)
										</p>
										{renderProductCatalogGrid()}
									</div>
								) : (
									<>
										<div className="flex flex-wrap items-center justify-between gap-2">
											<p className="text-xs font-semibold text-[var(--mui-text-muted)]">
												Quick-Pad 1-Tap: ketuk langsung masuk keranjang
											</p>
											<UiButton
												type="button"
												onClick={() => selectTab("ALL")}
												className="mui-btn mui-btn-sm mui-btn-quiet px-2.5 text-xs font-semibold text-[var(--mui-primary-text)] lg:min-h-9"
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
															"mui-sheet mui-sheet-interactive flex min-h-[88px] flex-col justify-between p-3 text-left",
															inCartUnits > 0 &&
																"bg-[var(--mui-success-surface)] shadow-[inset_0_1px_0_var(--mui-highlight),0_0_0_1.5px_var(--mui-success-line),0_3px_8px_-3px_var(--mui-shade-2)]",
														)}
													>
														<div className="flex w-full items-start justify-between gap-1.5">
															<span className="line-clamp-2 text-sm font-bold leading-snug text-[var(--mui-text-strong)]">
																{qp.label}
															</span>
															{inCartUnits > 0 ? (
																<>
																	{" "}
																	<span className="mui-badge mui-badge-profit font-num min-h-5 shrink-0 px-1.5 py-0 text-[11px]">
																		x{inCartUnits}
																	</span>
																</>
															) : null}
														</div>{" "}
														<div className="mt-2 flex w-full items-baseline justify-between gap-1">
															<span className="font-num text-sm font-bold text-[var(--mui-primary-text)]">
																{displayPrice}
															</span>{" "}
															{prod?.isLowStock ? (
																<span className="mui-badge mui-badge-warn min-h-5 px-1.5 py-0 text-[11px]">
																	Tipis
																</span>
															) : unit ? (
																<span className="mui-badge min-h-5 max-w-[55%] truncate px-1.5 py-0 text-[11px] font-medium">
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
							<p className="text-xs font-semibold text-[var(--mui-text-muted)]">
								{isSearching
									? `Hasil pencarian "${search.trim()}" dari seluruh katalog (${filteredProducts.length} barang)`
									: `Menampilkan semua barang (${filteredProducts.length})`}
							</p>
							{renderProductCatalogGrid()}
						</TabsPanel>

						{catalog.categories.map((cat) => (
							<TabsPanel key={cat.id} value={cat.id} className="space-y-2.5">
								<p className="text-xs font-semibold text-[var(--mui-text-muted)]">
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
					<div className="mui-sheet flex flex-col p-3.5 lg:sticky lg:top-[4.25rem] lg:max-h-[calc(100dvh-5.25rem)]">
						{/* Unmount desktop controls while the mobile drawer is open so only one set of cart controls exists in the DOM. */}
						{!mobileCartOpen ? renderCartLedger("desktop") : null}
					</div>
				</aside>
			</div>

			{cart.length > 0 || mobileCartOpen ? (
				<Drawer
					side="bottom"
					open={mobileCartOpen}
					onOpenChange={(open) => {
						if (open) setDrawerProductId(null);
						setMobileCartOpen(open);
					}}
				>
					{cart.length > 0 ? (
						<div className="fixed inset-x-3 bottom-18 z-20 lg:hidden">
							<DrawerTrigger className="mui-btn mui-btn-lg mui-btn-accent min-h-14 w-full justify-between px-4 py-3">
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
								className="h-1.5 w-11 rounded-full bg-[var(--mui-line-strong)]"
							/>
						</div>
						<div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-2 pb-2">
							<div>
								<DrawerTitle className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
									Ringkasan Belanja
								</DrawerTitle>
								<DrawerDescription className="text-xs text-[var(--mui-text-muted)]">
									Periksa item lalu pilih pembayaran di bawah.
								</DrawerDescription>
							</div>
							<DrawerClose
								aria-label="Tutup keranjang belanja"
								className="mui-btn mui-btn-quiet mui-btn-square"
							>
								<X className="h-4 w-4" aria-hidden="true" />
							</DrawerClose>
						</div>
						{mobileCartOpen ? renderCartLedger("drawer") : null}
					</DrawerContent>
				</Drawer>
			) : null}

			<Drawer
				side="bottom"
				open={Boolean(drawerProduct)}
				onOpenChange={(open) => {
					if (!open) {
						setDrawerProductId(null);
					}
				}}
			>
				<DrawerBackdrop />
				<DrawerContent>
					{drawerProduct ? (
						<>
							<div className="flex shrink-0 flex-col items-center pt-2.5">
								<div
									aria-hidden="true"
									className="h-1.5 w-11 rounded-full bg-[var(--mui-line-strong)]"
								/>
							</div>

							<div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--mui-line-hair)] px-4 pt-2 pb-3 sm:px-5">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-1.5">
										<DrawerTitle className="text-base font-bold tracking-tight text-[var(--mui-text-strong)]">
											{drawerProduct.name}
										</DrawerTitle>
										{drawerProduct.categoryId &&
										categoryNameById.get(drawerProduct.categoryId) ? (
											<span className="mui-badge min-h-5 px-1.5 py-0 text-[11px] font-medium">
												{categoryNameById.get(drawerProduct.categoryId)}
											</span>
										) : null}
										{drawerProduct.isLowStock ? (
											<StatusBadge tone="warn">Menipis</StatusBadge>
										) : null}
									</div>
									<DrawerDescription className="font-num mt-0.5 text-xs text-[var(--mui-text-muted)]">
										Stok: {drawerProduct.tierBreakdownText} (
										{drawerProduct.stockQtyDisplay}) · Tarif{" "}
										{pricingTier === "MEMBER" ? "Langganan" : "Umum"}
									</DrawerDescription>
								</div>
								<DrawerClose
									aria-label="Tutup pilihan satuan"
									className="mui-btn mui-btn-quiet mui-btn-square"
								>
									<X className="h-4 w-4" aria-hidden="true" />
								</DrawerClose>
							</div>

							<div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
								<div className="space-y-2">
									<p className="text-xs font-semibold text-[var(--mui-text-muted)]">
										Pilih Satuan
									</p>
									<ul className="space-y-2">
										{drawerProduct.units
											.filter((u) => u.isSellable)
											.map((u) => {
												const activePrice =
													pricingTier === "MEMBER" && u.priceMemberIdr
														? u.priceMemberIdr
														: u.priceRegularIdr;
												const qtyInCart =
													Number(
														cartUnitQtyMap.get(`${drawerProduct.id}:${u.id}`) ??
															0n,
													) / 1000;
												const hasMemberDiscount =
													pricingTier === "MEMBER" &&
													u.priceMemberIdr !== null &&
													u.priceMemberIdr !== u.priceRegularIdr;

												return (
													<li
														key={u.id}
														className={cn(
															"mui-sheet mui-sheet-flat flex items-center justify-between gap-3 rounded-[calc(var(--mui-radius-control-lg)*var(--corner-scale))] px-3.5 py-2.5",
															qtyInCart > 0 &&
																"bg-[var(--mui-success-surface)] shadow-[0_0_0_1px_var(--mui-success-line)]",
														)}
													>
														<div className="min-w-0">
															<p className="text-sm font-bold text-[var(--mui-text-strong)]">
																{u.unitName}
															</p>
															<p className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
																<span className="font-num text-sm font-bold text-[var(--mui-primary-text)]">
																	{formatIdrString(activePrice)}
																</span>
																{hasMemberDiscount ? (
																	<span className="font-num text-xs text-[var(--mui-text-muted)] line-through">
																		{formatIdrString(u.priceRegularIdr)}
																	</span>
																) : null}
															</p>
														</div>

														{qtyInCart > 0 ? (
															<div className="flex shrink-0 items-center gap-1.5">
																<UiButton
																	type="button"
																	aria-label={`Kurangi 1 ${u.unitName} ${drawerProduct.name}`}
																	onClick={() =>
																		decrementUnitInCart(drawerProduct.id, u.id)
																	}
																	className="mui-btn mui-btn-sm h-11 w-11 p-0"
																>
																	<Minus
																		className="h-4 w-4"
																		aria-hidden="true"
																	/>
																</UiButton>
																<span className="font-num min-w-8 text-center text-sm font-bold text-[var(--mui-text-strong)]">
																	{qtyInCart}
																</span>
																<UiButton
																	type="button"
																	aria-label={`Tambah 1 ${u.unitName} ${drawerProduct.name}`}
																	onClick={() =>
																		addUnitToCart(drawerProduct, u)
																	}
																	className="mui-btn mui-btn-sm mui-btn-primary h-11 w-11 p-0"
																>
																	<Plus
																		className="h-4 w-4"
																		aria-hidden="true"
																	/>
																</UiButton>
															</div>
														) : (
															<UiButton
																type="button"
																onClick={() => addUnitToCart(drawerProduct, u)}
																className="mui-btn mui-btn-sm mui-btn-primary shrink-0 px-3.5 text-xs"
															>
																<Plus
																	className="h-3.5 w-3.5"
																	aria-hidden="true"
																/>
																<span>Tambah</span>
																<span className="sr-only">
																	{" "}
																	{drawerProduct.name} {u.unitName}
																</span>
															</UiButton>
														)}
													</li>
												);
											})}
									</ul>
								</div>

								{drawerProduct.productType === "BULK_CURAH" ? (
									<div className="mui-tray space-y-3 p-3.5">
										<div className="flex items-center justify-between gap-2">
											<div className="flex items-center gap-2">
												<Scale
													className="h-4 w-4 text-[var(--mui-success)]"
													aria-hidden="true"
												/>
												<h3 className="text-sm font-bold text-[var(--mui-text-strong)]">
													Penjualan Curah: {drawerProduct.name}
												</h3>
											</div>
											{(cartBulkCountMap.get(drawerProduct.id) ?? 0) > 0 ? (
												<span className="mui-badge mui-badge-profit font-num min-h-5 px-1.5 py-0 text-[11px]">
													x{cartBulkCountMap.get(drawerProduct.id)} curah
												</span>
											) : null}
										</div>

										<Field className="space-y-1.5">
											<FieldLabel className="text-xs font-semibold text-[var(--mui-text-strong)]">
												Nominal Beli Curah (Rp)
											</FieldLabel>
											<Input
												type="text"
												inputMode="numeric"
												value={bulkNominalInput}
												onValueChange={(val) =>
													setBulkNominalInput(val.replace(/[^0-9]/g, ""))
												}
												className="mui-input font-num text-base font-bold"
											/>
											{(() => {
												const estimate = formatBulkEstimate(
													bulkNominalInput,
													drawerProduct,
													pricingTier,
												);
												return estimate ? (
													<FieldDescription className="mui-alert mui-alert-profit font-num px-3 py-2 text-xs font-semibold">
														{estimate}
													</FieldDescription>
												) : null;
											})()}
										</Field>

										<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
											{BULK_PRESETS.map((preset) => (
												<UiButton
													key={preset.value}
													type="button"
													onClick={() => setBulkNominalInput(preset.value)}
													className={cn(
														"mui-btn mui-btn-sm font-num px-2 text-xs",
														bulkNominalInput === preset.value &&
															"mui-btn-primary",
													)}
												>
													<span className="sr-only">Nominal </span>
													{preset.short}
												</UiButton>
											))}
										</div>

										<UiButton
											type="button"
											onClick={() => {
												const cleaned = bulkNominalInput.replace(/[^0-9]/g, "");
												if (cleaned && BigInt(cleaned) > 0n) {
													addBulkRupiahToCart(drawerProduct, BigInt(cleaned));
													setDrawerProductId(null);
												}
											}}
											className="mui-btn mui-btn-md mui-btn-accent w-full"
										>
											Masukkan Curah ke Keranjang
										</UiButton>
									</div>
								) : null}
							</div>

							<div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--mui-line-hair)] bg-[var(--mui-surface-tray)] px-4 py-3 sm:px-5">
								<div className="min-w-0">
									<p className="text-xs text-[var(--mui-text-muted)]">
										Keranjang ({cart.length} item)
									</p>
									<p className="font-num text-sm font-bold text-[var(--mui-text-strong)]">
										{formatIdrString(cartTotalIdr)}
									</p>
								</div>
								<DrawerClose className="mui-btn mui-btn-md mui-btn-primary">
									Selesai
								</DrawerClose>
							</div>
						</>
					) : null}
				</DrawerContent>
			</Drawer>
		</div>
	);
}
