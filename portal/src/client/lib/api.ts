import type {
  Attachment,
  AttachmentEntityType,
  BusinessSettings,
  Contact,
  DashboardData,
  Expense,
  ExpenseCategory,
  FxDirection,
  InventoryItem,
  Product,
  ProductPnlRow,
  Purchase,
  Remittance,
  RemittanceCurrencySummary,
  Sale,
} from '../../shared/types';

interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as ApiResponse<T>;
  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `Request failed (${res.status})`);
  }
  return payload.data as T;
}

/**
 * Compresses large camera/receipt photos client-side before uploading to R2 (~150-300 KB).
 * PDFs and SVGs pass through untouched.
 */
export async function compressReceiptFile(file: File, maxDimension = 1600, quality = 0.78): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.size < 220 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        const scale = maxDimension / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '');
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export const api = {
  getMe: () => request<{ email: string }>('/api/me'),

  getLiveFxRate: (currency: string, base: string) =>
    request<{
      currency: string;
      baseCurrency: string;
      fxRate: number;
      fxDirection: FxDirection;
      date: string;
      source: string;
    }>(`/api/fx-rate?currency=${encodeURIComponent(currency)}&base=${encodeURIComponent(base)}`),

  // Settings & Branding
  getSettings: () => request<BusinessSettings>('/api/settings'),
  updateSettings: (body: Partial<BusinessSettings>) =>
    request<BusinessSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),
  uploadLogo: async (file: File) => {
    const processed = await compressReceiptFile(file, 512, 0.88);
    const form = new FormData();
    form.append('file', processed);
    return request<BusinessSettings>('/api/branding/logo', { method: 'POST', body: form });
  },
  deleteLogo: () => request<BusinessSettings>('/api/branding/logo', { method: 'DELETE' }),

  // Master Data
  getProducts: (includeArchived = false) =>
    request<Product[]>(`/api/products?includeArchived=${includeArchived}`),
  createProduct: (body: Record<string, unknown>) =>
    request<Product>('/api/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (id: number, body: Record<string, unknown>) =>
    request<Product>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProduct: (id: number) => request<{ deleted: boolean }>(`/api/products/${id}`, { method: 'DELETE' }),

  getContacts: (includeArchived = false) =>
    request<Contact[]>(`/api/contacts?includeArchived=${includeArchived}`),
  createContact: (body: Record<string, unknown>) =>
    request<Contact>('/api/contacts', { method: 'POST', body: JSON.stringify(body) }),
  updateContact: (id: number, body: Record<string, unknown>) =>
    request<Contact>(`/api/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteContact: (id: number) => request<{ deleted: boolean }>(`/api/contacts/${id}`, { method: 'DELETE' }),

  getExpenseCategories: (includeArchived = false) =>
    request<ExpenseCategory[]>(`/api/expense-categories?includeArchived=${includeArchived}`),
  createExpenseCategory: (name: string) =>
    request<ExpenseCategory>('/api/expense-categories', { method: 'POST', body: JSON.stringify({ name }) }),
  updateExpenseCategory: (id: number, body: { name?: string; is_archived?: number }) =>
    request<ExpenseCategory>(`/api/expense-categories/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteExpenseCategory: (id: number) =>
    request<{ deleted: boolean }>(`/api/expense-categories/${id}`, { method: 'DELETE' }),

  // Procurement
  getPurchases: (params?: { product_id?: number; status?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params?.product_id) q.set('product_id', String(params.product_id));
    if (params?.status) q.set('status', params.status);
    if (params?.from) q.set('from', params.from);
    if (params?.to) q.set('to', params.to);
    const qs = q.toString();
    return request<Purchase[]>(`/api/purchases${qs ? `?${qs}` : ''}`);
  },
  createPurchase: (body: Record<string, unknown>) =>
    request<Purchase>('/api/purchases', { method: 'POST', body: JSON.stringify(body) }),
  updatePurchase: (id: number, body: Record<string, unknown>) =>
    request<Purchase>(`/api/purchases/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deletePurchase: (id: number) => request<{ deleted: boolean }>(`/api/purchases/${id}`, { method: 'DELETE' }),

  // Sales & Payments
  getSales: (params?: { channel?: string; payment_status?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params?.channel) q.set('channel', params.channel);
    if (params?.payment_status) q.set('payment_status', params.payment_status);
    if (params?.from) q.set('from', params.from);
    if (params?.to) q.set('to', params.to);
    const qs = q.toString();
    return request<Sale[]>(`/api/sales${qs ? `?${qs}` : ''}`);
  },
  createSale: (body: Record<string, unknown>) =>
    request<Sale>('/api/sales', { method: 'POST', body: JSON.stringify(body) }),
  updateSale: (id: number, body: Record<string, unknown>) =>
    request<Sale>(`/api/sales/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteSale: (id: number) => request<{ deleted: boolean }>(`/api/sales/${id}`, { method: 'DELETE' }),
  addSalePayment: (saleId: number, body: Record<string, unknown>) =>
    request<Sale>(`/api/sales/${saleId}/payments`, { method: 'POST', body: JSON.stringify(body) }),
  deleteSalePayment: (saleId: number, paymentId: number) =>
    request<Sale>(`/api/sales/${saleId}/payments/${paymentId}`, { method: 'DELETE' }),

  // Remittances & Expenses
  getRemittanceSummary: () => request<RemittanceCurrencySummary[]>('/api/remittances/summary'),
  getRemittances: () => request<Remittance[]>('/api/remittances'),
  createRemittance: (body: Record<string, unknown>) =>
    request<Remittance>('/api/remittances', { method: 'POST', body: JSON.stringify(body) }),
  deleteRemittance: (id: number) =>
    request<{ deleted: boolean }>(`/api/remittances/${id}`, { method: 'DELETE' }),

  getExpenses: (categoryId?: number) =>
    request<Expense[]>(`/api/expenses${categoryId ? `?category_id=${categoryId}` : ''}`),
  createExpense: (body: Record<string, unknown>) =>
    request<Expense>('/api/expenses', { method: 'POST', body: JSON.stringify(body) }),
  deleteExpense: (id: number) => request<{ deleted: boolean }>(`/api/expenses/${id}`, { method: 'DELETE' }),

  // Attachments
  uploadAttachment: async (entityType: AttachmentEntityType, entityId: number, file: File) => {
    const compressed = await compressReceiptFile(file);
    const form = new FormData();
    form.append('entity_type', entityType);
    form.append('entity_id', String(entityId));
    form.append('file', compressed);
    return request<Attachment>('/api/attachments', { method: 'POST', body: form });
  },
  deleteAttachment: (id: string) =>
    request<{ deleted: boolean }>(`/api/attachments/${id}`, { method: 'DELETE' }),

  // Analytics
  getDashboard: (from?: string, to?: string) => {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    const qs = q.toString();
    return request<DashboardData>(`/api/dashboard${qs ? `?${qs}` : ''}`);
  },
  getInventory: () => request<InventoryItem[]>('/api/inventory'),
  getPnl: (from?: string, to?: string) => {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    const qs = q.toString();
    return request<{
      by_product: ProductPnlRow[];
      by_transaction: Sale[];
      total_expenses_base: number;
    }>(`/api/reports/pnl${qs ? `?${qs}` : ''}`);
  },
};
