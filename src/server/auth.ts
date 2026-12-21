import {
	deleteCookie,
	getCookie,
	getRequestHeader,
	getRequestIP,
	getRequestProtocol,
	setCookie,
} from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import { withDb } from "#/db";
import { pinLoginAttempts, users } from "#/db/schema";

export interface AuthSession {
	userId: string;
	storeId: string;
	role: "JURAGAN" | "PENJAGA";
	username: string;
	displayName: string;
	pinVersion: number;
	exp: number;
}

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const PBKDF2_ITERATIONS = 60_000;

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
	return Array.from(bytes)
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

function fromHex(hex: string): Uint8Array {
	const out = new Uint8Array(hex.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return out;
}

function toBase64Url(input: Uint8Array): string {
	let binary = "";
	for (const b of input) {
		binary += String.fromCharCode(b);
	}
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array {
	const padded = str.replace(/-/g, "+").replace(/_/g, "/");
	const padLen = (4 - (padded.length % 4)) % 4;
	const binary = atob(padded + "=".repeat(padLen));
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		out[i] = binary.charCodeAt(i);
	}
	return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}

function getSessionSecret(): string {
	const secret = process.env.SESSION_SECRET;
	if (!secret || secret.length < 16) {
		throw new Error(
			"SESSION_SECRET minimal 16 karakter wajib diatur di server",
		);
	}
	return secret;
}

export async function hashPin(
	pin: string,
	existingSaltHex?: string,
): Promise<{ hashHex: string; saltHex: string }> {
	const saltBytes = existingSaltHex
		? fromHex(existingSaltHex)
		: crypto.getRandomValues(new Uint8Array(16));
	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		encoder.encode(pin),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const derivedBits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			salt: saltBytes.buffer as ArrayBuffer,
			iterations: PBKDF2_ITERATIONS,
			hash: "SHA-256",
		},
		keyMaterial,
		256,
	);
	return {
		hashHex: toHex(new Uint8Array(derivedBits)),
		saltHex: toHex(saltBytes),
	};
}

export async function verifyPin(
	pin: string,
	storedHashHex: string,
	storedSaltHex: string,
): Promise<boolean> {
	const { hashHex } = await hashPin(pin, storedSaltHex);
	return timingSafeEqualBytes(fromHex(hashHex), fromHex(storedHashHex));
}

async function signPayload(payloadB64: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(getSessionSecret()),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
	return toBase64Url(new Uint8Array(sig));
}

export async function createSessionToken(
	session: AuthSession,
): Promise<string> {
	const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(session)));
	const signature = await signPayload(payloadB64);
	return `${payloadB64}.${signature}`;
}

export async function verifySessionToken(
	token: string,
): Promise<AuthSession | null> {
	const parts = token.split(".");
	if (parts.length !== 2) {
		return null;
	}
	const [payloadB64, sigB64] = parts;
	const expectedSig = await signPayload(payloadB64);
	if (
		!timingSafeEqualBytes(encoder.encode(sigB64), encoder.encode(expectedSig))
	) {
		return null;
	}
	try {
		const decoded = JSON.parse(
			new TextDecoder().decode(fromBase64Url(payloadB64)),
		) as AuthSession;
		if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
			return null;
		}
		return decoded;
	} catch {
		return null;
	}
}

function getCookieNameAndSecure(): { name: string; secure: boolean } {
	const proto = getRequestProtocol();
	const secure = proto === "https";
	return {
		name: secure ? "__Host-warmadai_session" : "warmadai_session",
		secure,
	};
}

export async function setSessionCookie(session: AuthSession): Promise<void> {
	const token = await createSessionToken(session);
	const { name, secure } = getCookieNameAndSecure();
	setCookie(name, token, {
		httpOnly: true,
		secure,
		sameSite: "lax",
		path: "/",
		maxAge: SESSION_TTL_SECONDS,
	});
}

export function clearSessionCookie(): void {
	const { name, secure } = getCookieNameAndSecure();
	deleteCookie(name, {
		httpOnly: true,
		secure,
		sameSite: "lax",
		path: "/",
	});
}

export async function hashClientIp(): Promise<string> {
	const cfIp = getRequestHeader("cf-connecting-ip");
	const rawIp = cfIp ?? getRequestIP({ xForwardedFor: true }) ?? "local";
	const digest = await crypto.subtle.digest(
		"SHA-256",
		encoder.encode(`${rawIp}:${getSessionSecret()}`),
	);
	return toHex(new Uint8Array(digest)).slice(0, 32);
}

