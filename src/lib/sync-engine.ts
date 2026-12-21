import { useCallback, useEffect, useRef, useState } from "react";
import { syncOfflineBatchFn } from "#/server/fn/pos.fn";
import { createUuid } from "./format";
import {
	getOrCreateDeviceId,
	listOfflineQueue,
	markOfflineTxError,
	removeOfflineTx,
} from "./offline-db";

export function useOfflineSync(onSynced?: () => void) {
	const [isOnline, setIsOnline] = useState<boolean>(() =>
		typeof navigator !== "undefined" ? navigator.onLine : true,
	);
	const [pendingCount, setPendingCount] = useState<number>(0);
	const [isSyncing, setIsSyncing] = useState<boolean>(false);
	const [lastSyncNote, setLastSyncNote] = useState<string | null>(null);
	const syncingRef = useRef(false);

	const refreshCount = useCallback(async () => {
		const rows = await listOfflineQueue();
		setPendingCount(rows.length);
		return rows;
	}, []);

	const flushQueue = useCallback(async () => {
		if (typeof navigator !== "undefined" && !navigator.onLine) {
			return;
		}
		if (syncingRef.current) {
			return;
		}

		const items = await listOfflineQueue();
		setPendingCount(items.length);
		if (items.length === 0) {
			return;
		}

		syncingRef.current = true;
		setIsSyncing(true);
		try {
			const res = await syncOfflineBatchFn({
				data: {
					batchClientId: createUuid(),
					deviceId: getOrCreateDeviceId(),
					items: items.map((i) => ({
						clientTxId: i.clientTxId,
						type: i.type,
						occurredAt: i.occurredAt,
						payload: i.payload,
					})),
				},
			});

			for (const r of res.results) {
				if (r.status === "ACCEPTED" || r.status === "DUPLICATE") {
					await removeOfflineTx(r.clientTxId);
				} else if (r.error) {
					await markOfflineTxError(r.clientTxId, r.error);
				}
			}

			const remaining = await refreshCount();
			setLastSyncNote(
				res.acceptedCount > 0
					? `${res.acceptedCount} transaksi offline berhasil disinkronkan${res.warningCount > 0 ? ` (${res.warningCount} peringatan stok)` : ""}.`
					: remaining.length === 0
						? "Semua antrean sinkron."
						: null,
			);
			onSynced?.();
		} catch (err) {
			setLastSyncNote(
				err instanceof Error ? err.message : "Sinkronisasi tertunda.",
			);
		} finally {
			syncingRef.current = false;
			setIsSyncing(false);
		}
	}, [onSynced, refreshCount]);

	useEffect(() => {
		void refreshCount();
		const handleOnline = () => {
			setIsOnline(true);
			void flushQueue();
		};
		const handleOffline = () => {
			setIsOnline(false);
		};
		window.addEventListener("online", handleOnline);
		window.addEventListener("offline", handleOffline);

		const timer = window.setInterval(() => {
			if (navigator.onLine) {
				void flushQueue();
			}
		}, 15_000);

		return () => {
			window.removeEventListener("online", handleOnline);
			window.removeEventListener("offline", handleOffline);
			window.clearInterval(timer);
		};
	}, [flushQueue, refreshCount]);

	return {
		isOnline,
		pendingCount,
		isSyncing,
		lastSyncNote,
		refreshCount,
		flushQueue,
	};
}
