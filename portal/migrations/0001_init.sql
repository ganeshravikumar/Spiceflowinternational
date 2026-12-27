-- Business Trading & Inventory Portal — Initial Generic Schema (D1 / SQLite)
PRAGMA foreign_keys = ON;

-- 1. Business Profile, Branding, Theme & Global Settings (key-value)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Products Catalog (unit-agnostic: kg, piece, set, box, pack, meter, dozen)
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  variant TEXT NOT NULL DEFAULT '',
  sku TEXT,
  unit TEXT NOT NULL DEFAULT 'piece',
  default_wholesale_price REAL,
  default_retail_price REAL,
  notes TEXT NOT NULL DEFAULT '',
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_unique
  ON products(sku) WHERE sku IS NOT NULL AND sku != '';

-- 3. Contacts (Wholesale Customers, Retail Customers, Suppliers / Partners)
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('wholesale', 'retail', 'supplier')),
  default_currency TEXT,
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_contacts_type ON contacts(type);

-- 4. Expense Categories
CREATE TABLE IF NOT EXISTS expense_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Procurement / Purchase Batches (FIFO source batches)
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_code TEXT NOT NULL UNIQUE,
  purchase_date TEXT NOT NULL,
  received_date TEXT,
  supplier_id INTEGER REFERENCES contacts(id) ON DELETE RESTRICT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  is_opening_stock INTEGER NOT NULL DEFAULT 0,
  qty REAL NOT NULL CHECK (qty > 0),
  remaining_qty REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'SGD',
  unit_cost_orig REAL NOT NULL DEFAULT 0,
  origin_cost_1_val REAL NOT NULL DEFAULT 0,
  origin_cost_1_mode TEXT NOT NULL DEFAULT 'per_unit' CHECK (origin_cost_1_mode IN ('per_unit', 'flat')),
  origin_cost_2_val REAL NOT NULL DEFAULT 0,
  origin_cost_2_mode TEXT NOT NULL DEFAULT 'per_unit' CHECK (origin_cost_2_mode IN ('per_unit', 'flat')),
  total_orig REAL NOT NULL DEFAULT 0,
  fx_rate REAL NOT NULL DEFAULT 1 CHECK (fx_rate > 0),
  fx_direction TEXT NOT NULL DEFAULT 'divide' CHECK (fx_direction IN ('divide', 'multiply')),
  base_cost REAL NOT NULL DEFAULT 0,
  local_cost_val REAL NOT NULL DEFAULT 0,
  local_cost_mode TEXT NOT NULL DEFAULT 'per_unit' CHECK (local_cost_mode IN ('per_unit', 'flat')),
  local_cost_total_base REAL NOT NULL DEFAULT 0,
  landed_total_base REAL NOT NULL DEFAULT 0,
  landed_cost_per_unit REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'depleted')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_purchases_product_date ON purchases(product_id, received_date, purchase_date, id);
CREATE INDEX IF NOT EXISTS idx_purchases_currency ON purchases(currency);

-- 6. Sales (Unified Wholesale & Retail + FIFO Profit & Payment Rollups)
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_code TEXT NOT NULL UNIQUE,
  sale_date TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'wholesale' CHECK (channel IN ('wholesale', 'retail')),
  customer_id INTEGER REFERENCES contacts(id) ON DELETE RESTRICT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty REAL NOT NULL CHECK (qty > 0),
  currency TEXT NOT NULL DEFAULT 'SGD',
  sale_price_per_unit_orig REAL NOT NULL DEFAULT 0,
  fx_rate REAL NOT NULL DEFAULT 1 CHECK (fx_rate > 0),
  fx_direction TEXT NOT NULL DEFAULT 'multiply' CHECK (fx_direction IN ('divide', 'multiply')),
  gross_revenue_base REAL NOT NULL DEFAULT 0,
  adjustment_base REAL NOT NULL DEFAULT 0,
  net_billed_base REAL NOT NULL DEFAULT 0,
  paid_base REAL NOT NULL DEFAULT 0,
  balance_due_base REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  cogs_base REAL NOT NULL DEFAULT 0,
  gross_profit_base REAL NOT NULL DEFAULT 0,
  unallocated_qty REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sales_product_date ON sales(product_id, sale_date, id);
CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_payment_status ON sales(payment_status);

-- 7. Sale Installment / Partial Payments
CREATE TABLE IF NOT EXISTS sale_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  payment_date TEXT NOT NULL,
  amount_base REAL NOT NULL CHECK (amount_base > 0),
  method TEXT NOT NULL DEFAULT 'PayNow',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sale_payments_sale_id ON sale_payments(sale_id);

-- 8. FIFO Batch Allocation Ledger (Deterministic per-product replay)
CREATE TABLE IF NOT EXISTS sale_batch_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  qty REAL NOT NULL CHECK (qty > 0),
  unit_landed_cost_base REAL NOT NULL,
  cost_base REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sba_sale ON sale_batch_allocations(sale_id);
CREATE INDEX IF NOT EXISTS idx_sba_purchase ON sale_batch_allocations(purchase_id);

-- 9. Multi-Currency Supplier Remittances
CREATE TABLE IF NOT EXISTS remittances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transfer_date TEXT NOT NULL,
  recipient_id INTEGER REFERENCES contacts(id) ON DELETE RESTRICT,
  base_amount_sent REAL NOT NULL CHECK (base_amount_sent > 0),
  target_currency TEXT NOT NULL DEFAULT 'INR',
  fx_rate REAL NOT NULL CHECK (fx_rate > 0),
  target_amount_received REAL NOT NULL CHECK (target_amount_received > 0),
  transfer_fee_base REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_remittances_currency_date ON remittances(target_currency, transfer_date);

-- 10. Operating Expenses
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_date TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'SGD',
  amount_orig REAL NOT NULL CHECK (amount_orig > 0),
  fx_rate REAL NOT NULL DEFAULT 1 CHECK (fx_rate > 0),
  fx_direction TEXT NOT NULL DEFAULT 'divide' CHECK (fx_direction IN ('divide', 'multiply')),
  amount_base REAL NOT NULL CHECK (amount_base > 0),
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category_id);

-- 11. Private R2 Attachments
CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('purchase', 'sale', 'sale_payment', 'remittance', 'expense')),
  entity_id INTEGER NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id);

-- Default Generic Business Profile & Settings
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('company_name', 'My Business Trading'),
  ('short_name', 'Business Portal'),
  ('tagline', 'Import, Wholesale & Retail Operations'),
  ('logo_initials', 'BP'),
  ('logo_r2_key', ''),
  ('phone', ''),
  ('email', ''),
  ('website', ''),
  ('reg_no', ''),
  ('theme_preset', 'forest'),
  ('primary_color', '#1B4332'),
  ('accent_color', '#B45309'),
  ('font_preset', 'modern'),
  ('base_currency', 'SGD'),
  ('default_origin_currency', 'INR'),
  ('default_unit', 'kg'),
  ('cost_labels_json', '{"origin1":"Origin Transport","origin2":"International Freight","local":"Local Handling / Delivery"}'),
  ('margin_tiers_json', '[10,20,30,40,50]'),
  ('opening_cash_base', '0'),
  ('opening_supplier_balances_json', '{}'),
  ('last_fx_rates_json', '{"INR":74,"USD":1.34,"MYR":3.30,"CNY":5.40}');

-- Standard Generic Expense Categories
INSERT OR IGNORE INTO expense_categories (name) VALUES
  ('Local Transport'),
  ('Import Tax / Customs'),
  ('Packaging & Labels'),
  ('Samples'),
  ('Marketing & Ads'),
  ('Bank / FX Fees'),
  ('Storage'),
  ('Miscellaneous');
