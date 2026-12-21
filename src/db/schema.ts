import { sql } from "drizzle-orm";
import {
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["JURAGAN", "PENJAGA"]);
export const hppMethodEnum = pgEnum("hpp_method", [
	"MOVING_AVERAGE",
	"LAST_PURCHASE_PRICE",
]);
export const closingCycleEnum = pgEnum("closing_cycle", [
	"MONTHLY",
	"QUARTERLY",
	"SEMI_ANNUAL",
	"CUSTOM_APLUSAN",
]);
export const distributionModeEnum = pgEnum("distribution_mode", [
	"PROFIT_SHARE",
	"FIXED_SALARY",
	"HYBRID",
]);
export const lossPolicyEnum = pgEnum("loss_policy", [
	"OWNER_ABSORBS",
	"SHARE_LOSS",
]);
export const auditActionEnum = pgEnum("audit_action", [
	"CREATE",
	"UPDATE",
	"VOID",
	"REVERSAL",
	"FINALIZE",
	"CONFIRM_TRANSFER",
	"CONFIG_CHANGE",
]);
export const productTypeEnum = pgEnum("product_type", [
	"DISCRETE_MULTI_UOM",
	"BULK_CURAH",
	"DIGITAL",
]);
export const stockMovementTypeEnum = pgEnum("stock_movement_type", [
	"SALE",
	"SALE_VOID",
	"RESTOCK",
	"RESTOCK_VOID",
	"AUTO_BREAK",
	"SPOILAGE",
	"SPOILAGE_VOID",
	"KEEPER_ADVANCE_GOODS",
	"KEEPER_ADVANCE_VOID",
	"OPNAME_ADJUSTMENT",
	"HPP_REVALUATION",
]);
export const quickPadModeEnum = pgEnum("quick_pad_mode", [
	"UNIT_QTY",
	"BULK_RUPIAH",
]);
export const shiftLabelEnum = pgEnum("shift_label", [
	"PAGI_SORE",
	"MALAM_SUBUH",
	"KUSTOM",
]);
export const shiftStatusEnum = pgEnum("shift_status", ["OPEN", "CLOSED"]);
export const pricingTierEnum = pgEnum("pricing_tier", ["REGULAR", "MEMBER"]);
export const paymentMethodEnum = pgEnum("payment_method", [
	"CASH",
	"QRIS_TRANSFER",
	"KASBON",
	"MIXED",
]);
export const recordStatusEnum = pgEnum("record_status", ["POSTED", "VOIDED"]);
export const walletCodeEnum = pgEnum("wallet_code", [
	"KAS_LACI",
	"REKENING_JURAGAN",
	"CELENGAN",
	"TRANSITORIS",
]);
export const walletTxTypeEnum = pgEnum("wallet_tx_type", [
	"SALE_CASH_IN",
	"SALE_QRIS_IN",
	"SALE_VOID_OUT",
	"INTERNAL_TRANSFER_OUT",
	"INTERNAL_TRANSFER_IN",
	"RESTOCK_CASH_OUT",
	"RESTOCK_VOID_IN",
	"SUPPLIER_PAYMENT_OUT",
	"OPERATIONAL_EXPENSE",
	"MEAL_ALLOWANCE",
	"KASBON_PAYMENT_IN",
	"KEEPER_ADVANCE_CASH_OUT",
	"KEEPER_ADVANCE_REPAY_IN",
	"SHIFT_CASH_VARIANCE",
	"CLOSING_CASH_VARIANCE",
	"CLOSING_KEEPER_PAYOUT",
	"CLOSING_JURAGAN_WITHDRAWAL",
	"CAPITAL_INJECTION",
	"CAPITAL_WITHDRAWAL",
	"REVERSAL",
]);
export const transferStatusEnum = pgEnum("transfer_status", [
	"CONFIRMED",
	"PENDING_CONFIRMATION",
]);
export const expenseCategoryEnum = pgEnum("expense_category", [
	"UANG_MAKAN",
	"LISTRIK_TOKEN",
	"PLASTIK_KRESEK",
	"AIR",
	"IURAN",
	"BENSIN_KULAKAN",
	"PERAWATAN",
	"ONGKIR_KULAKAN",
	"LAINNYA",
]);
export const purchasePaymentTypeEnum = pgEnum("purchase_payment_type", [
	"CASH_WALLET",
	"CREDIT_SUPPLIER",
]);
export const purchaseStatusEnum = pgEnum("purchase_status", [
	"PENDING_ITEMIZATION",
	"ITEMIZED",
	"VOIDED",
]);
export const spoilageReasonEnum = pgEnum("spoilage_reason", [
	"PECAH",
	"KADALUARSA",
	"SUSUT_ALAMI",
	"BOCOR",
	"LAINNYA",
]);
export const collectibilityEnum = pgEnum("collectibility_status", [
	"LANCAR",
	"MACET",
]);
export const receivableEntryTypeEnum = pgEnum("receivable_entry_type", [
	"DEBT_CHARGE",
	"PAYMENT_INSTALLMENT",
	"BAD_DEBT_WRITEOFF",
	"VOID_REVERSAL",
]);
export const keeperAdvanceTypeEnum = pgEnum("keeper_advance_type", [
	"CASH_DRAW",
	"GOODS_HPP",
	"REPAYMENT",
	"CARRYOVER_IN",
]);
export const payableEntryTypeEnum = pgEnum("payable_entry_type", [
	"PURCHASE_CREDIT",
	"PAYMENT_INSTALLMENT",
	"VOID_REVERSAL",
]);
export const rentPaidByEnum = pgEnum("rent_paid_by", [
	"JURAGAN",
	"STORE_WALLET",
]);
export const rentAllocationEnum = pgEnum("rent_cost_allocation", [
	"SHARED_PROFIT_DEDUCTION",
	"OWNER_FULL",
]);
export const rentStatusEnum = pgEnum("rent_contract_status", [
	"ACTIVE",
	"EXPIRED",
	"TERMINATED",
]);
export const opnameModeEnum = pgEnum("opname_mode", [
	"CYCLE_COUNT",
	"FULL_OPNAME",
]);
export const opnameStatusEnum = pgEnum("opname_status", [
	"DRAFT",
	"IN_PROGRESS",
	"POSTED",
	"CANCELLED",
]);
export const periodStatusEnum = pgEnum("period_status", [
	"OPEN",
	"CLOSING_DRAFT",
	"FINALIZED",
]);

