import { formatBpsPercent } from "#/domain/money";
import { formatDateTimeWib, formatIdrString } from "./format";

export async function downloadClosingHandoverPdf(data: {
	storeName: string;
	periodCode: string;
	startAt: string;
	endAt: string;
	openingCapitalIdr: string;
	posNetProfitIdr: string;
	realNetProfitIdr: string;
	stockVarianceIdr: string;
	cashVarianceIdr: string;
	badDebtWriteoffIdr: string;
	shrinkageRateBps: number;
	juraganProfitShareIdr: string;
	rentReimbursementIdr: string;
	juraganEntitlementIdr: string;
	juraganRealizedWithdrawalIdr: string;
	retainedEarningsAdditionIdr: string;
	nextOpeningCapitalIdr: string;
	keeperSettlements: Array<{
		keeperName: string;
		grossEntitlementIdr: string;
		totalBonIdr: string;
		netCashPayoutIdr: string;
		carryoverDebtIdr: string;
	}>;
}) {
	const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
		import("jspdf"),
		import("jspdf-autotable"),
	]);

	const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
	doc.setFont("helvetica", "bold");
	doc.setFontSize(15);
	doc.text(`BERITA ACARA TUTUP BUKU & BAGI HASIL`, 14, 18);

	doc.setFont("helvetica", "normal");
	doc.setFontSize(10);
	doc.text(`Warung: ${data.storeName}`, 14, 25);
	doc.text(
		`Periode: ${data.periodCode} (${formatDateTimeWib(data.startAt)} s/d ${formatDateTimeWib(data.endAt)})`,
		14,
		31,
	);

	autoTable(doc, {
		startY: 37,
		head: [["Komponen Rekonsiliasi Dual-View", "Nominal"]],
		body: [
			["Modal Awal Periode", formatIdrString(data.openingCapitalIdr)],
			["Laba Bersih POS (Metode 1)", formatIdrString(data.posNetProfitIdr)],
			[
				"Laba Bersih Riil / Cek Aset (Metode 2)",
				formatIdrString(data.realNetProfitIdr),
			],
			["Selisih Stok (Opname)", formatIdrString(data.stockVarianceIdr)],
			["Selisih Kas Fisik Laci", formatIdrString(data.cashVarianceIdr)],
			["Penghapusan Kasbon Macet", formatIdrString(data.badDebtWriteoffIdr)],
			[
				"Rasio Kebocoran (Shrinkage Rate)",
				formatBpsPercent(data.shrinkageRateBps),
			],
		],
		theme: "grid",
		headStyles: { fillColor: [159, 29, 34] },
	});

	const afterFirstY =
		(doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
			?.finalY ?? 105;

	autoTable(doc, {
		startY: afterFirstY + 8,
		head: [
			[
				"Nama Penjaga",
				"Hak Kotor",
				"Potong Bon",
				"Dibayar Tunai",
				"Sisa Bon Terbawa",
			],
		],
		body: data.keeperSettlements.map((k) => [
			k.keeperName,
			formatIdrString(k.grossEntitlementIdr),
			formatIdrString(k.totalBonIdr),
			formatIdrString(k.netCashPayoutIdr),
			formatIdrString(k.carryoverDebtIdr),
		]),
		theme: "grid",
		headStyles: { fillColor: [21, 101, 59] },
	});

	const afterSecondY =
		(doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
			?.finalY ?? 155;

	autoTable(doc, {
		startY: afterSecondY + 8,
		head: [["Penyelesaian Juragan & Rollover Modal", "Nominal"]],
		body: [
			["Porsi Laba Juragan", formatIdrString(data.juraganProfitShareIdr)],
			[
				"Penggantian Amortisasi Kontrak",
				formatIdrString(data.rentReimbursementIdr),
			],
			["Total Hak Tarik Juragan", formatIdrString(data.juraganEntitlementIdr)],
			[
				"Realisasi Penarikan Tunai",
				formatIdrString(data.juraganRealizedWithdrawalIdr),
			],
			[
				"Laba Ditahan / Tambahan Modal Kerja",
				formatIdrString(data.retainedEarningsAdditionIdr),
			],
			[
				"Modal Awal Periode Berikutnya",
				formatIdrString(data.nextOpeningCapitalIdr),
			],
		],
		theme: "grid",
		headStyles: { fillColor: [26, 23, 20] },
	});

	const signY =
		((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
			?.finalY ?? 220) + 18;

	doc.setFontSize(10);
	doc.text("Disetujui bersama secara transparan:", 14, signY);
	doc.text("Juragan / Pemilik", 28, signY + 12);
	doc.text("Perwakilan Penjaga Toko", 130, signY + 12);
	doc.line(20, signY + 32, 72, signY + 32);
	doc.line(122, signY + 32, 180, signY + 32);

	doc.save(`tutup-buku-${data.periodCode}.pdf`);
}
