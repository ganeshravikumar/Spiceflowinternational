export type ProductUnit = 'kg' | 'g' | 'piece' | 'set' | 'box' | 'pack' | 'meter' | 'dozen';
export type ContactType = 'wholesale' | 'retail' | 'supplier';
export type CostMode = 'per_unit' | 'flat';
export type FxDirection = 'divide' | 'multiply';
export type SaleChannel = 'wholesale' | 'retail';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type BatchStatus = 'open' | 'depleted';
export type AttachmentEntityType = 'purchase' | 'sale' | 'sale_payment' | 'remittance' | 'expense';
export type FontPresetKey = 'modern' | 'editorial' | 'technical' | 'rounded';

export const PRODUCT_UNITS: { value: ProductUnit; label: string; step: string }[] = [
  { value: 'kg', label: 'kg (Kilogram)', step: '0.001' },
  { value: 'g', label: 'g (Gram)', step: '1' },
  { value: 'piece', label: 'piece (Single Item)', step: '1' },
  { value: 'set', label: 'set (Combo / Co-ord)', step: '1' },
  { value: 'box', label: 'box (Carton / Box)', step: '1' },
  { value: 'pack', label: 'pack (Packet)', step: '1' },
  { value: 'meter', label: 'meter (Fabric / Length)', step: '0.01' },
  { value: 'dozen', label: 'dozen (12 Units)', step: '0.5' },
];

export const CURRENCIES = ['SGD', 'INR', 'USD', 'MYR', 'CNY', 'EUR', 'GBP', 'AED'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number] | string;

export const PAYMENT_METHODS = ['PayNow', 'Bank Transfer', 'Cash', 'Card', 'Other'] as const;

export interface CostLabels {
  origin1: string;
  origin2: string;
  local: string;
}

export interface BusinessSettings {
  company_name: string;
  short_name: string;
  tagline: string;
  logo_initials: string;
  logo_r2_key: string;
  has_logo: boolean;
  phone: string;
  email: string;
  website: string;
  reg_no: string;
  theme_preset: string;
  primary_color: string;
  accent_color: string;
  font_preset: FontPresetKey;
  base_currency: string;
  default_origin_currency: string;
  default_unit: ProductUnit;
  cost_labels: CostLabels;
  margin_tiers: number[];
  opening_cash_base: number;
  opening_supplier_balances: Record<string, number>;
  last_fx_rates: Record<string, number>;
}

export interface Product {
  id: number;
  name: string;
  category: string;
  variant: string;
  sku: string | null;
  unit: ProductUnit;
  default_wholesale_price: number | null;
  default_retail_price: number | null;
  notes: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
  // Optional computed fields from inventory join
  stock_on_hand?: number;
  latest_landed_cost?: number;
}

export interface Contact {
  id: number;
  name: string;
  type: ContactType;
  default_currency: string | null;
  phone: string;
  notes: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

export interface Attachment {
  id: string;
  entity_type: AttachmentEntityType;
  entity_id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Purchase {
  id: number;
  batch_code: string;
  purchase_date: string;
  received_date: string | null;
  supplier_id: number | null;
  supplier_name?: string | null;
  product_id: number;
  product_name?: string;
  product_variant?: string;
  product_unit?: ProductUnit;
  is_opening_stock: number;
  qty: number;
  remaining_qty: number;
  currency: string;
  unit_cost_orig: number;
  origin_cost_1_val: number;
  origin_cost_1_mode: CostMode;
  origin_cost_2_val: number;
  origin_cost_2_mode: CostMode;
  total_orig: number;
  fx_rate: number;
  fx_direction: FxDirection;
  base_cost: number;
  local_cost_val: number;
  local_cost_mode: CostMode;
  local_cost_total_base: number;
  landed_total_base: number;
  landed_cost_per_unit: number;
  status: BatchStatus;
  notes: string;
  created_at: string;
  updated_at: string;
  attachments?: Attachment[];
}

export interface SalePayment {
  id: number;
  sale_id: number;
  payment_date: string;
  amount_base: number;
  method: string;
  notes: string;
  created_at: string;
  attachments?: Attachment[];
}

export interface SaleBatchAllocation {
  id: number;
  sale_id: number;
  purchase_id: number;
  batch_code?: string;
  qty: number;
  unit_landed_cost_base: number;
  cost_base: number;
}

export interface Sale {
  id: number;
  sale_code: string;
  sale_date: string;
  channel: SaleChannel;
  customer_id: number | null;
  customer_name?: string | null;
  product_id: number;
  product_name?: string;
  product_variant?: string;
  product_unit?: ProductUnit;
  qty: number;
  currency: string;
  sale_price_per_unit_orig: number;
  fx_rate: number;
  fx_direction: FxDirection;
  gross_revenue_base: number;
  adjustment_base: number;
  net_billed_base: number;
  paid_base: number;
  balance_due_base: number;
  payment_status: PaymentStatus;
  cogs_base: number;
  gross_profit_base: number;
  unallocated_qty: number;
  notes: string;
  created_at: string;
  updated_at: string;
  payments?: SalePayment[];
  allocations?: SaleBatchAllocation[];
  attachments?: Attachment[];
}

export interface Remittance {
  id: number;
  transfer_date: string;
  recipient_id: number | null;
  recipient_name?: string | null;
  base_amount_sent: number;
  target_currency: string;
  fx_rate: number;
  target_amount_received: number;
  transfer_fee_base: number;
  notes: string;
  created_at: string;
  updated_at: string;
  attachments?: Attachment[];
}

export interface RemittanceCurrencySummary {
  currency: string;
  opening_balance: number;
  total_purchased_orig: number;
  total_remitted_orig: number;
  balance_owed_orig: number;
  latest_fx_rate: number;
  fx_direction: FxDirection;
  estimated_base_equivalent: number;
}

export interface Expense {
  id: number;
  expense_date: string;
  category_id: number;
  category_name?: string;
  description: string;
  currency: string;
  amount_orig: number;
  fx_rate: number;
  fx_direction: FxDirection;
  amount_base: number;
  payment_method: string;
  notes: string;
  created_at: string;
  updated_at: string;
  attachments?: Attachment[];
}

export interface InventoryItem {
  product_id: number;
  name: string;
  category: string;
  variant: string;
  sku: string | null;
  unit: ProductUnit;
  purchased_qty: number;
  sold_wholesale_qty: number;
  sold_retail_qty: number;
  current_stock: number;
  open_batches: number;
  fifo_stock_value: number;
  latest_landed_cost: number;
}

export interface ProductPnlRow {
  product_id: number;
  name: string;
  variant: string;
  unit: ProductUnit;
  qty_sold: number;
  revenue_base: number;
  cogs_base: number;
  gross_profit_base: number;
  margin_pct: number;
}

export interface DashboardData {
  kpis: {
    total_revenue_base: number;
    total_collected_base: number;
    pending_receivables_base: number;
    pending_receivables_count: number;
    gross_profit_base: number;
    total_expenses_base: number;
    net_profit_base: number;
    cash_in_hand_base: number;
    stock_value_fifo_base: number;
    active_products_count: number;
  };
  supplier_balances: RemittanceCurrencySummary[];
  pending_sales: Sale[];
  inventory_snapshot: InventoryItem[];
}