const idr = (name: string) => bigint(name, { mode: "bigint" });
const milli = (name: string) => bigint(name, { mode: "bigint" });

// 1. Foundation, Store Config, Auth, & Audit (4 tables)

export const stores = pgTable(
	"stores",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		name: text("name").notNull(),
		address: text("address").default("").notNull(),
		phone: text("phone").default("").notNull(),
		timezone: text("timezone").default("Asia/Jakarta").notNull(),
		hppMethod: hppMethodEnum("hpp_method").default("MOVING_AVERAGE").notNull(),
		defaultClosingCycle: closingCycleEnum("default_closing_cycle")
			.default("MONTHLY")
			.notNull(),
		distributionMode: distributionModeEnum("distribution_mode")
			.default("PROFIT_SHARE")
			.notNull(),
		ownerRatioBps: integer("owner_ratio_bps").default(5000).notNull(),
		keeperRatioBps: integer("keeper_ratio_bps").default(5000).notNull(),
		dailyMealAllowanceIdr: idr("daily_meal_allowance_idr")
			.default(sql`30000`)
			.notNull(),
		lossPolicy: lossPolicyEnum("loss_policy")
			.default("OWNER_ABSORBS")
			.notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		check(
			"stores_ratio_sum_10000",
			sql`${t.ownerRatioBps} + ${t.keeperRatioBps} = 10000`,
		),
	],
);

export const users = pgTable(
	"users",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		username: text("username").notNull(),
		displayName: text("display_name").notNull(),
		role: userRoleEnum("role").notNull(),
		pinHash: text("pin_hash").notNull(),
		pinSalt: text("pin_salt").notNull(),
		pinVersion: integer("pin_version").default(1).notNull(),
		profitShareWeightBps: integer("profit_share_weight_bps")
			.default(10000)
			.notNull(),
		fixedSalaryIdr: idr("fixed_salary_idr").default(sql`0`).notNull(),
		isActive: boolean("is_active").default(true).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("users_store_username_uniq").on(t.storeId, t.username),
		index("users_store_role_active_idx").on(t.storeId, t.role, t.isActive),
	],
);

export const pinLoginAttempts = pgTable(
	"pin_login_attempts",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		ipHash: text("ip_hash").notNull(),
		username: text("username").notNull(),
		failedCount: integer("failed_count").default(0).notNull(),
		lockedUntil: timestamp("locked_until", { withTimezone: true }),
		lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("pin_attempts_ip_user_uniq").on(t.ipHash, t.username),
		index("pin_attempts_locked_idx").on(t.lockedUntil),
	],
);

export const auditLogs = pgTable(
	"audit_logs",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		entityType: text("entity_type").notNull(),
		entityId: uuid("entity_id").notNull(),
		action: auditActionEnum("action").notNull(),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		reason: text("reason").default("").notNull(),
		beforeSnapshot: jsonb("before_snapshot"),
		afterSnapshot: jsonb("after_snapshot"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("audit_logs_entity_idx").on(
			t.storeId,
			t.entityType,
			t.entityId,
			t.createdAt,
		),
		index("audit_logs_actor_idx").on(t.storeId, t.actorUserId, t.createdAt),
	],
);

