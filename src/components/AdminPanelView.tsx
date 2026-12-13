import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  buildWhatsAppLink,
  DEFAULT_TRIAL_LINK_TOKEN,
  formatCop,
  getNextRenewalDateLabel,
  MODULE_METADATA,
} from '../constants/education';
import {
  apiChangeAdminPasscode,
  updateAdminSecuritySecret,
  type AdminSessionState,
} from '../services/adminSecurityService';
import {
  adminCreateLicense,
  adminDeleteAvailableLicense,
  adminListClients,
  adminListLicenses,
  adminListUsageLogs,
  adminListUsers,
  adminSyncAllLifetimeRenewals,
  adminUpdateLicenseStatus,
  adminUpdateUserAccount,
  fetchAuthoritativeServerTime,
  saveSystemConfig,
} from '../services/firestoreService';
import type {
  AdminClientRecord,
  AdminSecurityConfig,
  CommercialLicense,
  LicenseType,
  ServerTimeInfo,
  SystemConfig,
  UsageLog,
  UserProfile,
} from '../types';
import { AdminClientsView } from './AdminClientsView';
import { AdminPasskeyGate } from './AdminPasskeyGate';
import { AdminSalesControl } from './AdminSalesControl';

interface AdminPanelViewProps {
  currentAdmin: UserProfile;
  systemConfig: SystemConfig;
  serverTime?: ServerTimeInfo | null;
  adminSession: AdminSessionState | null;
  onAdminSessionChange: (session: AdminSessionState | null) => void;
  onConfigUpdated: () => Promise<void>;
}

