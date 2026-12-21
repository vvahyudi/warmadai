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