// 2. Accounting Periods (referenced by shifts, ledger, opname, and closing)

export const accountingPeriods = pgTable(
	"accounting_periods",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodCode: text("period_code").notNull(),
		periodType: closingCycleEnum("period_type").default("MONTHLY").notNull(),
		startAt: timestamp("start_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		endAt: timestamp("end_at", { withTimezone: true }),
		status: periodStatusEnum("status").default("OPEN").notNull(),
		openingCapitalIdr: idr("opening_capital_idr").default(sql`0`).notNull(),
		openingInventoryIdr: idr("opening_inventory_idr").default(sql`0`).notNull(),
		openingWalletsJson: jsonb("opening_wallets_json").notNull(),
		openingReceivablesIdr: idr("opening_receivables_idr")
			.default(sql`0`)
			.notNull(),
		openingKeeperCarryoverIdr: idr("opening_keeper_carryover_idr")
			.default(sql`0`)
			.notNull(),
		openingPayablesIdr: idr("opening_payables_idr").default(sql`0`).notNull(),
		capitalAdjustmentsIdr: idr("capital_adjustments_idr")
			.default(sql`0`)
			.notNull(),
		totalSalesIdr: idr("total_sales_idr"),
		totalHppIdr: idr("total_hpp_idr"),
		totalOpexIdr: idr("total_opex_idr"),
		totalSpoilageIdr: idr("total_spoilage_idr"),
		rentAmortizationIdr: idr("rent_amortization_idr"),
		hppRevaluationIdr: idr("hpp_revaluation_idr"),
		posNetProfitIdr: idr("pos_net_profit_idr"),
		realNetProfitIdr: idr("real_net_profit_idr"),
		varianceStockIdr: idr("variance_stock_idr"),
		varianceCashIdr: idr("variance_cash_idr"),
		varianceBadDebtIdr: idr("variance_bad_debt_idr"),
		shrinkageRateBps: integer("shrinkage_rate_bps"),
		juraganEntitlementIdr: idr("juragan_entitlement_idr"),
		juraganRealizedWithdrawalIdr: idr("juragan_realized_withdrawal_idr"),
		retainedEarningsAdditionIdr: idr("retained_earnings_addition_idr"),
		nextOpeningCapitalIdr: idr("next_opening_capital_idr"),
		closingSnapshotJson: jsonb("closing_snapshot_json"),
		finalizedByUserId: uuid("finalized_by_user_id").references(() => users.id),
		finalizedAt: timestamp("finalized_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("periods_store_code_uniq").on(t.storeId, t.periodCode),
		uniqueIndex("periods_one_active_per_store")
			.on(t.storeId)
			.where(sql`${t.status} IN ('OPEN', 'CLOSING_DRAFT')`),
	],
);

// 3. Module A: Catalog & Multi-UOM (4 tables)

export const productCategories = pgTable(
	"product_categories",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		name: text("name").notNull(),
		isHighRiskCycleCount: boolean("is_high_risk_cycle_count")
			.default(false)
			.notNull(),
		sortOrder: integer("sort_order").default(0).notNull(),
		isActive: boolean("is_active").default(true).notNull(),
	},
	(t) => [
		uniqueIndex("categories_store_name_uniq").on(t.storeId, t.name),
		index("categories_cycle_count_idx").on(t.storeId, t.isHighRiskCycleCount),
	],
);

export const products = pgTable(
	"products",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		categoryId: uuid("category_id")
			.notNull()
			.references(() => productCategories.id),
		skuCode: text("sku_code").notNull(),
		barcode: text("barcode"),
		name: text("name").notNull(),
		productType: productTypeEnum("product_type")
			.default("DISCRETE_MULTI_UOM")
			.notNull(),
		baseUnitName: text("base_unit_name").notNull(),
		stockQtyMilli: milli("stock_qty_milli").default(sql`0`).notNull(),
		stockTotalCostIdr: idr("stock_total_cost_idr").default(sql`0`).notNull(),
		currentHppPerBaseIdr: idr("current_hpp_per_base_idr")
			.default(sql`0`)
			.notNull(),
		lastPurchaseCostPerBaseIdr: idr("last_purchase_cost_per_base_idr")
			.default(sql`0`)
			.notNull(),
		minStockMilli: milli("min_stock_milli").default(sql`0`).notNull(),
		isActive: boolean("is_active").default(true).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("products_store_sku_uniq").on(t.storeId, t.skuCode),
		uniqueIndex("products_store_barcode_uniq")
			.on(t.storeId, t.barcode)
			.where(sql`${t.barcode} IS NOT NULL`),
		index("products_store_cat_active_idx").on(
			t.storeId,
			t.categoryId,
			t.isActive,
		),
		index("products_store_name_idx").on(t.storeId, t.name),
	],
);

