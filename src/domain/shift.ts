export interface ShiftCashInput {
	openingCashIdr: bigint;
	cashSalesInIdr: bigint;
	kasbonCashInIdr: bigint;
	keeperRepayCashInIdr: bigint;
	internalTransferInIdr: bigint;
	capitalInjectionInIdr: bigint;
	cashSaleVoidOutIdr: bigint;
	restockCashOutIdr: bigint;
	supplierPayCashOutIdr: bigint;
	opexCashOutIdr: bigint;
	mealAllowanceCashOutIdr: bigint;
	keeperAdvanceCashOutIdr: bigint;
	internalTransferOutIdr: bigint;
	capitalWithdrawalOutIdr: bigint;
	actualClosingCashIdr: bigint;
}

export interface ShiftCashSummary {
	totalCashInIdr: bigint;
	totalCashOutIdr: bigint;
	expectedClosingCashIdr: bigint;
	cashVarianceIdr: bigint;
}

export function calculateShiftCashReconciliation(
	input: ShiftCashInput,
): ShiftCashSummary {
	const totalCashInIdr =
		input.cashSalesInIdr +
		input.kasbonCashInIdr +
		input.keeperRepayCashInIdr +
		input.internalTransferInIdr +
		input.capitalInjectionInIdr;

	const totalCashOutIdr =
		input.cashSaleVoidOutIdr +
		input.restockCashOutIdr +
		input.supplierPayCashOutIdr +
		input.opexCashOutIdr +
		input.mealAllowanceCashOutIdr +
		input.keeperAdvanceCashOutIdr +
		input.internalTransferOutIdr +
		input.capitalWithdrawalOutIdr;

	const expectedClosingCashIdr =
		input.openingCashIdr + totalCashInIdr - totalCashOutIdr;
	const cashVarianceIdr = input.actualClosingCashIdr - expectedClosingCashIdr;

	return {
		totalCashInIdr,
		totalCashOutIdr,
		expectedClosingCashIdr,
		cashVarianceIdr,
	};
}