type AdminTab = 'clientes' | 'ventas' | 'licencias' | 'usuarios' | 'estadisticas' | 'limites' | 'seguridad';

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentAdmin,
  systemConfig,
  serverTime,
  adminSession,
  onAdminSessionChange,
  onConfigUpdated,
}) => {
  const [adminSecConfig, setAdminSecConfig] = useState<AdminSecurityConfig | null>(null);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);

  const isSessionActive = Boolean(adminSession && adminSession.expiresAtMs > Date.now());
  const [tab, setTab] = useState<AdminTab>('clientes');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [clients, setClients] = useState<AdminClientRecord[]>([]);
  const [licenses, setLicenses] = useState<CommercialLicense[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLog[]>([]);

  // New License form state
  const [licType, setLicType] = useState<LicenseType>('lifetime');
  const [licMonthlyLimit, setLicMonthlyLimit] = useState(systemConfig.lifetimeMonthlyLimit);
  const [licBonusCredits, setLicBonusCredits] = useState(0);
  const [licPriceCop, setLicPriceCop] = useState(systemConfig.lifetimePriceCop);
  const [licReservedEmail, setLicReservedEmail] = useState('');
  const [licNotes, setLicNotes] = useState('');
  const [creatingLicense, setCreatingLicense] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [licenseStatusFilter, setLicenseStatusFilter] = useState<'all' | 'available' | 'active' | 'revoked'>('all');

  // Change admin passcode form state
  const [currentAdminPass, setCurrentAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmNewAdminPass, setConfirmNewAdminPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  // User edit inline state
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editUserForm, setEditUserForm] = useState<{
    role: 'teacher' | 'admin';
    licenseStatus: 'trial' | 'lifetime' | 'revoked';
    aiMonthlyLimit: number;
    aiBonusCredits: number;
    aiUsedCount: number;
  } | null>(null);

  // Global limits form state
  const [cfgForm, setCfgForm] = useState({
    trialLimit: systemConfig.trialLimit,
    lifetimeMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
    defaultPackCredits: systemConfig.defaultPackCredits,
    lifetimePriceCop: systemConfig.lifetimePriceCop,
    packPriceCop: systemConfig.packPriceCop,
    requireLicenseToUse: systemConfig.requireLicenseToUse ?? true,
    trialLinkEnabled: systemConfig.trialLinkEnabled !== false,
    trialLinkToken: systemConfig.trialLinkToken || DEFAULT_TRIAL_LINK_TOKEN,
  });
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setCfgForm({
      trialLimit: systemConfig.trialLimit,
      lifetimeMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
      defaultPackCredits: systemConfig.defaultPackCredits,
      lifetimePriceCop: systemConfig.lifetimePriceCop,
      packPriceCop: systemConfig.packPriceCop,
      requireLicenseToUse: systemConfig.requireLicenseToUse ?? true,
      trialLinkEnabled: systemConfig.trialLinkEnabled !== false,
      trialLinkToken: systemConfig.trialLinkToken || DEFAULT_TRIAL_LINK_TOKEN,
    });
  }, [systemConfig]);

  const [activeServerTime, setActiveServerTime] = useState<ServerTimeInfo | null>(serverTime || null);
  const [syncingCycles, setSyncingCycles] = useState(false);

  useEffect(() => {
    if (serverTime) setActiveServerTime(serverTime);
  }, [serverTime]);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [freshServerTime, uList, cList, lList, logList] = await Promise.all([
        fetchAuthoritativeServerTime(true),
        adminListUsers(),
        adminListClients().catch(() => [] as AdminClientRecord[]),
        adminListLicenses(),
        adminListUsageLogs(),
      ]);
      setActiveServerTime(freshServerTime);
      setClients(cList);

      // Automatically renew any active lifetime accounts that haven't opened the app yet in the new month
      const pendingRenewals = uList.filter(
        (u) => u.licenseStatus === 'lifetime' && u.usageCycleKey !== freshServerTime.currentCycleKey
      );
      if (pendingRenewals.length > 0) {
        const syncRes = await adminSyncAllLifetimeRenewals(uList, freshServerTime.currentCycleKey);
        if (syncRes.syncedCount > 0) {
          const refreshedUsers = await adminListUsers();
          setUsers(refreshedUsers);
          setNotice(
            `Renovación automática sincronizada: ${syncRes.syncedCount} suscripción(es) mensual(es) restablecida(s) para el ciclo ${syncRes.currentCycleKey}.`
          );
        } else {
          setUsers(uList);
        }
      } else {
        setUsers(uList);
      }

      setLicenses(lList);
      setUsageLogs(logList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los datos administrativos.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleManualSyncCycles = async () => {
    setSyncingCycles(true);
    setError(null);
    setNotice(null);
    try {
      const freshTime = await fetchAuthoritativeServerTime(true);
      setActiveServerTime(freshTime);
      const res = await adminSyncAllLifetimeRenewals(users, freshTime.currentCycleKey);
      if (res.syncedCount > 0) {
        setNotice(
          `Se renovaron ${res.syncedCount} suscripciones mensuales pendientes para el ciclo ${res.currentCycleKey}.`
        );
        await loadAll();
      } else {
        setNotice(
          `Todas las suscripciones mensuales ya están al día en el ciclo ${res.currentCycleKey}. Próxima renovación automática: ${freshTime.nextRenewalLabel}.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo sincronizar el ciclo mensual.');
    } finally {
      setSyncingCycles(false);
    }
  };

  useEffect(() => {
    if (isSessionActive) {
      void loadAll();
    }
  }, [isSessionActive]);

  const handleLicTypeChange = (next: LicenseType) => {
    setLicType(next);
    if (next === 'lifetime') {
      setLicMonthlyLimit(systemConfig.lifetimeMonthlyLimit);
      setLicBonusCredits(0);
      setLicPriceCop(systemConfig.lifetimePriceCop);
    } else {
      setLicMonthlyLimit(0);
      setLicBonusCredits(systemConfig.defaultPackCredits);
      setLicPriceCop(systemConfig.packPriceCop);
    }
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingLicense(true);
    setError(null);
    setNotice(null);
    try {
      const created = await adminCreateLicense(currentAdmin.uid, {
        type: licType,
        monthlyLimit: licType === 'lifetime' ? licMonthlyLimit : 0,
        bonusCredits: licBonusCredits,
        priceCop: licPriceCop,
        reservedEmail: licReservedEmail,
        notes: licNotes,
      });
      setLicenses((prev) => [created, ...prev]);
      setLicReservedEmail('');
      setLicNotes('');
      setNotice(
        created.reservedEmail
          ? `Código exclusivo generado: ${created.code} (reservado solo para ${created.reservedEmail})`
          : `Código único generado: ${created.code}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible generar la licencia.');
    } finally {
      setCreatingLicense(false);
    }
  };

  const handleChangeAdminPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!adminSecConfig) {
      setError('No hay una clave local editable en este momento.');
      return;
    }
    if (newAdminPass.trim().length < 6 || newAdminPass.trim().length > 40) {
      setError('La nueva clave debe tener entre 6 y 40 caracteres.');
      return;
    }
    if (newAdminPass.trim() !== confirmNewAdminPass.trim()) {
      setError('La confirmación de la nueva clave no coincide.');
      return;
    }
    setChangingPass(true);
    try {
      const res = await apiChangeAdminPasscode(
        currentAdminPass,
        newAdminPass.trim(),
        adminSecConfig
      );
      const updated = await updateAdminSecuritySecret(currentAdmin.uid, {
        passHash: res.passHash,
        passSalt: res.passSalt,
        passVersion: res.passVersion,
      });
      setAdminSecConfig(updated);
      onAdminSessionChange({
        token: res.adminSessionToken,
        expiresAtMs: res.expiresAtMs,
      });
      setCurrentAdminPass('');
      setNewAdminPass('');
      setConfirmNewAdminPass('');
      setNotice('Clave de administración actualizada correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la clave de administración.');
    } finally {
      setChangingPass(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleLicenseStatus = async (
    lic: CommercialLicense,
    status: 'available' | 'active' | 'revoked'
  ) => {
    setError(null);
    setNotice(null);
    try {
      await adminUpdateLicenseStatus(lic, status);
      await loadAll();
      setNotice(`Estado del código ${lic.code} actualizado a ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la licencia.');
    }
  };

  const handleDeleteLicense = async (code: string) => {
    setError(null);
    try {
      await adminDeleteAvailableLicense(code);
      setLicenses((prev) => prev.filter((l) => l.code !== code));
      setNotice(`Código no utilizado ${code} eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el código.');
    }
  };

  const startEditUser = (u: UserProfile) => {
    setEditingUid(u.uid);
    setEditUserForm({
      role: u.role,
      licenseStatus: u.licenseStatus,
      aiMonthlyLimit: u.aiMonthlyLimit,
      aiBonusCredits: u.aiBonusCredits,
      aiUsedCount: u.aiUsedCount,
    });
  };

  const handleSaveUser = async (target: UserProfile) => {
    if (!editUserForm) return;
    setError(null);
    setNotice(null);
    try {
      await adminUpdateUserAccount(target, currentAdmin.uid, editUserForm);
      setEditingUid(null);
      setEditUserForm(null);
      await loadAll();
      setNotice(`Cuenta de ${target.email} actualizada correctamente.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cuenta.');
    }
  };

  const handleSaveGlobalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      await saveSystemConfig(cfgForm);
      await onConfigUpdated();
      setNotice('Límites globales y precios de referencia guardados.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar configuración global.');
    } finally {
      setSavingConfig(false);
    }
  };

  const filteredLicenses = useMemo(() => {
    if (licenseStatusFilter === 'all') return licenses;
    return licenses.filter((l) => l.status === licenseStatusFilter);
  }, [licenses, licenseStatusFilter]);

  // Usage Analytics Breakdown
  const stats = useMemo(() => {
    const lifetimeUsers = users.filter((u) => u.licenseStatus === 'lifetime').length;
    const totalGenerations = users.reduce((acc, u) => acc + (u.aiUsedCount || 0), 0);
    const activeLicenses = licenses.filter((l) => l.status === 'active').length;
    const availableLicenses = licenses.filter((l) => l.status === 'available').length;

    const byModule: Record<string, number> = {};
    const bySubject: Record<string, number> = {};
    usageLogs.forEach((log) => {
      byModule[log.moduleType] = (byModule[log.moduleType] || 0) + 1;
      bySubject[log.subject] = (bySubject[log.subject] || 0) + 1;
    });

    const topSubjects = Object.entries(bySubject)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const moduleBreakdown = Object.entries(byModule).sort((a, b) => b[1] - a[1]);

    return {
      lifetimeUsers,
      totalGenerations,
      activeLicenses,
      availableLicenses,
      topSubjects,
      moduleBreakdown,
    };
  }, [users, licenses, usageLogs]);

  if (!isSessionActive) {
    return (
      <AdminPasskeyGate
        adminUid={currentAdmin.uid}
        adminEmail={currentAdmin.email}
        onUnlocked={(session, secCfg, envFlag) => {
          setAdminSecConfig(secCfg);
          setEnvPasscodeConfigured(envFlag);
          onAdminSessionChange(session);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-[#C89B3C] mb-1">
            Acceso restringido · Administración AULALISTA
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
            Panel Administrativo
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Genera y revoca licencias personales, monitorea dispositivos activos, revisa consumo de IA y ajusta cuotas.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => onAdminSessionChange(null)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Bloquear panel</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Usuarios registrados', value: users.length },
          { label: 'Suscripciones mensuales activas', value: stats.lifetimeUsers },
          { label: 'Códigos disponibles', value: stats.availableLicenses },
          { label: 'Generaciones IA totales', value: stats.totalGenerations },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A] mt-1">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'clientes', label: 'Clientes y Pagos (Activar/Desactivar)', icon: UserCheck },
            { id: 'ventas', label: 'Control de Ventas y Links', icon: DollarSign },
            { id: 'licencias', label: 'Licencias y Códigos', icon: KeyRound },
            { id: 'usuarios', label: 'Usuarios y Dispositivos', icon: Users },
            { id: 'estadisticas', label: 'Estadísticas de Uso', icon: BarChart3 },
            { id: 'limites', label: 'Límites y Precios', icon: Settings },
            { id: 'seguridad', label: 'Clave Admin', icon: Lock },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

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

      {/* TAB 0: BASE DE DATOS DE CLIENTES (ACTIVAR / DESACTIVAR + PAGOS MENSUALES) */}
      {tab === 'clientes' && (
        <AdminClientsView
          adminUid={currentAdmin.uid}
          users={users}
          clients={clients}
          systemConfig={systemConfig}
          serverTime={activeServerTime}
          onRefreshData={loadAll}
        />
      )}

      {/* TAB 1: CONTROL DE VENTAS Y LINKS OFICIALES */}
      {tab === 'ventas' && (
        <AdminSalesControl
          adminUid={currentAdmin.uid}
          licenses={licenses}
          systemConfig={systemConfig}
          onRefreshData={loadAll}
          onConfigUpdated={onConfigUpdated}
        />
      )}

      {/* TAB 1: LICENSES */}
      {tab === 'licencias' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateLicense}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                Generar nuevo código único de activación
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cada código se vincula a una sola cuenta al ser activado por el comprador.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">Tipo</label>
                <select
                  value={licType}
                  onChange={(e) => handleLicTypeChange(e.target.value as LicenseType)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                >
                  <option value="lifetime">Plan Mensual Docente (Suscripción mensual)</option>
                  <option value="pack">Paquete Adicional IA</option>
                </select>
              </div>

              {licType === 'lifetime' && (
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Cuota mensual renovable
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    value={licMonthlyLimit}
                    onChange={(e) => setLicMonthlyLimit(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Créditos extra
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={licBonusCredits}
                  onChange={(e) => setLicBonusCredits(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Valor COP (registro)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000000}
                  value={licPriceCop}
                  onChange={(e) => setLicPriceCop(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Correo exclusivo del comprador (recomendado)
                </label>
                <input
                  type="email"
                  maxLength={200}
                  value={licReservedEmail}
                  onChange={(e) => setLicReservedEmail(e.target.value)}
                  placeholder="Ej: carlos@gmail.com (bloquea a otros)"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Nota / Nombre del comprador
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={licNotes}
                  onChange={(e) => setLicNotes(e.target.value)}
                  placeholder="Ej: Prof. Carlos · Pago Nequi"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingLicense}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{creatingLicense ? 'Generando...' : 'Generar código único'}</span>
              </button>
            </div>
          </form>

          {/* License Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                Códigos emitidos ({filteredLicenses.length})
              </h3>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { k: 'all', l: 'Todos' },
                    { k: 'available', l: 'Disponibles' },
                    { k: 'active', l: 'Activos' },
                    { k: 'revoked', l: 'Revocados' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setLicenseStatusFilter(f.k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      licenseStatusFilter === f.k
                        ? 'bg-[#0B1F3A] text-white'
                        : 'bg-[#F7F9FC] text-slate-600'
                    }`}
                  >
                    {f.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F7F9FC] border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Código</th>
                    <th className="px-4 py-3 font-semibold">Tipo / Cuota</th>
                    <th className="px-4 py-3 font-semibold">Estado</th>
                    <th className="px-4 py-3 font-semibold">Cuenta vinculada / Nota</th>
                    <th className="px-5 py-3 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLicenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                        No hay códigos en esta categoría. Genera el primero arriba.
                      </td>
                    </tr>
                  ) : (
                    filteredLicenses.map((lic) => (
                      <tr key={lic.code} className="hover:bg-[#F7F9FC]/60">
                        <td className="px-5 py-3.5 font-mono font-semibold text-[#0B1F3A] whitespace-nowrap">
                          {lic.code}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          <span className="font-semibold text-[#0B1F3A]">
                            {lic.type === 'lifetime' ? 'Plan Mensual' : 'Paquete IA'}
                          </span>
                          {' · '}
                          <span className="font-mono tabular-nums">
                            {lic.type === 'lifetime'
                              ? `${lic.monthlyLimit}/mes renovable`
                              : `+${lic.bonusCredits} créditos`}
                          </span>
                          {' · '}
                          <span className="font-mono tabular-nums">{formatCop(lic.priceCop)}</span>
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold">
                          <span
                            className={
                              lic.status === 'active'
                                ? 'text-emerald-700'
                                : lic.status === 'revoked'
                                ? 'text-red-700'
                                : 'text-[#1D63FF]'
                            }
                          >
                            {lic.status === 'active'
                              ? 'Activa'
                              : lic.status === 'revoked'
                              ? 'Revocada'
                              : 'Disponible'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 max-w-xs">
                          <p className="truncate font-medium text-[#0B1F3A]">
                            {lic.assignedToEmail || lic.notes || 'Sin asignar'}
                          </p>
                          {lic.reservedEmail && (
                            <p className="inline-flex items-center gap-1 text-[11px] text-[#0891B2] mt-0.5">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span className="truncate">Exclusivo: {lic.reservedEmail}</span>
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(lic.code)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            {copiedCode === lic.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedCode === lic.code ? 'Copiado' : 'Copiar'}</span>
                          </button>

                          {lic.status === 'available' && (
                            <a
                              href={buildWhatsAppLink(
                                `Hola, aquí tienes tu código personal e intransferible de AULALISTA: ${lic.code}${
                                  lic.reservedEmail ? ` (vinculado exclusivamente a ${lic.reservedEmail})` : ''
                                }. Inicia sesión con tu cuenta Google y actívalo para disfrutar ${
                                  lic.type === 'lifetime'
                                    ? `${lic.monthlyLimit} generaciones mensuales renovables automáticamente`
                                    : `+${lic.bonusCredits} generaciones adicionales`
                                }.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-medium hover:bg-[#112C52]"
                            >
                              Enviar WA
                            </a>
                          )}

                          {lic.status !== 'revoked' ? (
                            <button
                              type="button"
                              onClick={() => void handleLicenseStatus(lic, 'revoked')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Revocar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void handleLicenseStatus(
                                  lic,
                                  lic.assignedToUid ? 'active' : 'available'
                                )
                              }
                              className="inline-flex items-center px-2.5 py-1.5 rounded-lg border border-emerald-200 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            >
                              Reactivar
                            </button>
                          )}

                          {lic.status === 'available' && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteLicense(lic.code)}
                              className="inline-flex items-center p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Eliminar código"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS */}
      {tab === 'usuarios' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                Docentes y administradores ({users.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ciclo oficial del servidor:{' '}
                <strong className="font-mono text-[#0B1F3A]">
                  {activeServerTime?.currentCycleKey || '—'}
                </strong>{' '}
                · Próxima renovación automática (plan mensual):{' '}
                <strong className="text-[#0B1F3A]">
                  {activeServerTime?.nextRenewalLabel || getNextRenewalDateLabel()}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleManualSyncCycles()}
              disabled={syncingCycles}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-100 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCycles ? 'animate-spin' : ''}`} />
              <span>{syncingCycles ? 'Sincronizando...' : 'Sincronizar renovaciones del mes'}</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#F7F9FC] border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Docente</th>
                  <th className="px-4 py-3 font-semibold">Rol / Licencia</th>
                  <th className="px-4 py-3 font-semibold">Consumo Mes</th>
                  <th className="px-4 py-3 font-semibold">Dispositivo Activo</th>
                  <th className="px-5 py-3 font-semibold text-right">Gestión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => {
                  const isEditing = editingUid === u.uid && editUserForm !== null;
                  const switches = u.deviceSwitchCount || 0;
                  return (
                    <tr key={u.uid} className="hover:bg-[#F7F9FC]/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-[#0B1F3A]">{u.displayName}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                        {u.institution && <p className="text-[11px] text-slate-400">{u.institution}</p>}
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        {isEditing ? (
                          <div className="flex flex-col gap-2 max-w-[180px]">
                            <select
                              value={editUserForm.role}
                              onChange={(e) =>
                                setEditUserForm({
                                  ...editUserForm,
                                  role: e.target.value as 'teacher' | 'admin',
                                })
                              }
                              className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                            >
                              <option value="teacher">Docente</option>
                              <option value="admin">Administrador</option>
                            </select>
                            <select
                              value={editUserForm.licenseStatus}
                              onChange={(e) =>
                                setEditUserForm({
                                  ...editUserForm,
                                  licenseStatus: e.target.value as 'trial' | 'lifetime' | 'revoked',
                                })
                              }
                              className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                            >
                              <option value="trial">Prueba</option>
                              <option value="lifetime">Plan Mensual</option>
                              <option value="revoked">Revocada</option>
                            </select>
                          </div>
                        ) : (
                          <div>
                            <p className="font-semibold text-[#0B1F3A]">
                              {u.role === 'admin' ? 'Administrador' : 'Docente'}
                            </p>
                            <p className="text-slate-500">
                              {u.licenseStatus === 'lifetime'
                                ? `Plan Mensual ${u.licenseCode ? `(${u.licenseCode})` : ''}`
                                : u.licenseStatus === 'revoked'
                                ? 'Revocada'
                                : 'Prueba gratuita'}
                            </p>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs font-mono tabular-nums">
                        {isEditing ? (
                          <div className="grid grid-cols-3 gap-1.5 max-w-[230px]">
                            <label className="text-[10px] text-slate-500">
                              Base
                              <input
                                type="number"
                                value={editUserForm.aiMonthlyLimit}
                                onChange={(e) =>
                                  setEditUserForm({
                                    ...editUserForm,
                                    aiMonthlyLimit: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 text-xs"
                              />
                            </label>
                            <label className="text-[10px] text-slate-500">
                              Extra
                              <input
                                type="number"
                                value={editUserForm.aiBonusCredits}
                                onChange={(e) =>
                                  setEditUserForm({
                                    ...editUserForm,
                                    aiBonusCredits: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 text-xs"
                              />
                            </label>
                            <label className="text-[10px] text-slate-500">
                              Usadas
                              <input
                                type="number"
                                value={editUserForm.aiUsedCount}
                                onChange={(e) =>
                                  setEditUserForm({
                                    ...editUserForm,
                                    aiUsedCount: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 text-xs"
                              />
                            </label>
                          </div>
                        ) : (
                          <div>
                            <span>
                              {u.aiUsedCount} / {u.aiMonthlyLimit + u.aiBonusCredits}
                            </span>
                            {u.licenseStatus === 'lifetime' && (
                              <p className="text-[10px] text-emerald-700 font-sans mt-0.5">
                                Ciclo: {u.usageCycleKey || 'Pendiente'}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <p className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                          <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{u.activeDeviceLabel || 'Sin registro aún'}</span>
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 font-mono tabular-nums ${
                            switches >= 4 ? 'text-red-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          Cambios este mes: {switches}
                          {switches >= 4 ? ' · Posible uso compartido' : ''}
                        </p>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveUser(u)}
                              className="px-3 py-1.5 rounded-lg bg-[#1D63FF] text-white text-xs font-semibold cursor-pointer"
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUid(null);
                                setEditUserForm(null);
                              }}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditUser(u)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
                          >
                            Ajustar límites / rol
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: USAGE ANALYTICS */}
      {tab === 'estadisticas' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Generaciones por módulo ({usageLogs.length} registradas)
            </h2>
            {stats.moduleBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500">
                Aún no hay registros de generación en la plataforma.
              </p>
            ) : (
              <div className="space-y-3">
                {stats.moduleBreakdown.map(([mod, count]) => {
                  const pct = Math.max(6, Math.round((count / Math.max(1, usageLogs.length)) * 100));
                  const label =
                    mod === 'asistente'
                      ? 'Asistente Educativo IA'
                      : MODULE_METADATA[mod as keyof typeof MODULE_METADATA]?.label || mod;
                  return (
                    <div key={mod}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-[#0B1F3A]">{label}</span>
                        <span className="font-mono tabular-nums text-slate-600">{count}</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-[#1D63FF] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Asignaturas más activas
            </h2>
            {stats.topSubjects.length === 0 ? (
              <p className="text-sm text-slate-500">
                Los datos aparecerán conforme los docentes generen materiales.
              </p>
            ) : (
              <div className="space-y-3">
                {stats.topSubjects.map(([subject, count]) => {
                  const maxCount = stats.topSubjects[0]?.[1] || 1;
                  const pct = Math.max(8, Math.round((count / maxCount) * 100));
                  return (
                    <div key={subject}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-[#0B1F3A]">{subject}</span>
                        <span className="font-mono tabular-nums text-slate-600">{count}</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-[#0891B2] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: GLOBAL LIMITS & PRICING */}
      {tab === 'limites' && (
        <form
          onSubmit={handleSaveGlobalConfig}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 max-w-2xl"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Límites sostenibles de IA y tarifas de referencia
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Ajusta las cuotas predeterminadas para nuevos usuarios, suscripciones mensuales y paquetes adicionales.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                Límite prueba gratuita (si el acceso libre está habilitado)
              </label>
              <input
                type="number"
                min={1}
                max={1000}
                value={cfgForm.trialLimit}
                onChange={(e) => setCfgForm({ ...cfgForm, trialLimit: Number(e.target.value) || 1 })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                Cuota mensual Plan Docente (renovable el día 1)
              </label>
              <input
                type="number"
                min={10}
                max={10000}
                value={cfgForm.lifetimeMonthlyLimit}
                onChange={(e) =>
                  setCfgForm({ ...cfgForm, lifetimeMonthlyLimit: Number(e.target.value) || 10 })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                Créditos por paquete adicional
              </label>
              <input
                type="number"
                min={5}
                max={5000}
                value={cfgForm.defaultPackCredits}
                onChange={(e) =>
                  setCfgForm({ ...cfgForm, defaultPackCredits: Number(e.target.value) || 5 })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                Precio Plan Mensual Docente (COP / mes)
              </label>
              <input
                type="number"
                min={0}
                max={50000000}
                value={cfgForm.lifetimePriceCop}
                onChange={(e) =>
                  setCfgForm({ ...cfgForm, lifetimePriceCop: Number(e.target.value) || 0 })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                Precio Paquete Adicional (COP)
              </label>
              <input
                type="number"
                min={0}
                max={50000000}
                value={cfgForm.packPriceCop}
                onChange={(e) =>
                  setCfgForm({ ...cfgForm, packPriceCop: Number(e.target.value) || 0 })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm"
              />
            </div>
          </div>

          {/* Exclusive License Access Toggle */}
          <div className="p-4 rounded-xl bg-[#F7F9FC] border border-slate-200 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#0B1F3A]">
                Acceso exclusivo solo con código de licencia (Anti-enlaces compartidos)
              </p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Cuando está activo, ninguna persona que reciba el enlace de la app podrá usar los generadores IA, Calificador ni Asistente hasta activar un código único personal entregado por ti.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={cfgForm.requireLicenseToUse}
                onChange={(e) =>
                  setCfgForm({ ...cfgForm, requireLicenseToUse: e.target.checked })
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#1D63FF] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1D63FF]" />
            </label>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#112C52] disabled:opacity-50 cursor-pointer"
          >
            {savingConfig ? 'Guardando...' : 'Guardar configuración global'}
          </button>
        </form>
      )}

      {/* TAB 5: ADMIN PASSKEY SECURITY */}
      {tab === 'seguridad' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 max-w-xl">
          <div>
            <div className="flex items-center gap-2 text-[#0891B2] text-xs font-semibold mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>Protección exclusiva del administrador</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Clave de Administración
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Tu Panel Administrativo requiere esta clave privada en cada sesión, además de tu cuenta Google verificada.
            </p>
          </div>

          {envPasscodeConfigured ? (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed">
              Actualmente estás usando la variable de servidor <span className="font-mono font-semibold">ADMIN_PANEL_PASSCODE</span>. Para cambiarla, actualízala desde <strong>Settings &gt; Secrets</strong>.
            </div>
          ) : (
            <form onSubmit={handleChangeAdminPasscode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Clave de administración actual
                </label>
                <input
                  type="password"
                  required
                  value={currentAdminPass}
                  onChange={(e) => setCurrentAdminPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Nueva clave (6 a 40 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={40}
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Confirmar nueva clave
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={40}
                  value={confirmNewAdminPass}
                  onChange={(e) => setConfirmNewAdminPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={changingPass}
                className="px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
              >
                {changingPass ? 'Actualizando clave...' : 'Actualizar clave de administración'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