export const productUnits = pgTable(
	"product_units",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		tierOrder: integer("tier_order").notNull(),
		unitName: text("unit_name").notNull(),
		conversionMilli: milli("conversion_milli").notNull(),
		onHandPackQty: milli("on_hand_pack_qty").default(sql`0`).notNull(),
		priceRegularIdr: idr("price_regular_idr").notNull(),
		priceMemberIdr: idr("price_member_idr"),
		barcode: text("barcode"),
		isSellable: boolean("is_sellable").default(true).notNull(),
		isPurchasable: boolean("is_purchasable").default(true).notNull(),
	},
	(t) => [
		uniqueIndex("product_units_product_tier_uniq").on(t.productId, t.tierOrder),
		uniqueIndex("product_units_product_name_uniq").on(t.productId, t.unitName),
		uniqueIndex("product_units_store_barcode_uniq")
			.on(t.storeId, t.barcode)
			.where(sql`${t.barcode} IS NOT NULL`),
		check("product_units_conversion_pos", sql`${t.conversionMilli} > 0`),
	],
);

export const stockMovements = pgTable(
	"stock_movements",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		movementType: stockMovementTypeEnum("movement_type").notNull(),
		qtyMilliDelta: milli("qty_milli_delta").notNull(),
		unitCostIdr: idr("unit_cost_idr").default(sql`0`).notNull(),
		totalCostIdr: idr("total_cost_idr").default(sql`0`).notNull(),
		stockQtyMilliAfter: milli("stock_qty_milli_after").notNull(),
		stockTotalCostIdrAfter: idr("stock_total_cost_idr_after").notNull(),
		tierDetailJson: jsonb("tier_detail_json"),
		refType: text("ref_type").notNull(),
		refId: uuid("ref_id").notNull(),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		notes: text("notes").default("").notNull(),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("stock_movements_product_time_idx").on(
			t.storeId,
			t.productId,
			t.occurredAt,
		),
		index("stock_movements_period_type_idx").on(
			t.storeId,
			t.periodId,
			t.movementType,
		),
	],
);

// 4. Module B: 24h Cashier, Quick-Pad, & Shifts (4 tables)

export const quickPadItems = pgTable(
	"quick_pad_items",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		productUnitId: uuid("product_unit_id")
			.notNull()
			.references(() => productUnits.id),
		label: text("label").notNull(),
		presetMode: quickPadModeEnum("preset_mode").default("UNIT_QTY").notNull(),
		presetQtyMilli: milli("preset_qty_milli").default(sql`1000`).notNull(),
		presetRupiahIdr: idr("preset_rupiah_idr"),
		sortOrder: integer("sort_order").default(0).notNull(),
		isActive: boolean("is_active").default(true).notNull(),
	},
	(t) => [
		index("quick_pad_store_active_order_idx").on(
			t.storeId,
			t.isActive,
			t.sortOrder,
		),
	],
);

export const shifts = pgTable(
	"shifts",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		keeperUserId: uuid("keeper_user_id")
			.notNull()
			.references(() => users.id),
		shiftLabel: shiftLabelEnum("shift_label").default("PAGI_SORE").notNull(),
		status: shiftStatusEnum("status").default("OPEN").notNull(),
		openedAt: timestamp("opened_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		closedAt: timestamp("closed_at", { withTimezone: true }),
		openingCashIdr: idr("opening_cash_idr").default(sql`0`).notNull(),
		expectedClosingCashIdr: idr("expected_closing_cash_idr"),
		actualClosingCashIdr: idr("actual_closing_cash_idr"),
		cashVarianceIdr: idr("cash_variance_idr"),
		handoverNotes: text("handover_notes").default("").notNull(),
		nextKeeperUserId: uuid("next_keeper_user_id").references(() => users.id),
		verifiedByUserId: uuid("verified_by_user_id").references(() => users.id),
	},
	(t) => [
		uniqueIndex("shifts_one_open_per_store")
			.on(t.storeId)
			.where(sql`${t.status} = 'OPEN'`),
		index("shifts_store_period_opened_idx").on(
			t.storeId,
			t.periodId,
			t.openedAt,
		),
	],
);

// 5. Customers & Suppliers (needed by sales & purchases FKs)

export const customers = pgTable(
	"customers",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		name: text("name").notNull(),
		phone: text("phone").default("").notNull(),
		addressNote: text("address_note").default("").notNull(),
		isSubscriber: boolean("is_subscriber").default(false).notNull(),
		creditLimitIdr: idr("credit_limit_idr"),
		outstandingDebtIdr: idr("outstanding_debt_idr").default(sql`0`).notNull(),
		collectibilityStatus: collectibilityEnum("collectibility_status")
			.default("LANCAR")
			.notNull(),
		isActive: boolean("is_active").default(true).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("customers_store_active_name_idx").on(t.storeId, t.isActive, t.name),
		index("customers_outstanding_idx")
			.on(t.storeId, t.outstandingDebtIdr)
			.where(sql`${t.outstandingDebtIdr} > 0`),
	],
);

