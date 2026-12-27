import React, { useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Calculator,
  DollarSign,
  Home,
  Package,
  Plus,
  Receipt,
  Settings,
  X,
} from 'lucide-react';
import { formatMoney } from '../../shared/costing';
import { usePortal, type NavTab } from '../context/PortalContext';

const NAV_ITEMS: { id: NavTab; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: Home },
  { id: 'procurement', label: 'Procurement', short: 'Buy', icon: Package },
  { id: 'pricing', label: 'Pricing Calculator', short: 'Pricing', icon: Calculator },
  { id: 'sales', label: 'Sales & Receivables', short: 'Sell', icon: DollarSign },
  { id: 'remittances', label: 'Supplier Remittances', short: 'Suppliers', icon: ArrowLeftRight },
  { id: 'expenses', label: 'Expenses', short: 'Expenses', icon: Receipt },
  { id: 'reports', label: 'Inventory & P&L', short: 'Reports', icon: BarChart3 },
  { id: 'master', label: 'Profile & Master Data', short: 'Settings', icon: Settings },
];

export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const { settings, logoVersion } = usePortal();
  const dims =
    size === 'sm' ? 'w-7 h-7 text-xs' : size === 'lg' ? 'w-14 h-14 text-lg' : 'w-9 h-9 text-sm';

  if (settings?.has_logo) {
    return (
      <img
        src={`/api/branding/logo?v=${logoVersion}-${encodeURIComponent(settings.logo_r2_key)}`}
        alt={settings.company_name}
        className={`${dims} rounded-xl object-cover bg-white border border-white/20 shrink-0 shadow-sm`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-xl bg-accent text-white font-bold flex items-center justify-center shrink-0 shadow-sm`}
    >
      {settings?.logo_initials || 'BP'}
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { settings, userEmail, sidebarSummary, activeTab, setActiveTab, toast } = usePortal();
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const baseCurrency = settings?.base_currency || 'SGD';
  const primarySupplier = sidebarSummary?.supplier_balances?.[0];
  const moreTabs: NavTab[] = ['pricing', 'remittances', 'expenses', 'reports', 'master'];

  const handleQuickJump = (tab: NavTab) => {
    setQuickAddOpen(false);
    setActiveTab(tab);
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F6F5F0] text-stone-900">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-brand text-white/90 shadow-lg z-30">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <BrandLogo size="md" />
          <div className="min-w-0">
            <div className="font-heading font-bold text-sm text-white leading-tight truncate">
              {settings?.short_name || 'Business Portal'}
            </div>
            <div className="text-xs text-white/70 truncate">
              {settings?.tagline || 'Trading Operations'}
            </div>
          </div>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="w-full py-2.5 px-3 rounded-xl bg-accent hover:opacity-95 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Quick Entry</span>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-white/15 text-white font-semibold'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5 text-xs">
          <div className="bg-black/20 rounded-xl p-3 space-y-1.5">
            <div className="flex justify-between text-white/75">
              <span>Cash ({baseCurrency})</span>
              <span className="font-semibold text-white tabular-nums">
                {formatMoney(sidebarSummary?.kpis.cash_in_hand_base ?? 0, baseCurrency)}
              </span>
            </div>
            {primarySupplier && (
              <div className="flex justify-between text-white/75">
                <span>Owed ({primarySupplier.currency})</span>
                <span className="font-semibold text-amber-300 tabular-nums">
                  {formatMoney(primarySupplier.balance_owed_orig, primarySupplier.currency)}
                </span>
              </div>
            )}
          </div>
          <div className="text-white/70 truncate px-1" title={userEmail}>
            {userEmail || 'Authenticated Owner'}
          </div>
        </div>
      </aside>

      {/* Mobile Top Header + Module Strip */}
      <div className="md:hidden sticky top-0 z-30">
        <header className="bg-brand text-white px-4 py-3 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" />
            <div className="min-w-0">
              <div className="font-heading font-bold text-sm leading-tight truncate">
                {settings?.short_name || 'Business Portal'}
              </div>
              <div className="text-[11px] text-white/75 truncate">{userEmail}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('master')}
            className="p-2 rounded-lg bg-white/10 text-white"
            aria-label="Business Profile & Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </header>

        <div className="bg-white border-b border-stone-200 px-3 py-2 flex gap-1.5 overflow-x-auto hide-scrollbar text-xs">
          {[
            { id: 'pricing' as NavTab, label: 'Pricing Calc' },
            { id: 'remittances' as NavTab, label: 'Suppliers FX' },
            { id: 'expenses' as NavTab, label: 'Expenses' },
            { id: 'reports' as NavTab, label: 'Inventory & P&L' },
            { id: 'master' as NavTab, label: 'Profile & Master' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setActiveTab(pill.id)}
              className={`px-3 py-1 rounded-full whitespace-nowrap font-medium ${
                activeTab === pill.id ? 'bg-brand-soft font-semibold' : 'bg-stone-100 text-stone-600'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-8">
        <div className="max-w-6xl mx-auto p-4 md:p-6">{children}</div>
      </main>

      {/* Mobile Bottom 5-Tab Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-stone-200 px-2 py-2 grid grid-cols-5 items-center text-center">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center gap-0.5 text-xs ${
            activeTab === 'dashboard' ? 'text-brand font-bold' : 'text-stone-500'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('procurement')}
          className={`flex flex-col items-center gap-0.5 text-xs ${
            activeTab === 'procurement' ? 'text-brand font-bold' : 'text-stone-500'
          }`}
        >
          <Package className="w-5 h-5" />
          <span>Buy</span>
        </button>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="w-12 h-12 -mt-6 rounded-full bg-accent text-white shadow-lg flex items-center justify-center border-4 border-[#F6F5F0]"
            aria-label="Quick Add"
          >
            <Plus className="w-6 h-6" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className={`flex flex-col items-center gap-0.5 text-xs ${
            activeTab === 'sales' ? 'text-brand font-bold' : 'text-stone-500'
          }`}
        >
          <DollarSign className="w-5 h-5" />
          <span>Sell</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(moreTabs.includes(activeTab) ? activeTab : 'reports')}
          className={`flex flex-col items-center gap-0.5 text-xs ${
            moreTabs.includes(activeTab) ? 'text-brand font-bold' : 'text-stone-500'
          }`}
        >
          <BarChart3 className="w-5 h-5" />
          <span>Reports</span>
        </button>
      </nav>

      {/* Quick Entry Sheet Modal */}
      {quickAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setQuickAddOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-sm w-full shadow-2xl border border-stone-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <div className="font-heading font-semibold text-sm">Quick Add Transaction</div>
              <button
                type="button"
                onClick={() => setQuickAddOpen(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                onClick={() => handleQuickJump('sales')}
                className="p-4 rounded-xl border border-stone-200 hover:border-emerald-600 text-left transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-900 flex items-center justify-center font-bold mb-2">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div className="font-semibold text-stone-900">New Sale</div>
                <div className="text-stone-500 mt-0.5">Wholesale or Retail</div>
              </button>
              <button
                type="button"
                onClick={() => handleQuickJump('procurement')}
                className="p-4 rounded-xl border border-stone-200 hover:border-sky-600 text-left transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-sky-100 text-sky-900 flex items-center justify-center font-bold mb-2">
                  <Package className="w-5 h-5" />
                </div>
                <div className="font-semibold text-stone-900">New Purchase</div>
                <div className="text-stone-500 mt-0.5">Batch &amp; landed cost</div>
              </button>
              <button
                type="button"
                onClick={() => handleQuickJump('expenses')}
                className="p-4 rounded-xl border border-stone-200 hover:border-amber-600 text-left transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-900 flex items-center justify-center font-bold mb-2">
                  <Receipt className="w-5 h-5" />
                </div>
                <div className="font-semibold text-stone-900">Log Expense</div>
                <div className="text-stone-500 mt-0.5">Snap receipt photo</div>
              </button>
              <button
                type="button"
                onClick={() => handleQuickJump('remittances')}
                className="p-4 rounded-xl border border-stone-200 hover:border-purple-600 text-left transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-purple-100 text-purple-900 flex items-center justify-center font-bold mb-2">
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
                <div className="font-semibold text-stone-900">Supplier Transfer</div>
                <div className="text-stone-500 mt-0.5">Settle foreign balance</div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 bg-stone-900 text-white text-xs px-4 py-2.5 rounded-xl shadow-lg border border-stone-700">
          {toast}
        </div>
      )}
    </div>
  );
}
