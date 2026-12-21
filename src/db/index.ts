import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

export type WarmadaiDb = NeonDatabase<typeof schema>;

function resolveDatabaseUrl(explicitUrl?: string): string {
	const url = explicitUrl ?? process.env.DATABASE_URL;
	if (!url) {
		throw new Error("DATABASE_URL belum diatur di environment server");
	}
	return url;
}

// Per-request stateless Pool avoids cross-request I/O sharing in Cloudflare Workers.
export async function withDb<T>(
	fn: (db: WarmadaiDb) => Promise<T>,
	databaseUrl?: string,
): Promise<T> {
	const pool = new Pool({ connectionString: resolveDatabaseUrl(databaseUrl) });
	const db = drizzle(pool, { schema });
	try {
		return await fn(db);
	} finally {
		await pool.end();
	}
}

export async function withDbTransaction<T>(
	fn: (
		tx: Parameters<Parameters<WarmadaiDb["transaction"]>[0]>[0],
	) => Promise<T>,
	databaseUrl?: string,
): Promise<T> {
	return withDb((db) => db.transaction(fn), databaseUrl);
}

export { schema };
