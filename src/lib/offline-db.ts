import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { OfflineQueueItem } from "#/domain/offline-sync";
import { createUuid } from "./format";

interface WarmadaiOfflineSchema extends DBSchema {
	catalog_cache: {
		key: string;
		value: {
			key: string;
			savedAt: string;
			data: unknown;
		};
	};
	offline_queue: {
		key: string;
		value: OfflineQueueItem & {
			enqueuedAt: string;
			retryCount: number;
			lastError?: string;
		};
		indexes: { "by-enqueued": string };
	};
}

let dbPromise: Promise<IDBPDatabase<WarmadaiOfflineSchema>> | null = null;

function getDb() {
	if (typeof window === "undefined") {
		return null;
	}
	if (!dbPromise) {
		dbPromise = openDB<WarmadaiOfflineSchema>("warmadai-pos-offline-v1", 1, {
			upgrade(db) {
				if (!db.objectStoreNames.contains("catalog_cache")) {
					db.createObjectStore("catalog_cache", { keyPath: "key" });
				}
				if (!db.objectStoreNames.contains("offline_queue")) {
					const q = db.createObjectStore("offline_queue", {
						keyPath: "clientTxId",
					});
					q.createIndex("by-enqueued", "enqueuedAt");
				}
			},
		});
	}
	return dbPromise;
}

export async function saveCatalogSnapshotOffline(data: unknown): Promise<void> {
	const db = await getDb();
	if (!db) return;
	await db.put("catalog_cache", {
		key: "active_catalog",
		savedAt: new Date().toISOString(),
		data,
	});
}

export async function loadCatalogSnapshotOffline<T>(): Promise<T | null> {
	const db = await getDb();
	if (!db) return null;
	const row = await db.get("catalog_cache", "active_catalog");
	return (row?.data as T) ?? null;
}

export async function enqueueOfflineTx(item: OfflineQueueItem): Promise<void> {
	const db = await getDb();
	if (!db) return;
	await db.put("offline_queue", {
		...item,
		enqueuedAt: new Date().toISOString(),
		retryCount: 0,
	});
}

export async function listOfflineQueue(): Promise<
	Array<
		OfflineQueueItem & {
			enqueuedAt: string;
			retryCount: number;
			lastError?: string;
		}
	>
> {
	const db = await getDb();
	if (!db) return [];
	return db.getAllFromIndex("offline_queue", "by-enqueued");
}

export async function removeOfflineTx(clientTxId: string): Promise<void> {
	const db = await getDb();
	if (!db) return;
	await db.delete("offline_queue", clientTxId);
}

export async function markOfflineTxError(
	clientTxId: string,
	errorMsg: string,
): Promise<void> {
	const db = await getDb();
	if (!db) return;
	const row = await db.get("offline_queue", clientTxId);
	if (!row) return;
	await db.put("offline_queue", {
		...row,
		retryCount: row.retryCount + 1,
		lastError: errorMsg,
	});
}

export async function clearOfflineStorage(): Promise<void> {
	const db = await getDb();
	if (!db) return;
	await db.clear("catalog_cache");
	await db.clear("offline_queue");
}

export function getOrCreateDeviceId(): string {
	if (typeof window === "undefined") return "server";
	const key = "warmadai_device_id";
	let id = window.localStorage.getItem(key);
	if (!id) {
		id = `dev-${createUuid().slice(0, 12)}`;
		window.localStorage.setItem(key, id);
	}
	return id;
}
