import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	type KasirCheckoutPayload,
	type KasirCheckoutResult,
	type KasirCreateCustomerInput,
	KasirPosWorkspace,
} from "#/components/pos/KasirPosWorkspace";
import { ErrorPanel, LoadingPanel } from "#/components/ui";
import { createUuid } from "#/lib/format";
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

type CatalogBundle = Awaited<ReturnType<typeof getCatalogBundleFn>>;

function KasirPosPage() {
	const queryClient = useQueryClient();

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

	const handleCheckout = async (
		payload: KasirCheckoutPayload,
	): Promise<KasirCheckoutResult> => {
		const clientTxId = createUuid();
		const totalIdr =
			payload.paymentMethod === "CASH"
				? payload.cashAmountIdr
				: payload.paymentMethod === "QRIS_TRANSFER"
					? payload.qrisAmountIdr
					: payload.kasbonAmountIdr;
		const changeIdr =
			payload.paymentMethod === "CASH" &&
			BigInt(payload.cashReceivedIdr) > BigInt(totalIdr)
				? (BigInt(payload.cashReceivedIdr) - BigInt(totalIdr)).toString()
				: "0";

		if (typeof navigator !== "undefined" && !navigator.onLine) {
			await enqueueOfflineTx({
				clientTxId,
				type: "SALE_CHECKOUT",
				occurredAt: new Date().toISOString(),
				payload,
			});
			return {
				status: "offline",
				totalIdr,
				changeIdr,
				offlineReason: "offline",
			};
		}

		try {
			const res = await checkoutSaleFn({
				data: { clientTxId, ...payload },
			});
			void queryClient.invalidateQueries({ queryKey: ["pos"] });
			return {
				status: "online",
				receiptNo: res.receiptNo,
				totalIdr: res.totalIdr,
				changeIdr: res.changeIdr,
				autoBreakMessages: res.autoBreakMessages,
			};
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
				return {
					status: "offline",
					totalIdr,
					changeIdr,
					offlineReason: "network",
				};
			}
			throw err;
		}
	};

	const handleCreateCustomer = async (input: KasirCreateCustomerInput) => {
		const res = await upsertCustomerFn({ data: input });
		await queryClient.invalidateQueries({ queryKey: ["pos", "catalog"] });
		return { id: res.id };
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

	return (
		<KasirPosWorkspace
			catalog={catalog}
			activeShift={shiftData?.activeShift}
			onCheckout={handleCheckout}
			onCreateCustomer={handleCreateCustomer}
			openShiftAction={
				<Link
					to="/kasir/shift"
					className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl [background:var(--gradient-brand)] px-4 py-2 text-sm font-bold text-white shadow-[var(--shadow-brand)] hover:[background:var(--gradient-brand-hover)]"
				>
					Buka Shift Sekarang
				</Link>
			}
		/>
	);
}