export const suppliers = pgTable(
	"suppliers",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		name: text("name").notNull(),
		salesRepName: text("sales_rep_name").default("").notNull(),
		phone: text("phone").default("").notNull(),
		defaultTermDays: integer("default_term_days").default(7).notNull(),
		outstandingPayableIdr: idr("outstanding_payable_idr")
			.default(sql`0`)
			.notNull(),
		isActive: boolean("is_active").default(true).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("suppliers_store_active_name_idx").on(t.storeId, t.isActive, t.name),
		index("suppliers_outstanding_idx")
			.on(t.storeId)
			.where(sql`${t.outstandingPayableIdr} > 0`),
	],
);

export const sales = pgTable(
	"sales",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		shiftId: uuid("shift_id")
			.notNull()
			.references(() => shifts.id),
		cashierUserId: uuid("cashier_user_id")
			.notNull()
			.references(() => users.id),
		customerId: uuid("customer_id").references(() => customers.id),
		clientTxId: uuid("client_tx_id").notNull(),
		receiptNo: text("receipt_no").notNull(),
		pricingTier: pricingTierEnum("pricing_tier").default("REGULAR").notNull(),
		paymentMethod: paymentMethodEnum("payment_method").notNull(),
		cashAmountIdr: idr("cash_amount_idr").default(sql`0`).notNull(),
		qrisAmountIdr: idr("qris_amount_idr").default(sql`0`).notNull(),
		kasbonAmountIdr: idr("kasbon_amount_idr").default(sql`0`).notNull(),
		subtotalIdr: idr("subtotal_idr").notNull(),
		discountIdr: idr("discount_idr").default(sql`0`).notNull(),
		totalIdr: idr("total_idr").notNull(),
		totalHppIdr: idr("total_hpp_idr").notNull(),
		cashReceivedIdr: idr("cash_received_idr").default(sql`0`).notNull(),
		changeIdr: idr("change_idr").default(sql`0`).notNull(),
		status: recordStatusEnum("status").default("POSTED").notNull(),
		voidedAt: timestamp("voided_at", { withTimezone: true }),
		voidedByUserId: uuid("voided_by_user_id").references(() => users.id),
		voidReason: text("void_reason"),
		hasSyncStockWarning: boolean("has_sync_stock_warning")
			.default(false)
			.notNull(),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		syncedAt: timestamp("synced_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("sales_store_client_tx_uniq").on(t.storeId, t.clientTxId),
		uniqueIndex("sales_store_receipt_uniq").on(t.storeId, t.receiptNo),
		index("sales_store_period_status_idx").on(
			t.storeId,
			t.periodId,
			t.status,
			t.occurredAt,
		),
		index("sales_shift_status_idx").on(t.shiftId, t.status),
		check(
			"sales_payment_sum_matches_total",
			sql`${t.cashAmountIdr} + ${t.qrisAmountIdr} + ${t.kasbonAmountIdr} = ${t.totalIdr}`,
		),
	],
);

export const saleItems = pgTable(
	"sale_items",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		saleId: uuid("sale_id")
			.notNull()
			.references(() => sales.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		productUnitId: uuid("product_unit_id")
			.notNull()
			.references(() => productUnits.id),
		productNameSnapshot: text("product_name_snapshot").notNull(),
		unitNameSnapshot: text("unit_name_snapshot").notNull(),
		isBulkRupiah: boolean("is_bulk_rupiah").default(false).notNull(),
		qtyUnitMilli: milli("qty_unit_milli").notNull(),
		qtyBaseMilli: milli("qty_base_milli").notNull(),
		unitPriceIdr: idr("unit_price_idr").notNull(),
		lineTotalIdr: idr("line_total_idr").notNull(),
		unitHppPerBaseIdr: idr("unit_hpp_per_base_idr").notNull(),
		lineHppIdr: idr("line_hpp_idr").notNull(),
	},
	(t) => [
		index("sale_items_sale_idx").on(t.saleId),
		index("sale_items_product_idx").on(t.productId),
	],
);

// 6. Module C: Multi-Wallet Ledger, Purchases, Spoilage, & Attachments (6 tables)

export const wallets = pgTable(
	"wallets",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		code: walletCodeEnum("code").notNull(),
		name: text("name").notNull(),
		balanceIdr: idr("balance_idr").default(sql`0`).notNull(),
		isActive: boolean("is_active").default(true).notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [uniqueIndex("wallets_store_code_uniq").on(t.storeId, t.code)],
);

