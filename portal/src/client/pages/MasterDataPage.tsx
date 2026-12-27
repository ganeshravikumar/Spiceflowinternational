import React, { useEffect, useState } from 'react';
import { Archive, Edit2, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { COLOR_THEME_PRESETS, FONT_PRESETS } from '../../shared/themes';
import {
  CURRENCIES,
  PRODUCT_UNITS,
  type Contact,
  type ContactType,
  type ExpenseCategory,
  type FontPresetKey,
  type Product,
  type ProductUnit,
} from '../../shared/types';
import { BrandLogo } from '../components/Layout';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

type SubTab = 'profile' | 'products' | 'contacts' | 'categories';

export function MasterDataPage() {
  const { settings, refreshSettings, refreshMaster, refreshAll, bumpLogoVersion, showToast } =
    usePortal();
  const [subTab, setSubTab] = useState<SubTab>('profile');

  // --- Profile & Branding Form State ---
  const [companyName, setCompanyName] = useState('');
  const [shortName, setShortName] = useState('');
  const [tagline, setTagline] = useState('');
  const [logoInitials, setLogoInitials] = useState('BP');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [regNo, setRegNo] = useState('');
  const [themePreset, setThemePreset] = useState('forest');
  const [primaryColor, setPrimaryColor] = useState('#1B4332');
  const [accentColor, setAccentColor] = useState('#B45309');
  const [fontPreset, setFontPreset] = useState<FontPresetKey>('modern');
  const [baseCurrency, setBaseCurrency] = useState('SGD');
  const [defaultOriginCurrency, setDefaultOriginCurrency] = useState('INR');
  const [defaultUnit, setDefaultUnit] = useState<ProductUnit>('kg');
  const [labelOrigin1, setLabelOrigin1] = useState('Origin Transport');
  const [labelOrigin2, setLabelOrigin2] = useState('International Freight');
  const [labelLocal, setLabelLocal] = useState('Local Handling / Delivery');
  const [openingCash, setOpeningCash] = useState('0');
  const [openingSupplierCurr, setOpeningSupplierCurr] = useState('INR');
  const [openingSupplierAmt, setOpeningSupplierAmt] = useState('0');
  const [savingProfile, setSavingProfile] = useState(false);

  // --- Master Lists (including archived toggle) ---
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [allCategories, setAllCategories] = useState<ExpenseCategory[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  // --- Product Form ---
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodVariant, setProdVariant] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodUnit, setProdUnit] = useState<ProductUnit>('kg');
  const [prodNotes, setProdNotes] = useState('');

  // --- Contact Form ---
  const [editingContactId, setEditingContactId] = useState<number | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactType, setContactType] = useState<ContactType>('wholesale');
  const [contactCurrency, setContactCurrency] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactNotes, setContactNotes] = useState('');

  // --- Category Form ---
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  useEffect(() => {
    if (!settings) return;
    setCompanyName(settings.company_name);
    setShortName(settings.short_name);
    setTagline(settings.tagline);
    setLogoInitials(settings.logo_initials);
    setPhone(settings.phone);
    setEmail(settings.email);
    setWebsite(settings.website);
    setRegNo(settings.reg_no);
    setThemePreset(settings.theme_preset);
    setPrimaryColor(settings.primary_color);
    setAccentColor(settings.accent_color);
    setFontPreset(settings.font_preset);
    setBaseCurrency(settings.base_currency);
    setDefaultOriginCurrency(settings.default_origin_currency);
    setDefaultUnit(settings.default_unit);
    setProdUnit(settings.default_unit);
    setLabelOrigin1(settings.cost_labels.origin1);
    setLabelOrigin2(settings.cost_labels.origin2);
    setLabelLocal(settings.cost_labels.local);
    setOpeningCash(String(settings.opening_cash_base));
    const origCurr = settings.default_origin_currency || 'INR';
    setOpeningSupplierCurr(origCurr);
    setOpeningSupplierAmt(String(settings.opening_supplier_balances[origCurr] ?? 0));
  }, [settings]);

  const loadMasterLists = async (archived = showArchived) => {
    const [p, c, cat] = await Promise.all([
      api.getProducts(archived),
      api.getContacts(archived),
      api.getExpenseCategories(archived),
    ]);
    setAllProducts(p);
    setAllContacts(c);
    setAllCategories(cat);
  };

  useEffect(() => {
    void loadMasterLists(showArchived);
  }, [showArchived]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const openingBalances = {
        ...(settings?.opening_supplier_balances ?? {}),
        [openingSupplierCurr.toUpperCase()]: Number(openingSupplierAmt) || 0,
      };
      await api.updateSettings({
        company_name: companyName.trim(),
        short_name: shortName.trim(),
        tagline: tagline.trim(),
        logo_initials: logoInitials.trim().slice(0, 4),
        phone: phone.trim(),
        email: email.trim(),
        website: website.trim(),
        reg_no: regNo.trim(),
        theme_preset: themePreset,
        primary_color: primaryColor,
        accent_color: accentColor,
        font_preset: fontPreset,
        base_currency: baseCurrency,
        default_origin_currency: defaultOriginCurrency,
        default_unit: defaultUnit,
        cost_labels: {
          origin1: labelOrigin1.trim() || 'Origin Transport',
          origin2: labelOrigin2.trim() || 'International Freight',
          local: labelLocal.trim() || 'Local Handling / Delivery',
        },
        opening_cash_base: Number(openingCash) || 0,
        opening_supplier_balances: openingBalances,
      });
      await refreshAll();
      showToast('Business profile, theme & fonts saved!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await api.uploadLogo(file);
      bumpLogoVersion();
      await refreshSettings();
      showToast('Company logo updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Logo upload failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleLogoDelete = async () => {
    await api.deleteLogo();
    bumpLogoVersion();
    await refreshSettings();
    showToast('Logo removed — reverted to initials badge');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    try {
      const payload = {
        name: prodName.trim(),
        category: prodCategory.trim(),
        variant: prodVariant.trim(),
        sku: prodSku.trim() || null,
        unit: prodUnit,
        notes: prodNotes.trim(),
      };
      if (editingProductId) {
        await api.updateProduct(editingProductId, payload);
        showToast('Product updated across all linked records');
      } else {
        await api.createProduct(payload);
        showToast('Product added to catalog');
      }
      setEditingProductId(null);
      setProdName('');
      setProdCategory('');
      setProdVariant('');
      setProdSku('');
      setProdNotes('');
      await Promise.all([loadMasterLists(), refreshMaster()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save product');
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim()) return;
    try {
      const payload = {
        name: contactName.trim(),
        type: contactType,
        default_currency: contactType === 'supplier' ? contactCurrency || null : null,
        phone: contactPhone.trim(),
        notes: contactNotes.trim(),
      };
      if (editingContactId) {
        await api.updateContact(editingContactId, payload);
        showToast('Contact updated');
      } else {
        await api.createContact(payload);
        showToast('Contact added');
      }
      setEditingContactId(null);
      setContactName('');
      setContactPhone('');
      setContactNotes('');
      setContactCurrency('');
      await Promise.all([loadMasterLists(), refreshMaster()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save contact');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await api.createExpenseCategory(newCategoryName.trim());
      setNewCategoryName('');
      await Promise.all([loadMasterLists(), refreshMaster()]);
      showToast('Expense category added');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add category');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Business Profile &amp; Master Data</h1>
          <p className="text-xs text-stone-500">
            Configure your company branding, logo, colors, fonts, units, and catalogs anytime
          </p>
        </div>
        {subTab !== 'profile' && (
          <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded"
            />
            Show archived items
          </label>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ['profile', 'Business Profile & Theme'],
            ['products', `Products (${allProducts.length})`],
            ['contacts', `Contacts (${allContacts.length})`],
            ['categories', `Expense Categories (${allCategories.length})`],
          ] as [SubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-2 rounded-xl border font-medium transition cursor-pointer ${
              subTab === id
                ? 'bg-brand text-white border-transparent font-semibold'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: BUSINESS PROFILE, LOGO, COLORS & FONTS */}
      {subTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-5">
          {/* 1. Company Identity & Logo */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-sm text-stone-900 pb-2 border-b border-stone-100">
              1. Company Identity &amp; Logo
            </h2>
            <div className="flex flex-wrap items-center gap-4 bg-stone-50 p-4 rounded-xl border border-stone-200">
              <BrandLogo size="lg" />
              <div className="flex-1 min-w-[200px] space-y-2 text-xs">
                <div className="font-semibold text-stone-800">
                  Company Logo (PNG, JPG, WebP, or SVG — stored privately in R2)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand text-white font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) => void handleLogoUpload(e)}
                      className="hidden"
                    />
                  </label>
                  {settings?.has_logo && (
                    <button
                      type="button"
                      onClick={() => void handleLogoDelete()}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 cursor-pointer"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-stone-600 font-medium mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Short Sidebar Name</label>
                <input
                  type="text"
                  required
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Monogram Initials (Fallback)</label>
                <input
                  type="text"
                  maxLength={4}
                  value={logoInitials}
                  onChange={(e) => setLogoInitials(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 uppercase font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-stone-600 font-medium mb-1">Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g., Direct-Origin Wholesale or Curated Boutique Wear"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Registration / UEN</label>
                <input
                  type="text"
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Phone / WhatsApp</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Business Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Website</label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
            </div>
          </div>

          {/* 2. Color Theme & Font Pairing */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4 text-xs">
            <h2 className="font-semibold text-sm text-stone-900 pb-2 border-b border-stone-100">
              2. Color Theme &amp; Font Pairing
            </h2>
            <div>
              <label className="block text-stone-600 font-medium mb-2">Brand Color Presets</label>
              <div className="flex flex-wrap gap-2">
                {COLOR_THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setThemePreset(preset.id);
                      setPrimaryColor(preset.primary);
                      setAccentColor(preset.accent);
                    }}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white cursor-pointer transition ${
                      primaryColor.toLowerCase() === preset.primary.toLowerCase()
                        ? 'border-stone-900 ring-2 ring-stone-900/15 font-semibold'
                        : 'border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.primary }}
                    />
                    <span
                      className="w-3 h-3 rounded-full -ml-2.5 border border-white"
                      style={{ backgroundColor: preset.accent }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 font-medium text-stone-700">
                Custom Primary:
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => {
                    setThemePreset('custom');
                    setPrimaryColor(e.target.value);
                  }}
                  className="w-9 h-9 rounded-lg border border-stone-300 cursor-pointer"
                />
                <span className="font-mono text-stone-500">{primaryColor}</span>
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-stone-700">
                Custom Accent:
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => {
                    setThemePreset('custom');
                    setAccentColor(e.target.value);
                  }}
                  className="w-9 h-9 rounded-lg border border-stone-300 cursor-pointer"
                />
                <span className="font-mono text-stone-500">{accentColor}</span>
              </label>
            </div>

            <div>
              <label className="block text-stone-600 font-medium mb-2">Font Pairing</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {Object.values(FONT_PRESETS).map((fp) => (
                  <button
                    key={fp.key}
                    type="button"
                    onClick={() => setFontPreset(fp.key)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      fontPreset === fp.key
                        ? 'border-stone-900 bg-stone-50 ring-2 ring-stone-900/10'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-bold text-sm text-stone-900">{fp.label}</div>
                    <div className="text-stone-500 mt-0.5">{fp.description}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Trading Defaults, Logistics Labels & Opening Balances */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4 text-xs">
            <h2 className="font-semibold text-sm text-stone-900 pb-2 border-b border-stone-100">
              3. Trading Defaults, Custom Logistics Labels &amp; Opening Balances
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-stone-600 font-medium mb-1">Base Reporting Currency</label>
                <select
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Default Purchase Currency</label>
                <select
                  value={defaultOriginCurrency}
                  onChange={(e) => setDefaultOriginCurrency(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Default Product Unit</label>
                <select
                  value={defaultUnit}
                  onChange={(e) => setDefaultUnit(e.target.value as ProductUnit)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Origin Logistics Label 1</label>
                <input
                  type="text"
                  value={labelOrigin1}
                  onChange={(e) => setLabelOrigin1(e.target.value)}
                  placeholder="e.g., Transport to Chennai or Domestic Courier"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Origin Logistics Label 2</label>
                <input
                  type="text"
                  value={labelOrigin2}
                  onChange={(e) => setLabelOrigin2(e.target.value)}
                  placeholder="e.g., Air/Sea Freight or Int'l Box Shipping"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Local Cost Label</label>
                <input
                  type="text"
                  value={labelLocal}
                  onChange={(e) => setLabelLocal(e.target.value)}
                  placeholder="e.g., Local Delivery / Handling"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Opening Cash in Hand ({baseCurrency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Opening Supplier Balance Currency
                </label>
                <select
                  value={openingSupplierCurr}
                  onChange={(e) => {
                    const curr = e.target.value;
                    setOpeningSupplierCurr(curr);
                    setOpeningSupplierAmt(String(settings?.opening_supplier_balances[curr] ?? 0));
                  }}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  {CURRENCIES.filter((c) => c !== baseCurrency).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Opening Supplier Balance ({openingSupplierCurr})
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={openingSupplierAmt}
                  onChange={(e) => setOpeningSupplierAmt(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-brand text-white font-semibold hover:opacity-95 transition cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? 'Saving...' : 'Save Business Profile & Theme'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: PRODUCTS */}
      {subTab === 'products' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-3 text-xs"
          >
            <div className="font-semibold text-sm text-stone-900">
              {editingProductId ? 'Edit Product' : 'Add Product to Catalog'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-stone-600 font-medium mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="e.g., Green Cardamom or Cotton Kurta"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Category</label>
                <input
                  type="text"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  placeholder="e.g., Spices, Dresses"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Variant / Grade / Size</label>
                <input
                  type="text"
                  value={prodVariant}
                  onChange={(e) => setProdVariant(e.target.value)}
                  placeholder="e.g., 8mm Bold or Size M · Navy"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">SKU (optional)</label>
                <input
                  type="text"
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value)}
                  placeholder="e.g., ITEM-001"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Unit *</label>
                <select
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value as ProductUnit)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={prodNotes}
                onChange={(e) => setProdNotes(e.target.value)}
                placeholder="Optional product notes..."
                className="flex-1 min-w-[200px] rounded-lg border border-stone-300 px-3 py-2"
              />
              <div className="flex gap-2">
                {editingProductId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProductId(null);
                      setProdName('');
                      setProdCategory('');
                      setProdVariant('');
                      setProdSku('');
                      setProdNotes('');
                    }}
                    className="px-3 py-2 rounded-lg border border-stone-300 text-stone-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand text-white font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingProductId ? 'Update Product' : 'Add Product'}</span>
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm divide-y divide-stone-100 text-xs">
            {allProducts.length === 0 ? (
              <div className="p-8 text-center text-stone-500">
                No products yet. Add your first product above to begin recording purchases and sales.
              </div>
            ) : (
              allProducts.map((p) => (
                <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-stone-900">
                      {p.name}{' '}
                      {p.variant && <span className="font-normal text-stone-500">· {p.variant}</span>}
                      {p.is_archived === 1 && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-stone-200 text-stone-600 text-[11px]">
                          Archived
                        </span>
                      )}
                    </div>
                    <div className="text-stone-500 mt-0.5">
                      {p.category || 'Uncategorized'} · Unit: <strong>{p.unit}</strong>
                      {p.sku ? ` · SKU: ${p.sku}` : ''} · Stock: {p.stock_on_hand ?? 0} {p.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProductId(p.id);
                        setProdName(p.name);
                        setProdCategory(p.category);
                        setProdVariant(p.variant);
                        setProdSku(p.sku ?? '');
                        setProdUnit(p.unit);
                        setProdNotes(p.notes);
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                      title="Edit"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateProduct(p.id, { is_archived: p.is_archived ? 0 : 1 });
                        await Promise.all([loadMasterLists(), refreshMaster()]);
                        showToast(p.is_archived ? 'Product restored' : 'Product archived');
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                      title={p.is_archived ? 'Restore' : 'Archive'}
                    >
                      {p.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.deleteProduct(p.id);
                          await Promise.all([loadMasterLists(), refreshMaster()]);
                          showToast('Product deleted');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Cannot delete product');
                        }
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete unused product"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CONTACTS */}
      {subTab === 'contacts' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveContact}
            className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-3 text-xs"
          >
            <div className="font-semibold text-sm text-stone-900">
              {editingContactId ? 'Edit Contact' : 'Add Customer or Supplier'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-stone-600 font-medium mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Type *</label>
                <select
                  value={contactType}
                  onChange={(e) => setContactType(e.target.value as ContactType)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  <option value="wholesale">Wholesale Customer</option>
                  <option value="retail">Retail Customer</option>
                  <option value="supplier">Supplier / Sourcing Partner</option>
                </select>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Phone / WhatsApp</label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              {contactType === 'supplier' ? (
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Default Currency</label>
                  <select
                    value={contactCurrency}
                    onChange={(e) => setContactCurrency(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                  >
                    <option value="">Any</option>
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Notes</label>
                  <input
                    type="text"
                    value={contactNotes}
                    onChange={(e) => setContactNotes(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              {editingContactId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingContactId(null);
                    setContactName('');
                    setContactPhone('');
                    setContactNotes('');
                  }}
                  className="px-3 py-2 rounded-lg border border-stone-300 text-stone-700 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand text-white font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingContactId ? 'Update Contact' : 'Add Contact'}</span>
              </button>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm divide-y divide-stone-100 text-xs">
            {allContacts.length === 0 ? (
              <div className="p-8 text-center text-stone-500">No contacts added yet.</div>
            ) : (
              allContacts.map((c) => (
                <div key={c.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-stone-900">
                      {c.name}
                      <span className="ml-2 px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 font-medium capitalize">
                        {c.type}
                      </span>
                      {c.default_currency && (
                        <span className="ml-1.5 px-2 py-0.5 rounded-md bg-brand-soft font-medium">
                          {c.default_currency}
                        </span>
                      )}
                    </div>
                    <div className="text-stone-500 mt-0.5">
                      {c.phone || 'No phone'} {c.notes ? `· ${c.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingContactId(c.id);
                        setContactName(c.name);
                        setContactType(c.type);
                        setContactCurrency(c.default_currency ?? '');
                        setContactPhone(c.phone);
                        setContactNotes(c.notes);
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateContact(c.id, { is_archived: c.is_archived ? 0 : 1 });
                        await Promise.all([loadMasterLists(), refreshMaster()]);
                        showToast(c.is_archived ? 'Contact restored' : 'Contact archived');
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      {c.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: EXPENSE CATEGORIES */}
      {subTab === 'categories' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCategory}
            className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm flex flex-wrap gap-2 text-xs"
          >
            <input
              type="text"
              required
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="New expense category name..."
              className="flex-1 min-w-[200px] rounded-lg border border-stone-300 px-3 py-2"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand text-white font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Category</span>
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm divide-y divide-stone-100 text-xs">
            {allCategories.map((cat) => (
              <div key={cat.id} className="px-4 py-3 flex items-center justify-between gap-2">
                {editingCatId === cat.id ? (
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="text"
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      className="rounded-lg border border-stone-300 px-2.5 py-1.5 flex-1"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateExpenseCategory(cat.id, { name: editingCatName.trim() });
                        setEditingCatId(null);
                        await Promise.all([loadMasterLists(), refreshMaster()]);
                        showToast('Category renamed');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-brand text-white font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="px-2.5 py-1.5 rounded-lg border border-stone-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="font-medium text-stone-900">
                      {cat.name}
                      {cat.is_archived === 1 && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-stone-200 text-stone-600 text-[11px]">
                          Archived
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setEditingCatName(cat.name);
                        }}
                        className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateExpenseCategory(cat.id, { is_archived: cat.is_archived ? 0 : 1 });
                          await Promise.all([loadMasterLists(), refreshMaster()]);
                        }}
                        className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                      >
                        {cat.is_archived ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
