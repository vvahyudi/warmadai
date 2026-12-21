import { createServerFn } from "@tanstack/react-start";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { withDb } from "#/db";
import { stores, users } from "#/db/schema";
import {
	authenticateWithPin,
	clearSessionCookie,
	getCurrentSession,
} from "#/server/auth";

export const listLoginProfilesFn = createServerFn({ method: "GET" }).handler(
	async () => {
		return withDb(async (db) => {
			const [store] = await db.select().from(stores).limit(1);
			const profileRows = await db
				.select({
					id: users.id,
					username: users.username,
					displayName: users.displayName,
					role: users.role,
				})
				.from(users)
				.where(eq(users.isActive, true))
				.orderBy(asc(users.role), asc(users.displayName));

			return {
				storeName: store?.name ?? "Warmadai",
				profiles: profileRows,
			};
		});
	},
);

export const getSessionFn = createServerFn({ method: "GET" }).handler(
	async () => {
		return getCurrentSession();
	},
);

const loginPinInputSchema = z.object({
	username: z.string().min(2).max(60),
	pin: z.string().regex(/^\d{6}$/, "PIN harus tepat 6 digit angka"),
});

export const loginPinFn = createServerFn({ method: "POST" })
	.validator(loginPinInputSchema)
	.handler(async ({ data }) => {
		const session = await authenticateWithPin(data);
		return session;
	});

export const logoutFn = createServerFn({ method: "POST" }).handler(async () => {
	clearSessionCookie();
	return { ok: true };
});
