import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { FONT_PRESETS, hexToRgba } from '../../shared/themes';
import type {
  BusinessSettings,
  Contact,
  DashboardData,
  ExpenseCategory,
  Product,
} from '../../shared/types';
import { api } from '../lib/api';

export type NavTab =
  | 'dashboard'
  | 'procurement'
  | 'pricing'
  | 'sales'
  | 'remittances'
  | 'expenses'
  | 'reports'
  | 'master';

interface PortalContextValue {
  userEmail: string;
  settings: BusinessSettings | null;
  logoVersion: number;
  products: Product[];
  contacts: Contact[];
  categories: ExpenseCategory[];
  sidebarSummary: DashboardData | null;
  loading: boolean;
  error: string | null;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  refreshAll: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshMaster: () => Promise<void>;
  bumpLogoVersion: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

function applyThemeToDocument(settings: BusinessSettings) {
  const root = document.documentElement;
  root.style.setProperty('--brand-primary', settings.primary_color);
  root.style.setProperty('--brand-accent', settings.accent_color);
  root.style.setProperty('--brand-soft', hexToRgba(settings.primary_color, 0.1));
  root.style.setProperty('--brand-soft-border', hexToRgba(settings.primary_color, 0.24));

  const font = FONT_PRESETS[settings.font_preset] ?? FONT_PRESETS.modern;
  root.style.setProperty('--font-heading', font.headingFamily);
  root.style.setProperty('--font-body', font.bodyFamily);

  // Inject/update Google Fonts stylesheet for chosen pairing
  let linkEl = document.getElementById('bp-google-fonts') as HTMLLinkElement | null;
  if (!linkEl) {
    linkEl = document.createElement('link');
    linkEl.id = 'bp-google-fonts';
    linkEl.rel = 'stylesheet';
    document.head.appendChild(linkEl);
  }
  if (linkEl.href !== font.googleFontsUrl) {
    linkEl.href = font.googleFontsUrl;
  }

  // Update browser title & theme-color meta tag
  document.title = `${settings.company_name} — Business Portal`;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', settings.primary_color);
  }

  // Update favicon to uploaded logo if present
  const favicon = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
  if (favicon && settings.has_logo) {
    favicon.href = `/api/branding/logo?v=${encodeURIComponent(settings.logo_r2_key)}`;
  }
}

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [userEmail, setUserEmail] = useState('');
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [logoVersion, setLogoVersion] = useState(1);
  const [products, setProducts] = useState<Product[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [sidebarSummary, setSidebarSummary] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout((window as unknown as { __bpToast?: number }).__bpToast);
    (window as unknown as { __bpToast?: number }).__bpToast = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const refreshSettings = useCallback(async () => {
    const s = await api.getSettings();
    setSettings(s);
    applyThemeToDocument(s);
  }, []);

  const refreshMaster = useCallback(async () => {
    const [p, c, cat] = await Promise.all([
      api.getProducts(false),
      api.getContacts(false),
      api.getExpenseCategories(false),
    ]);
    setProducts(p);
    setContacts(c);
    setCategories(cat);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      setError(null);
      const [me, s, p, c, cat, dash] = await Promise.all([
        api.getMe(),
        api.getSettings(),
        api.getProducts(false),
        api.getContacts(false),
        api.getExpenseCategories(false),
        api.getDashboard(),
      ]);
      setUserEmail(me.email);
      setSettings(s);
      applyThemeToDocument(s);
      setProducts(p);
      setContacts(c);
      setCategories(cat);
      setSidebarSummary(dash);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load portal data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const bumpLogoVersion = useCallback(() => setLogoVersion((v) => v + 1), []);

  return (
    <PortalContext.Provider
      value={{
        userEmail,
        settings,
        logoVersion,
        products,
        contacts,
        categories,
        sidebarSummary,
        loading,
        error,
        activeTab,
        setActiveTab,
        refreshAll,
        refreshSettings,
        refreshMaster,
        bumpLogoVersion,
        toast,
        showToast,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used inside PortalProvider');
  return ctx;
}
