export function createUuid(): string {
	if (
		typeof globalThis.crypto !== "undefined" &&
		typeof globalThis.crypto.randomUUID === "function"
	) {
		return globalThis.crypto.randomUUID();
	}
	const bytes = new Uint8Array(16);
	if (
		typeof globalThis.crypto !== "undefined" &&
		typeof globalThis.crypto.getRandomValues === "function"
	) {
		globalThis.crypto.getRandomValues(bytes);
	} else {
		for (let i = 0; i < 16; i++) {
			bytes[i] = Math.floor(Math.random() * 256);
		}
	}
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
		"",
	);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function compressImageToDataUrl(
	file: File,
	maxDimension = 1200,
	quality = 0.72,
): Promise<string> {
	const bitmap = await createImageBitmap(file);
	const scale = Math.min(
		1,
		maxDimension / Math.max(bitmap.width, bitmap.height),
	);
	const width = Math.max(1, Math.round(bitmap.width * scale));
	const height = Math.max(1, Math.round(bitmap.height * scale));

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		throw new Error("Canvas tidak tersedia untuk kompresi gambar.");
	}
	ctx.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();

	const webp = canvas.toDataURL("image/webp", quality);
	if (webp.startsWith("data:image/webp")) {
		return webp;
	}
	return canvas.toDataURL("image/jpeg", quality);
}

export function formatIdrString(val: string | bigint | number): string {
	const big =
		typeof val === "bigint"
			? val
			: typeof val === "number"
				? BigInt(Math.round(val))
				: BigInt(val || "0");
	const neg = big < 0n;
	const abs = neg ? -big : big;
	const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	return `${neg ? "-Rp " : "Rp "}${formatted}`;
}

export function formatDateTimeWib(iso: string): string {
	const d = new Date(iso);
	return new Intl.DateTimeFormat("id-ID", {
		timeZone: "Asia/Jakarta",
		day: "2-digit",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(d);
}

export function formatTimeWib(iso: string): string {
	const d = new Date(iso);
	return new Intl.DateTimeFormat("id-ID", {
		timeZone: "Asia/Jakarta",
		hour: "2-digit",
		minute: "2-digit",
	}).format(d);
}
