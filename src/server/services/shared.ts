import { and, eq, inArray } from "drizzle-orm";
import type { WarmadaiDb } from "#/db";
import {
	accountingPeriods,
	auditLogs,
	wallets,
	walletTransactions,
} from "#/db/schema";
import type {
	ExpenseCategory,
	WalletCode,
	WalletTxType,
} from "#/domain/ledger";
import { toJsonSafe } from "#/domain/money";

export type DbTx = Parameters<Parameters<WarmadaiDb["transaction"]>[0]>[0];

export async function getActivePeriodOrThrow(tx: DbTx, storeId: string) {
	const [period] = await tx
		.select()
		.from(accountingPeriods)
		.where(
			and(
				eq(accountingPeriods.storeId, storeId),
				inArray(accountingPeriods.status, ["OPEN", "CLOSING_DRAFT"]),
			),
		)
		.limit(1);

	if (!period) {
		throw new Error("Tidak ada periode akuntansi aktif untuk warung ini.");
	}
	return period;
}

export async function getWalletByCodeOrThrow(
	tx: DbTx,
	storeId: string,
	code: WalletCode,
) {
	const [wallet] = await tx
		.select()
		.from(wallets)
		.where(and(eq(wallets.storeId, storeId), eq(wallets.code, code)))
		.limit(1);

	if (!wallet) {
		throw new Error(`Dompet ${code} tidak ditemukan.`);
	}
	return wallet;
}

export async function getWalletByIdOrThrow(
	tx: DbTx,
	storeId: string,
	walletId: string,
) {
	const [wallet] = await tx
		.select()
		.from(wallets)
		.where(and(eq(wallets.storeId, storeId), eq(wallets.id, walletId)))
		.limit(1);

	if (!wallet) {
		throw new Error("Dompet tidak ditemukan.");
	}
	return wallet;
}

export async function postWalletEntry(
	tx: DbTx,
	params: {
		storeId: string;
		periodId: string;
		shiftId?: string | null;
		walletId: string;
		transferGroupId?: string | null;
		txType: WalletTxType;
		amountSignedIdr: bigint;
		transferStatus?: "CONFIRMED" | "PENDING_CONFIRMATION";
		expenseCategory?: ExpenseCategory | null;
		refType?: string;
		refId?: string | null;
		reversalOfId?: string | null;
		clientTxId?: string | null;
		actorUserId: string;
		notes?: string;
		occurredAt?: Date;
	},
) {
	const [wallet] = await tx
		.select()
		.from(wallets)
		.where(
			and(eq(wallets.id, params.walletId), eq(wallets.storeId, params.storeId)),
		)
		.limit(1);

	if (!wallet) {
		throw new Error("Dompet tujuan transaksi tidak ditemukan.");
	}

	const nextBalance = wallet.balanceIdr + params.amountSignedIdr;
	await tx
		.update(wallets)
		.set({ balanceIdr: nextBalance, updatedAt: new Date() })
		.where(eq(wallets.id, wallet.id));

	const [entry] = await tx
		.insert(walletTransactions)
		.values({
			storeId: params.storeId,
			periodId: params.periodId,
			shiftId: params.shiftId ?? null,
			walletId: wallet.id,
			transferGroupId: params.transferGroupId ?? null,
			txType: params.txType,
			amountSignedIdr: params.amountSignedIdr,
			balanceAfterIdr: nextBalance,
			transferStatus: params.transferStatus ?? "CONFIRMED",
			expenseCategory: params.expenseCategory ?? null,
			refType: params.refType ?? "",
			refId: params.refId ?? null,
			reversalOfId: params.reversalOfId ?? null,
			clientTxId: params.clientTxId ?? null,
			actorUserId: params.actorUserId,
			notes: params.notes ?? "",
			occurredAt: params.occurredAt ?? new Date(),
		})
		.returning();

	return { entry, balanceAfterIdr: nextBalance };
}

export async function recordAuditLog(
	tx: DbTx,
	params: {
		storeId: string;
		entityType: string;
		entityId: string;
		action:
			| "CREATE"
			| "UPDATE"
			| "VOID"
			| "REVERSAL"
			| "FINALIZE"
			| "CONFIRM_TRANSFER"
			| "CONFIG_CHANGE";
		actorUserId: string;
		reason?: string;
		beforeSnapshot?: unknown;
		afterSnapshot?: unknown;
	},
) {
	await tx.insert(auditLogs).values({
		storeId: params.storeId,
		entityType: params.entityType,
		entityId: params.entityId,
		action: params.action,
		actorUserId: params.actorUserId,
		reason: params.reason ?? "",
		beforeSnapshot:
			params.beforeSnapshot !== undefined
				? toJsonSafe(params.beforeSnapshot)
				: null,
		afterSnapshot:
			params.afterSnapshot !== undefined
				? toJsonSafe(params.afterSnapshot)
				: null,
	});
}

export function generateDocNo(prefix: string): string {
	const now = new Date();
	const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
	const rand = Math.floor(1000 + Math.random() * 9000);
	return `${prefix}-${ymd}-${rand}`;
}
