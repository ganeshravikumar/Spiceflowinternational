import React from 'react';
import { Layout } from './components/Layout';
import { PortalProvider, usePortal } from './context/PortalContext';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { MasterDataPage } from './pages/MasterDataPage';
import { PricingPage } from './pages/PricingPage';
import { ProcurementPage } from './pages/ProcurementPage';
import { RemittancesPage } from './pages/RemittancesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SalesPage } from './pages/SalesPage';

function PortalRouter() {
  const { activeTab, loading, error, refreshAll } = usePortal();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5F0] text-stone-600 text-sm">
        Loading Business Portal...
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5F0] p-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-6 max-w-md w-full shadow-sm space-y-3 text-center">
          <div className="font-heading font-bold text-base text-stone-900">
            Unable to Connect to Portal API
          </div>
          <p className="text-xs text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <Layout>
      {activeTab === 'dashboard' && <DashboardPage />}
      {activeTab === 'procurement' && <ProcurementPage />}
      {activeTab === 'pricing' && <PricingPage />}
      {activeTab === 'sales' && <SalesPage />}
      {activeTab === 'remittances' && <RemittancesPage />}
      {activeTab === 'expenses' && <ExpensesPage />}
      {activeTab === 'reports' && <ReportsPage />}
      {activeTab === 'master' && <MasterDataPage />}
    </Layout>
  );
}

export function App() {
  return (
    <PortalProvider>
      <PortalRouter />
    </PortalProvider>
  );
}

export default App;
