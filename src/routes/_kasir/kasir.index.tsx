import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	CheckCircle2,
	Minus,
	Plus,
	Search,
	ShoppingCart,
	Trash2,
	UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { formatIdrString } from "#/lib/format";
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

function KasirPosPage() {
	const queryClient = useQueryClient();
	const [search, setSearch] = useState("");
	const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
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

	const productById = useMemo(
		() => new Map((catalog?.products ?? []).map((p) => [p.id, p])),
		[catalog],
	);

	const filteredProducts = useMemo(() => {
		const q = search.trim().toLowerCase();
		return (catalog?.products ?? []).filter((p) => {
			if (!p.isActive) return false;
			if (selectedCategoryId !== "ALL" && p.categoryId !== selectedCategoryId) {
				return false;
			}
			if (!q) return true;
			const unitBarcodeMatch = p.units.some((u) =>
				(u.barcode ?? "").toLowerCase().includes(q),
			);
			return (
				p.name.toLowerCase().includes(q) ||
				p.skuCode.toLowerCase().includes(q) ||
				(p.barcode ?? "").toLowerCase().includes(q) ||
				unitBarcodeMatch
			);
		});
	}, [catalog, search, selectedCategoryId]);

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

		const clientTxId = crypto.randomUUID();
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
				<section className="space-y-4 lg:col-span-8">
					<div>
						<div className="flex items-center justify-between gap-2">
							<h1 className="text-lg font-bold text-[var(--ink-primary)]">
								Quick-Pad 1-Tap ({catalog.quickPads.length})
							</h1>
							<span className="text-xs text-[var(--ink-muted)]">
								Ketuk langsung masuk keranjang
							</span>
						</div>

						{catalog.quickPads.length === 0 ? (
							<EmptyPanel
								title="Quick-Pad belum diatur"
								description="Atur hingga 30 produk paling laris dari Mode Juragan > Katalog agar kasir bisa 1-tap checkout."
							/>
						) : (
							<div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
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

									return (
										<button
											key={qp.id}
											type="button"
											onClick={() => handleQuickPadTap(qp)}
											className="flex min-h-20 flex-col justify-between rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)]/40 active:scale-[0.98]"
										>
											<span className="line-clamp-2 text-sm font-bold leading-snug text-[var(--ink-primary)]">
												{qp.label}
											</span>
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

					<Card className="space-y-3">
						<div className="flex flex-col gap-2 sm:flex-row">
							<div className="relative flex-1">
								<Search
									className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
									aria-hidden="true"
								/>
								<label htmlFor="pos-search" className="sr-only">
									Cari produk atau scan barcode
								</label>
								<input
									id="pos-search"
									type="search"
									value={search}
									onChange={(e) => setSearch(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											handleBarcodeEnter();
										}
									}}
									placeholder="Cari nama barang, SKU, atau scan barcode (Enter)..."
									className={`${inputClass} pl-9`}
								/>
							</div>
						</div>

						<div className="flex flex-wrap gap-1.5">
							<button
								type="button"
								onClick={() => setSelectedCategoryId("ALL")}
								aria-pressed={selectedCategoryId === "ALL"}
								className={`min-h-10 rounded-lg border px-3 text-xs font-semibold ${
									selectedCategoryId === "ALL"
										? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
										: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
								}`}
							>
								Semua ({catalog.products.length})
							</button>
							{catalog.categories.map((cat) => (
								<button
									key={cat.id}
									type="button"
									onClick={() => setSelectedCategoryId(cat.id)}
									aria-pressed={selectedCategoryId === cat.id}
									className={`min-h-10 rounded-lg border px-3 text-xs font-semibold ${
										selectedCategoryId === cat.id
											? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
											: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
									}`}
								>
									{cat.name}
								</button>
							))}
						</div>

						<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
							{filteredProducts.map((product) => (
								<div
									key={product.id}
									className="flex flex-col justify-between gap-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3"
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
												return (
													<button
														key={u.id}
														type="button"
														onClick={() => addUnitToCart(product, u)}
														className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--brand-primary)]"
													>
														<span>+ {u.unitName}</span>{" "}
														<span className="font-num text-[var(--brand-primary-text)]">
															{formatIdrString(price)}
														</span>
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
												className="min-h-11 rounded-lg border border-[var(--accent-profit)] bg-[var(--accent-tint)] px-2.5 py-1.5 text-xs font-bold text-[var(--accent-profit-text)]"
											>
												Curah Rp
											</button>
										) : null}
									</div>
								</div>
							))}
						</div>
					</Card>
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