export async function getCurrentSession(): Promise<AuthSession | null> {
	const token =
		getCookie("__Host-warmadai_session") ?? getCookie("warmadai_session");
	if (!token) {
		return null;
	}
	const parsed = await verifySessionToken(token);
	if (!parsed) {
		return null;
	}

	const user = await withDb(async (db) => {
		const rows = await db
			.select({
				id: users.id,
				storeId: users.storeId,
				role: users.role,
				username: users.username,
				displayName: users.displayName,
				pinVersion: users.pinVersion,
				isActive: users.isActive,
			})
			.from(users)
			.where(eq(users.id, parsed.userId))
			.limit(1);
		return rows[0] ?? null;
	});

	if (!user || !user.isActive || user.pinVersion !== parsed.pinVersion) {
		return null;
	}

	return {
		userId: user.id,
		storeId: user.storeId,
		role: user.role,
		username: user.username,
		displayName: user.displayName,
		pinVersion: user.pinVersion,
		exp: parsed.exp,
	};
}

export async function requireSession(): Promise<AuthSession> {
	const session = await getCurrentSession();
	if (!session) {
		throw new Error(
			"UNAUTHORIZED: Sesi berakhir, silakan masuk ulang dengan PIN.",
		);
	}
	return session;
}

export async function requireJuragan(): Promise<AuthSession> {
	const session = await requireSession();
	if (session.role !== "JURAGAN") {
		throw new Error("FORBIDDEN: Aksi ini khusus akun Juragan.");
	}
	return session;
}

export async function authenticateWithPin(params: {
	username: string;
	pin: string;
}): Promise<AuthSession> {
	const ipHash = await hashClientIp();
	const normalizedUsername = params.username.trim().toLowerCase();

	return withDb(async (db) => {
		const [attempt] = await db
			.select()
			.from(pinLoginAttempts)
			.where(
				and(
					eq(pinLoginAttempts.ipHash, ipHash),
					eq(pinLoginAttempts.username, normalizedUsername),
				),
			)
			.limit(1);

		const now = new Date();
		if (attempt?.lockedUntil && attempt.lockedUntil > now) {
			const minsLeft = Math.ceil(
				(attempt.lockedUntil.getTime() - now.getTime()) / 60_000,
			);
			throw new Error(
				`Terlalu banyak percobaan PIN salah. Coba lagi dalam ${minsLeft} menit.`,
			);
		}

		const [user] = await db
			.select()
			.from(users)
			.where(
				and(eq(users.username, normalizedUsername), eq(users.isActive, true)),
			)
			.limit(1);

		const isValid = user
			? await verifyPin(params.pin, user.pinHash, user.pinSalt)
			: false;

		if (!user || !isValid) {
			const nextFailed = (attempt?.failedCount ?? 0) + 1;
			const lockedUntil =
				nextFailed >= MAX_FAILED_ATTEMPTS
					? new Date(now.getTime() + LOCKOUT_MINUTES * 60_000)
					: null;

			await db
				.insert(pinLoginAttempts)
				.values({
					ipHash,
					username: normalizedUsername,
					failedCount: nextFailed,
					lockedUntil,
					lastAttemptAt: now,
				})
				.onConflictDoUpdate({
					target: [pinLoginAttempts.ipHash, pinLoginAttempts.username],
					set: {
						failedCount: nextFailed,
						lockedUntil,
						lastAttemptAt: now,
					},
				});

			const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - nextFailed);
			throw new Error(
				remaining > 0
					? `PIN salah. Sisa ${remaining} percobaan sebelum terkunci sementara.`
					: `Akun terkunci sementara ${LOCKOUT_MINUTES} menit karena 5 kali PIN salah.`,
			);
		}

		if (attempt) {
			await db
				.update(pinLoginAttempts)
				.set({ failedCount: 0, lockedUntil: null, lastAttemptAt: now })
				.where(eq(pinLoginAttempts.id, attempt.id));
		}

		const session: AuthSession = {
			userId: user.id,
			storeId: user.storeId,
			role: user.role,
			username: user.username,
			displayName: user.displayName,
			pinVersion: user.pinVersion,
			exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
		};

		await setSessionCookie(session);
		return session;
	});
}