export const walletTransactions = pgTable(
	"wallet_transactions",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		shiftId: uuid("shift_id").references(() => shifts.id),
		walletId: uuid("wallet_id")
			.notNull()
			.references(() => wallets.id),
		transferGroupId: uuid("transfer_group_id"),
		txType: walletTxTypeEnum("tx_type").notNull(),
		amountSignedIdr: idr("amount_signed_idr").notNull(),
		balanceAfterIdr: idr("balance_after_idr").notNull(),
		transferStatus: transferStatusEnum("transfer_status")
			.default("CONFIRMED")
			.notNull(),
		confirmedByUserId: uuid("confirmed_by_user_id").references(() => users.id),
		confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
		expenseCategory: expenseCategoryEnum("expense_category"),
		refType: text("ref_type").default("").notNull(),
		refId: uuid("ref_id"),
		reversalOfId: uuid("reversal_of_id"),
		clientTxId: uuid("client_tx_id"),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		notes: text("notes").default("").notNull(),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("wallet_tx_store_client_uniq")
			.on(t.storeId, t.clientTxId)
			.where(sql`${t.clientTxId} IS NOT NULL`),
		index("wallet_tx_period_type_idx").on(t.storeId, t.periodId, t.txType),
		index("wallet_tx_wallet_time_idx").on(t.walletId, t.occurredAt),
		index("wallet_tx_pending_transitoris_idx")
			.on(t.storeId)
			.where(sql`${t.transferStatus} = 'PENDING_CONFIRMATION'`),
	],
);

export const receiptAttachments = pgTable(
	"receipt_attachments",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		storageKey: text("storage_key").notNull(),
		publicUrl: text("public_url").notNull(),
		mimeType: text("mime_type").notNull(),
		sizeBytes: integer("size_bytes").notNull(),
		uploadedByUserId: uuid("uploaded_by_user_id")
			.notNull()
			.references(() => users.id),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [uniqueIndex("receipt_attachments_key_uniq").on(t.storageKey)],
);

export const purchases = pgTable(
	"purchases",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		shiftId: uuid("shift_id").references(() => shifts.id),
		supplierId: uuid("supplier_id").references(() => suppliers.id),
		invoiceNo: text("invoice_no").notNull(),
		paymentType: purchasePaymentTypeEnum("payment_type").notNull(),
		walletId: uuid("wallet_id").references(() => wallets.id),
		totalInvoiceIdr: idr("total_invoice_idr").notNull(),
		itemizedTotalIdr: idr("itemized_total_idr").default(sql`0`).notNull(),
		extraFeeOpexIdr: idr("extra_fee_opex_idr").default(sql`0`).notNull(),
		unitemizedRemainingIdr: idr("unitemized_remaining_idr").notNull(),
		status: purchaseStatusEnum("status")
			.default("PENDING_ITEMIZATION")
			.notNull(),
		receiptAttachmentId: uuid("receipt_attachment_id").references(
			() => receiptAttachments.id,
		),
		dueDate: date("due_date"),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		notes: text("notes").default("").notNull(),
		purchasedAt: timestamp("purchased_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		voidedAt: timestamp("voided_at", { withTimezone: true }),
		voidReason: text("void_reason"),
	},
	(t) => [
		index("purchases_store_period_status_idx").on(
			t.storeId,
			t.periodId,
			t.status,
		),
		index("purchases_pending_itemization_idx")
			.on(t.storeId)
			.where(sql`${t.status} = 'PENDING_ITEMIZATION'`),
		check(
			"purchases_total_allocation_check",
			sql`${t.itemizedTotalIdr} + ${t.extraFeeOpexIdr} + ${t.unitemizedRemainingIdr} = ${t.totalInvoiceIdr}`,
		),
	],
);

export const purchaseItems = pgTable(
	"purchase_items",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		purchaseId: uuid("purchase_id")
			.notNull()
			.references(() => purchases.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		productUnitId: uuid("product_unit_id")
			.notNull()
			.references(() => productUnits.id),
		qtyUnitMilli: milli("qty_unit_milli").notNull(),
		qtyBaseMilli: milli("qty_base_milli").notNull(),
		unitBuyPriceIdr: idr("unit_buy_price_idr").notNull(),
		lineTotalIdr: idr("line_total_idr").notNull(),
	},
	(t) => [
		index("purchase_items_purchase_idx").on(t.purchaseId),
		index("purchase_items_product_idx").on(t.productId),
	],
);

export const spoilageLogs = pgTable(
	"spoilage_logs",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		shiftId: uuid("shift_id").references(() => shifts.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		productUnitId: uuid("product_unit_id")
			.notNull()
			.references(() => productUnits.id),
		qtyUnitMilli: milli("qty_unit_milli").notNull(),
		qtyBaseMilli: milli("qty_base_milli").notNull(),
		hppLossIdr: idr("hpp_loss_idr").notNull(),
		reason: spoilageReasonEnum("reason").notNull(),
		attachmentId: uuid("attachment_id").references(() => receiptAttachments.id),
		notes: text("notes").default("").notNull(),
		status: recordStatusEnum("status").default("POSTED").notNull(),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("spoilage_store_period_status_idx").on(
			t.storeId,
			t.periodId,
			t.status,
		),
	],
);

