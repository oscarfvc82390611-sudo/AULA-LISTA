import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  buildOfficialSalesUrl,
  buildOfficialTrialUrl,
  buildWhatsAppLink,
  DEFAULT_TRIAL_LINK_TOKEN,
  formatCop,
  PAYMENT_METHODS,
} from '../constants/education';
import {
  adminCreateLicense,
  adminUpdateLicenseSale,
  generateTrialLinkToken,
  saveSystemConfig,
} from '../services/firestoreService';
import type {
  CommercialLicense,
  LicenseType,
  PaymentMethod,
  SalePaymentStatus,
  SystemConfig,
} from '../types';

interface AdminSalesControlProps {
  adminUid: string;
  licenses: CommercialLicense[];
  systemConfig: SystemConfig;
  onRefreshData: () => Promise<void>;
  onConfigUpdated: () => Promise<void>;
}

function formatLicenseDate(lic: CommercialLicense): string {
  const ms = lic.createdAt?.toMillis?.();
  if (!ms) return 'Reciente';
  return new Date(ms).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getLicenseMonthKey(lic: CommercialLicense): string {
  const ms = lic.createdAt?.toMillis?.();
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function buildDirectPhoneWhatsApp(phone: string | undefined, message: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits.length === 10 && digits.startsWith('3')) {
    return `https://wa.me/57${digits}?text=${encodeURIComponent(message)}`;
  }
  if (digits.length >= 11) {
    return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  }
  return buildWhatsAppLink(message);
}

export const AdminSalesControl: React.FC<AdminSalesControlProps> = ({
  adminUid,
  licenses,
  systemConfig,
  onRefreshData,
  onConfigUpdated,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [updatingLinkCfg, setUpdatingLinkCfg] = useState(false);

  // Quick Sale Form
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [saleType, setSaleType] = useState<LicenseType>('lifetime');
  const [salePrice, setSalePrice] = useState(systemConfig.lifetimePriceCop);
  const [saleCredits, setSaleCredits] = useState(systemConfig.lifetimeMonthlyLimit);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Nequi');
  const [paymentStatus, setPaymentStatus] = useState<SalePaymentStatus>('paid');
  const [saleNotes, setSaleNotes] = useState('');
  const [savingSale, setSavingSale] = useState(false);
  const [lastCreatedSale, setLastCreatedSale] = useState<CommercialLicense | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SalePaymentStatus>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [updatingCode, setUpdatingCode] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const trialToken = systemConfig.trialLinkToken || DEFAULT_TRIAL_LINK_TOKEN;
  const trialLinkEnabled = systemConfig.trialLinkEnabled !== false;
  const officialTrialUrl = buildOfficialTrialUrl(trialToken);
  const officialSalesUrl = buildOfficialSalesUrl();

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleToggleTrialLink = async () => {
    setUpdatingLinkCfg(true);
    setError(null);
    setNotice(null);
    try {
      await saveSystemConfig({
        trialLimit: systemConfig.trialLimit,
        lifetimeMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
        defaultPackCredits: systemConfig.defaultPackCredits,
        lifetimePriceCop: systemConfig.lifetimePriceCop,
        packPriceCop: systemConfig.packPriceCop,
        requireLicenseToUse: systemConfig.requireLicenseToUse ?? true,
        trialLinkEnabled: !trialLinkEnabled,
        trialLinkToken: trialToken,
      });
      await onConfigUpdated();
      setNotice(
        !trialLinkEnabled
          ? 'Link oficial de prueba de 15 créditos habilitado.'
          : 'Link oficial de prueba pausado. Nadie nuevo podrá activar prueba hasta que lo reactives.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado del link de prueba.');
    } finally {
      setUpdatingLinkCfg(false);
    }
  };

  const handleRotateTrialLink = async () => {
    setUpdatingLinkCfg(true);
    setError(null);
    setNotice(null);
    try {
      const nextToken = generateTrialLinkToken();
      await saveSystemConfig({
        trialLimit: systemConfig.trialLimit,
        lifetimeMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
        defaultPackCredits: systemConfig.defaultPackCredits,
        lifetimePriceCop: systemConfig.lifetimePriceCop,
        packPriceCop: systemConfig.packPriceCop,
        requireLicenseToUse: systemConfig.requireLicenseToUse ?? true,
        trialLinkEnabled: true,
        trialLinkToken: nextToken,
      });
      await onConfigUpdated();
      setNotice(`Se generó un nuevo link oficial de prueba (${nextToken}). Los links anteriores ya no activarán pruebas nuevas.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo rotar el enlace de prueba.');
    } finally {
      setUpdatingLinkCfg(false);
    }
  };

  const handleSaleTypeChange = (next: LicenseType) => {
    setSaleType(next);
    if (next === 'lifetime') {
      setSalePrice(systemConfig.lifetimePriceCop);
      setSaleCredits(systemConfig.lifetimeMonthlyLimit);
    } else {
      setSalePrice(systemConfig.packPriceCop);
      setSaleCredits(systemConfig.defaultPackCredits);
    }
  };

  const handleRegisterSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSale(true);
    setError(null);
    setNotice(null);
    try {
      const created = await adminCreateLicense(adminUid, {
        type: saleType,
        monthlyLimit: saleType === 'lifetime' ? saleCredits : 0,
        bonusCredits: saleType === 'pack' ? saleCredits : 0,
        priceCop: salePrice,
        reservedEmail: buyerEmail,
        buyerName,
        buyerPhone,
        paymentMethod,
        paymentStatus,
        notes: saleNotes || (buyerName ? `Venta ${buyerName}` : ''),
      });
      setLastCreatedSale(created);
      setBuyerName('');
      setBuyerEmail('');
      setBuyerPhone('');
      setSaleNotes('');
      await onRefreshData();
      setNotice(`Venta registrada y código único generado: ${created.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la venta.');
    } finally {
      setSavingSale(false);
    }
  };

  const handleQuickPaymentStatus = async (lic: CommercialLicense, nextStatus: SalePaymentStatus) => {
    setUpdatingCode(lic.code);
    setError(null);
    try {
      await adminUpdateLicenseSale(lic.code, {
        buyerName: lic.buyerName || '',
        buyerPhone: lic.buyerPhone || '',
        reservedEmail: lic.reservedEmail || '',
        priceCop: lic.priceCop,
        paymentMethod: lic.paymentMethod || 'Nequi',
        paymentStatus: nextStatus,
        notes: lic.notes || '',
      });
      await onRefreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado del pago.');
    } finally {
      setUpdatingCode(null);
    }
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    licenses.forEach((l) => {
      const mk = getLicenseMonthKey(l);
      if (mk) set.add(mk);
    });
    return Array.from(set).sort().reverse();
  }, [licenses]);

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const financialStats = useMemo(() => {
    let totalPaidCop = 0;
    let monthPaidCop = 0;
    let monthSalesCount = 0;
    let pendingCop = 0;
    let lifetimeSold = 0;
    let packsSold = 0;

    licenses.forEach((lic) => {
      const pStatus: SalePaymentStatus =
        lic.paymentStatus || (lic.status === 'revoked' ? 'refunded' : 'paid');
      const isCountableSale = lic.status !== 'revoked' && pStatus !== 'refunded';
      if (!isCountableSale) return;

      if (pStatus === 'paid') {
        totalPaidCop += lic.priceCop || 0;
        if (getLicenseMonthKey(lic) === currentMonthKey) {
          monthPaidCop += lic.priceCop || 0;
          monthSalesCount += 1;
        }
        if (lic.type === 'lifetime') lifetimeSold += 1;
        else packsSold += 1;
      } else if (pStatus === 'pending') {
        pendingCop += lic.priceCop || 0;
      }
    });

    return {
      totalPaidCop,
      monthPaidCop,
      monthSalesCount,
      pendingCop,
      lifetimeSold,
      packsSold,
    };
  }, [licenses, currentMonthKey]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return licenses.filter((lic) => {
      const effectiveStatus: SalePaymentStatus =
        lic.paymentStatus || (lic.status === 'revoked' ? 'refunded' : 'paid');
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (monthFilter !== 'all' && getLicenseMonthKey(lic) !== monthFilter) return false;
      if (!q) return true;
      return (
        lic.code.toLowerCase().includes(q) ||
        (lic.buyerName || '').toLowerCase().includes(q) ||
        (lic.buyerPhone || '').toLowerCase().includes(q) ||
        (lic.reservedEmail || '').toLowerCase().includes(q) ||
        (lic.assignedToEmail || '').toLowerCase().includes(q) ||
        (lic.notes || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, statusFilter, monthFilter, searchQuery]);

  const handleExportCsv = () => {
    const headers = [
      'Fecha',
      'Codigo',
      'Tipo',
      'Creditos',
      'Comprador',
      'Correo Exclusivo / Activo',
      'Telefono',
      'Valor COP',
      'Medio de Pago',
      'Estado Pago',
      'Estado Licencia',
      'Notas',
    ];
    const escape = (val: string | number) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredSales.map((lic) => {
      const pStatus: SalePaymentStatus =
        lic.paymentStatus || (lic.status === 'revoked' ? 'refunded' : 'paid');
      return [
        formatLicenseDate(lic),
        lic.code,
        lic.type === 'lifetime' ? 'Licencia Vitalicia' : 'Paquete Extra',
        lic.type === 'lifetime' ? `${lic.monthlyLimit}/mes` : `+${lic.bonusCredits}`,
        lic.buyerName || '',
        lic.assignedToEmail || lic.reservedEmail || '',
        lic.buyerPhone || '',
        lic.priceCop || 0,
        lic.paymentMethod || 'Nequi',
        pStatus === 'paid' ? 'Pagada' : pStatus === 'pending' ? 'Pendiente' : 'Reembolsada',
        lic.status === 'active' ? 'Activada' : lic.status === 'revoked' ? 'Revocada' : 'Disponible',
        lic.notes || '',
      ]
        .map(escape)
        .join(',');
    });
    const csv = '\uFEFF' + [headers.map(escape).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AULALISTA_IA_Ventas_${currentMonthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* OFFICIAL LINKS PANEL: 15-CREDIT TRIAL LINK & 500-CREDIT SALES LINK */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Link 1: Official Trial Link (15 credits) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0891B2]">
                <Sparkles className="w-4 h-4" />
                <span>Link Oficial 1 · Prueba Gratuita ({systemConfig.trialLimit} créditos)</span>
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  trialLinkEnabled
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}
              >
                {trialLinkEnabled ? 'Activo' : 'Pausado'}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Compártelo con docentes interesados para que prueben AULALISTA IA con{' '}
              <strong>{systemConfig.trialLimit} generaciones gratis</strong> (1 sola vez por cuenta). Al terminar los 15 créditos, la app les ofrece comprar tu licencia vitalicia.
            </p>

            <div className="p-3 rounded-xl bg-[#F7F9FC] border border-slate-200 font-mono text-xs text-[#0B1F3A] break-all">
              {officialTrialUrl}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText('trial-link', officialTrialUrl)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'trial-link' ? (
                  <Check className="w-3.5 h-3.5 text-[#06B6D4]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'trial-link' ? 'Link copiado' : 'Copiar link de prueba'}</span>
              </button>

              <a
                href={buildWhatsAppLink(
                  `¡Hola! Te comparto el enlace oficial de prueba gratuita de AULALISTA IA (${systemConfig.trialLimit} generaciones gratis para crear clases, talleres, evaluaciones, presentaciones y guías en cualquier materia). Ingresa con tu cuenta Google aquí: ${officialTrialUrl}`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0891B2] text-white text-xs font-semibold hover:bg-[#0E7490] whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Compartir WA</span>
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
              <button
                type="button"
                disabled={updatingLinkCfg}
                onClick={() => void handleToggleTrialLink()}
                className="font-semibold text-slate-600 hover:text-[#0B1F3A] disabled:opacity-50 cursor-pointer"
              >
                {trialLinkEnabled ? 'Pausar link de prueba' : 'Reactivar link de prueba'}
              </button>
              <button
                type="button"
                disabled={updatingLinkCfg}
                onClick={() => void handleRotateTrialLink()}
                className="inline-flex items-center gap-1 font-semibold text-[#1D63FF] hover:underline disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${updatingLinkCfg ? 'animate-spin' : ''}`} />
                <span>Cambiar código del link</span>
              </button>
            </div>
          </div>
        </div>

        {/* Link 2: Official Sales Link (500 credits/month · $90.000 COP lifetime) */}
        <div className="bg-[#0B1F3A] text-white border border-[#0B1F3A] rounded-2xl p-6 border-b-2 border-b-[#C89B3C] flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DFB75B]">
                <KeyRound className="w-4 h-4" />
                <span>
                  Link Oficial 2 · Venta Vitalicia ({systemConfig.lifetimeMonthlyLimit} créditos/mes)
                </span>
              </span>
              <span className="font-mono text-xs font-bold text-[#06B6D4]">
                {formatCop(systemConfig.lifetimePriceCop)}
              </span>
            </div>

            <p className="text-xs text-blue-100 leading-relaxed">
              Enlace comercial oficial de compra y activación. Quien abra este link verá el plan de{' '}
              <strong>
                pago único {formatCop(systemConfig.lifetimePriceCop)} COP ({systemConfig.lifetimeMonthlyLimit} generaciones/mes renovables)
              </strong>{' '}
              y deberá ingresar su código personal entregado por ti.
            </p>

            <div className="p-3 rounded-xl bg-white/10 border border-white/15 font-mono text-xs text-white break-all">
              {officialSalesUrl}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copyText('sales-link', officialSalesUrl)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'sales-link' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'sales-link' ? 'Link copiado' : 'Copiar link de venta'}</span>
            </button>

            <a
              href={buildWhatsAppLink(
                `¡Hola! Conoce AULALISTA IA — Tu aliado inteligente para enseñar mejor. Licencia Vitalicia Personal por un solo pago de ${formatCop(
                  systemConfig.lifetimePriceCop
                )} COP (incluye ${systemConfig.lifetimeMonthlyLimit} generaciones mensuales renovables gratis cada mes, exportación Word/PDF y Calificador QR). Ingresa aquí: ${officialSalesUrl}`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white/15 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#06B6D4]" />
              <span>Compartir WA</span>
            </a>
          </div>
        </div>
      </section>

      {/* FINANCIAL KPI STRIP */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Total recaudado (pagadas)</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-emerald-700 mt-1">
            {formatCop(financialStats.totalPaidCop)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Ventas este mes ({financialStats.monthSalesCount})</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#0B1F3A] mt-1">
            {formatCop(financialStats.monthPaidCop)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Licencias vendidas</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#1D63FF] mt-1">
            {financialStats.lifetimeSold}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">
              vital. · {financialStats.packsSold} paq.
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Pagos pendientes</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-amber-700 mt-1">
            {formatCop(financialStats.pendingCop)}
          </p>
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* QUICK SALE REGISTRATION + INSTANT PERSONAL LINK */}
      <form
        onSubmit={handleRegisterSale}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D63FF] mb-0.5">
              <TrendingUp className="w-4 h-4" />
              <span>Registro rápido de venta</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Registrar venta y generar código personal ({saleCredits}{' '}
              {saleType === 'lifetime' ? 'créditos/mes' : 'créditos'})
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
              Nombre del comprador *
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Ej: Prof. Carlos Pérez"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
              Correo Google exclusivo (bloquea a otros)
            </label>
            <input
              type="email"
              maxLength={200}
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              placeholder="carlos@gmail.com"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
              WhatsApp / Teléfono
            </label>
            <input
              type="tel"
              maxLength={40}
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="310 000 0000"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">Plan vendido</label>
            <select
              value={saleType}
              onChange={(e) => handleSaleTypeChange(e.target.value as LicenseType)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
            >
              <option value="lifetime">Licencia Vitalicia (Pago único)</option>
              <option value="pack">Paquete Adicional IA</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
              Valor cobrado (COP)
            </label>
            <input
              type="number"
              min={0}
              max={50000000}
              value={salePrice}
              onChange={(e) => setSalePrice(Number(e.target.value) || 0)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
              {saleType === 'lifetime' ? 'Créditos mensuales' : 'Créditos del paquete'}
            </label>
            <input
              type="number"
              min={5}
              max={10000}
              value={saleCredits}
              onChange={(e) => setSaleCredits(Number(e.target.value) || 0)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">Medio de pago</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">Estado del pago</label>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as SalePaymentStatus)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
            >
              <option value="paid">Pagada</option>
              <option value="pending">Pendiente</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <input
            type="text"
            maxLength={300}
            value={saleNotes}
            onChange={(e) => setSaleNotes(e.target.value)}
            placeholder="Nota opcional (ej: Referido por Diana, comprobante #1234)"
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs sm:text-sm"
          />
          <button
            type="submit"
            disabled={savingSale}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs sm:text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingSale ? 'Registrando...' : 'Registrar venta y generar link'}</span>
          </button>
        </div>

        {/* Instant Delivery Banner for Newly Registered Sale */}
        {lastCreatedSale && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-900">
                ¡Venta lista para entregar a {lastCreatedSale.buyerName || 'tu cliente'}! Código:{' '}
                <span className="font-mono">{lastCreatedSale.code}</span>
              </p>
              <span className="text-[11px] font-mono text-emerald-800">
                {formatCop(lastCreatedSale.priceCop)} · {lastCreatedSale.paymentMethod || 'Nequi'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText('last-link', buildOfficialSalesUrl(lastCreatedSale.code))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer"
              >
                {copiedKey === 'last-link' ? (
                  <Check className="w-3.5 h-3.5 text-[#06B6D4]" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedKey === 'last-link'
                    ? 'Link personal copiado'
                    : 'Copiar link personal de activación'}
                </span>
              </button>
              <a
                href={buildDirectPhoneWhatsApp(
                  lastCreatedSale.buyerPhone,
                  `¡Hola ${lastCreatedSale.buyerName || ''}! Gracias por adquirir tu Licencia Vitalicia Personal de AULALISTA IA (${formatCop(
                    lastCreatedSale.priceCop
                  )} COP pago único · ${
                    lastCreatedSale.type === 'lifetime'
                      ? `${lastCreatedSale.monthlyLimit} créditos mensuales renovables gratis cada mes`
                      : `+${lastCreatedSale.bonusCredits} créditos adicionales`
                  }).\n\nTu código personal e intransferible es: ${
                    lastCreatedSale.code
                  }${
                    lastCreatedSale.reservedEmail
                      ? `\n(Exclusivo para el correo: ${lastCreatedSale.reservedEmail})`
                      : ''
                  }\n\nActívalo directamente en este enlace oficial: ${buildOfficialSalesUrl(
                    lastCreatedSale.code
                  )}`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Enviar acceso por WhatsApp</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}
      </form>

      {/* SALES HISTORY TABLE */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">
              Historial de ventas ({filteredSales.length})
            </h3>
            <p className="text-xs text-slate-500">
              Todas las licencias y paquetes emitidos con seguimiento de pago y enlace personal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente, correo o código..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#F7F9FC] border border-slate-300 text-xs w-48 sm:w-56"
              />
            </div>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] border border-slate-300 text-xs"
            >
              <option value="all">Todos los meses</option>
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {mk}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | SalePaymentStatus)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] border border-slate-300 text-xs"
            >
              <option value="all">Todos los pagos</option>
              <option value="paid">Pagadas</option>
              <option value="pending">Pendientes</option>
              <option value="refunded">Reembolsadas</option>
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Excel (CSV)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#F7F9FC] border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Fecha / Código</th>
                <th className="px-4 py-3 font-semibold">Comprador</th>
                <th className="px-4 py-3 font-semibold">Plan / Valor</th>
                <th className="px-4 py-3 font-semibold">Pago</th>
                <th className="px-5 py-3 font-semibold text-right">Entrega</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    Aún no hay ventas registradas con estos filtros.
                  </td>
                </tr>
              ) : (
                filteredSales.map((lic) => {
                  const pStatus: SalePaymentStatus =
                    lic.paymentStatus || (lic.status === 'revoked' ? 'refunded' : 'paid');
                  const personalLink = buildOfficialSalesUrl(lic.code);
                  return (
                    <tr key={lic.code} className="hover:bg-[#F7F9FC]/60">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="font-mono font-semibold text-[#0B1F3A] text-xs">{lic.code}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{formatLicenseDate(lic)}</p>
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-semibold text-[#0B1F3A]">
                          {lic.buyerName || lic.notes || 'Cliente sin nombre'}
                        </p>
                        <p className="text-slate-500 truncate max-w-[200px]">
                          {lic.assignedToEmail || lic.reservedEmail || 'Sin correo vinculado aún'}
                        </p>
                        {lic.buyerPhone && (
                          <p className="text-[11px] text-slate-400 font-mono">{lic.buyerPhone}</p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                        <p className="font-mono font-bold text-[#0B1F3A]">
                          {formatCop(lic.priceCop)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {lic.type === 'lifetime'
                            ? `Vitalicia · ${lic.monthlyLimit}/mes`
                            : `Paquete · +${lic.bonusCredits}`}
                          {' · '}
                          {lic.paymentMethod || 'Nequi'}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                        <select
                          value={pStatus}
                          disabled={updatingCode === lic.code}
                          onChange={(e) =>
                            void handleQuickPaymentStatus(lic, e.target.value as SalePaymentStatus)
                          }
                          className={`px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                            pStatus === 'paid'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : pStatus === 'pending'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          <option value="paid">Pagada</option>
                          <option value="pending">Pendiente</option>
                          <option value="refunded">Reembolsada</option>
                        </select>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Licencia:{' '}
                          <strong
                            className={
                              lic.status === 'active'
                                ? 'text-emerald-700'
                                : lic.status === 'revoked'
                                ? 'text-red-700'
                                : 'text-[#1D63FF]'
                            }
                          >
                            {lic.status === 'active'
                              ? 'Activada'
                              : lic.status === 'revoked'
                              ? 'Revocada'
                              : 'Sin activar'}
                          </strong>
                        </p>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => void copyText(`sale-link-${lic.code}`, personalLink)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {copiedKey === `sale-link-${lic.code}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedKey === `sale-link-${lic.code}` ? 'Copiado' : 'Link personal'}
                          </span>
                        </button>

                        <a
                          href={buildDirectPhoneWhatsApp(
                            lic.buyerPhone,
                            `¡Hola ${lic.buyerName || ''}! Aquí tienes tu acceso personal de AULALISTA IA.\nCódigo: ${
                              lic.code
                            }\nEnlace directo de activación: ${personalLink}`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-medium hover:bg-[#112C52]"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#06B6D4]" />
                          <span>WA</span>
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