// 7. Module D: Receivables, Keeper Advances, & Supplier Payables (3 ledger tables)

export const customerReceivables = pgTable(
	"customer_receivables",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		shiftId: uuid("shift_id").references(() => shifts.id),
		customerId: uuid("customer_id")
			.notNull()
			.references(() => customers.id),
		saleId: uuid("sale_id").references(() => sales.id),
		entryType: receivableEntryTypeEnum("entry_type").notNull(),
		amountSignedIdr: idr("amount_signed_idr").notNull(),
		balanceAfterIdr: idr("balance_after_idr").notNull(),
		walletId: uuid("wallet_id").references(() => wallets.id),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		notes: text("notes").default("").notNull(),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("cust_rec_customer_time_idx").on(
			t.storeId,
			t.customerId,
			t.occurredAt,
		),
		index("cust_rec_period_type_idx").on(t.storeId, t.periodId, t.entryType),
	],
);

export const keeperAdvances = pgTable(
	"keeper_advances",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		shiftId: uuid("shift_id").references(() => shifts.id),
		keeperUserId: uuid("keeper_user_id")
			.notNull()
			.references(() => users.id),
		advanceType: keeperAdvanceTypeEnum("advance_type").notNull(),
		walletId: uuid("wallet_id").references(() => wallets.id),
		productId: uuid("product_id").references(() => products.id),
		productUnitId: uuid("product_unit_id").references(() => productUnits.id),
		qtyBaseMilli: milli("qty_base_milli"),
		amountSignedIdr: idr("amount_signed_idr").notNull(),
		status: recordStatusEnum("status").default("POSTED").notNull(),
		voidReason: text("void_reason"),
		notes: text("notes").default("").notNull(),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("keeper_adv_period_keeper_idx").on(
			t.storeId,
			t.periodId,
			t.keeperUserId,
			t.status,
		),
		check(
			"keeper_adv_goods_constraint",
			sql`(${t.advanceType} <> 'GOODS_HPP') OR (${t.productId} IS NOT NULL AND ${t.walletId} IS NULL)`,
		),
	],
);

export const supplierPayables = pgTable(
	"supplier_payables",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		supplierId: uuid("supplier_id")
			.notNull()
			.references(() => suppliers.id),
		purchaseId: uuid("purchase_id").references(() => purchases.id),
		entryType: payableEntryTypeEnum("entry_type").notNull(),
		amountSignedIdr: idr("amount_signed_idr").notNull(),
		balanceAfterIdr: idr("balance_after_idr").notNull(),
		dueDate: date("due_date"),
		walletId: uuid("wallet_id").references(() => wallets.id),
		attachmentId: uuid("attachment_id").references(() => receiptAttachments.id),
		actorUserId: uuid("actor_user_id")
			.notNull()
			.references(() => users.id),
		notes: text("notes").default("").notNull(),
		occurredAt: timestamp("occurred_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("supp_pay_supplier_time_idx").on(
			t.storeId,
			t.supplierId,
			t.occurredAt,
		),
		index("supp_pay_due_date_idx").on(t.storeId, t.dueDate),
	],
);

// 8. Module E: Rent Contracts & Amortization (2 tables)

export const rentContracts = pgTable(
	"rent_contracts",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		landlordName: text("landlord_name").notNull(),
		propertyNote: text("property_note").default("").notNull(),
		totalRentIdr: idr("total_rent_idr").notNull(),
		startDate: date("start_date").notNull(),
		endDate: date("end_date").notNull(),
		durationMonths: integer("duration_months").notNull(),
		monthlyAmortizationIdr: idr("monthly_amortization_idr").notNull(),
		paidBy: rentPaidByEnum("paid_by").default("JURAGAN").notNull(),
		costAllocation: rentAllocationEnum("cost_allocation")
			.default("SHARED_PROFIT_DEDUCTION")
			.notNull(),
		reminderDaysBefore: integer("reminder_days_before").default(90).notNull(),
		accumulatedAmortizedIdr: idr("accumulated_amortized_idr")
			.default(sql`0`)
			.notNull(),
		status: rentStatusEnum("status").default("ACTIVE").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("rent_contracts_store_status_end_idx").on(
			t.storeId,
			t.status,
			t.endDate,
		),
	],
);

export const rentAmortizationEntries = pgTable(
	"rent_amortization_entries",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		contractId: uuid("contract_id")
			.notNull()
			.references(() => rentContracts.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		coveredFrom: date("covered_from").notNull(),
		coveredTo: date("covered_to").notNull(),
		coveredDays: integer("covered_days").notNull(),
		amortizedIdr: idr("amortized_idr").notNull(),
		reimbursableToJuraganIdr: idr("reimbursable_to_juragan_idr")
			.default(sql`0`)
			.notNull(),
		isFinalized: boolean("is_finalized").default(false).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("rent_amort_contract_period_uniq").on(t.contractId, t.periodId),
	],
);

// 9. Module F: Stock Opname (2 tables)

export const stockOpnames = pgTable(
	"stock_opnames",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		opnameMode: opnameModeEnum("opname_mode").notNull(),
		status: opnameStatusEnum("status").default("IN_PROGRESS").notNull(),
		categoryFilterIds: jsonb("category_filter_ids"),
		totalTheoreticalValueIdr: idr("total_theoretical_value_idr")
			.default(sql`0`)
			.notNull(),
		totalPhysicalValueIdr: idr("total_physical_value_idr")
			.default(sql`0`)
			.notNull(),
		totalVarianceIdr: idr("total_variance_idr").default(sql`0`).notNull(),
		startedByUserId: uuid("started_by_user_id")
			.notNull()
			.references(() => users.id),
		postedByUserId: uuid("posted_by_user_id").references(() => users.id),
		startedAt: timestamp("started_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		postedAt: timestamp("posted_at", { withTimezone: true }),
		notes: text("notes").default("").notNull(),
	},
	(t) => [
		index("opnames_store_period_status_idx").on(
			t.storeId,
			t.periodId,
			t.status,
			t.opnameMode,
		),
		uniqueIndex("opnames_one_active_per_store")
			.on(t.storeId)
			.where(sql`${t.status} IN ('DRAFT', 'IN_PROGRESS')`),
	],
);

export const stockOpnameLines = pgTable(
	"stock_opname_lines",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		opnameId: uuid("opname_id")
			.notNull()
			.references(() => stockOpnames.id),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id),
		theoreticalQtyMilli: milli("theoretical_qty_milli").notNull(),
		theoreticalHppPerBaseIdr: idr("theoretical_hpp_per_base_idr").notNull(),
		theoreticalValueIdr: idr("theoretical_value_idr").notNull(),
		physicalTierInputsJson: jsonb("physical_tier_inputs_json").notNull(),
		physicalQtyMilli: milli("physical_qty_milli").notNull(),
		physicalValueIdr: idr("physical_value_idr").notNull(),
		varianceQtyMilli: milli("variance_qty_milli").notNull(),
		varianceValueIdr: idr("variance_value_idr").notNull(),
		isCounted: boolean("is_counted").default(false).notNull(),
		notes: text("notes").default("").notNull(),
	},
	(t) => [
		uniqueIndex("opname_lines_opname_prod_uniq").on(t.opnameId, t.productId),
	],
);

// 10. Module G: Period Closing Distributions & Offline Sync Audit (2 tables)

export const periodClosingDistributions = pgTable(
	"period_closing_distributions",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		periodId: uuid("period_id")
			.notNull()
			.references(() => accountingPeriods.id),
		keeperUserId: uuid("keeper_user_id")
			.notNull()
			.references(() => users.id),
		distributionMode: distributionModeEnum("distribution_mode").notNull(),
		shareWeightBps: integer("share_weight_bps").notNull(),
		baseSalaryIdr: idr("base_salary_idr").default(sql`0`).notNull(),
		profitShareIdr: idr("profit_share_idr").default(sql`0`).notNull(),
		grossEntitlementIdr: idr("gross_entitlement_idr").notNull(),
		totalBonIdr: idr("total_bon_idr").default(sql`0`).notNull(),
		netCashPayoutIdr: idr("net_cash_payout_idr").default(sql`0`).notNull(),
		carryoverDebtIdr: idr("carryover_debt_idr").default(sql`0`).notNull(),
		payoutWalletId: uuid("payout_wallet_id").references(() => wallets.id),
		paidAt: timestamp("paid_at", { withTimezone: true }),
	},
	(t) => [
		uniqueIndex("closing_dist_period_keeper_uniq").on(
			t.periodId,
			t.keeperUserId,
		),
	],
);

export const offlineSyncBatches = pgTable(
	"offline_sync_batches",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		storeId: uuid("store_id")
			.notNull()
			.references(() => stores.id),
		batchClientId: uuid("batch_client_id").notNull(),
		deviceId: text("device_id").notNull(),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id),
		itemCount: integer("item_count").default(0).notNull(),
		acceptedCount: integer("accepted_count").default(0).notNull(),
		duplicateCount: integer("duplicate_count").default(0).notNull(),
		warningCount: integer("warning_count").default(0).notNull(),
		summaryJson: jsonb("summary_json").notNull(),
		syncedAt: timestamp("synced_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("offline_batches_store_client_uniq").on(
			t.storeId,
			t.batchClientId,
		),
	],
);
