import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  KeyRound,
  LogOut,
  Palette,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppLink,
  EDUCATION_LEVELS,
  formatCop,
  getNextRenewalDateLabel,
} from '../constants/education';
import { COLOR_SHOWCASE_THEMES, type AppThemeId } from '../constants/themes';
import { redeemLicenseCode, updateUserPreferences } from '../services/firestoreService';
import type { ServerTimeInfo, SystemConfig, UserProfile } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { QrSecuritySettingsCard } from './QrSecuritySettingsCard';
import { ThemeGalleryGrid } from './ThemeBackdropPicker';

interface ProfileViewProps {
  profile: UserProfile;
  systemConfig: SystemConfig;
  serverTime?: ServerTimeInfo | null;
  materialsCount: number;
  selectedThemeId: AppThemeId;
  onSelectTheme: (id: AppThemeId) => Promise<void> | void;
  onOpenThemePicker?: () => void;
  onProfileRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  systemConfig,
  serverTime,
  materialsCount,
  selectedThemeId,
  onSelectTheme,
  onOpenThemePicker,
  onProfileRefresh,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [institution, setInstitution] = useState(profile.institution);
  const [defaultLevel, setDefaultLevel] = useState(profile.defaultLevel);
  const [phone, setPhone] = useState(profile.phone || '');
  const [customSubjects, setCustomSubjects] = useState<string[]>(profile.customSubjects || []);
  const [newSubject, setNewSubject] = useState('');
  const [editingSubjectIndex, setEditingSubjectIndex] = useState<number | null>(null);
  const [editingSubjectValue, setEditingSubjectValue] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [codeInput, setCodeInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [licenseNotice, setLicenseNotice] = useState<string | null>(null);
  const [licenseError, setLicenseError] = useState<string | null>(null);

  const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - profile.aiUsedCount);

  const handleAddSubject = () => {
    const clean = newSubject.trim().slice(0, 60);
    if (!clean || customSubjects.includes(clean) || customSubjects.length >= 30) return;
    setCustomSubjects((prev) => [...prev, clean]);
    setNewSubject('');
  };

  const handleSaveEditedSubject = (idx: number) => {
    const clean = editingSubjectValue.trim().slice(0, 60);
    if (!clean) return;
    setCustomSubjects((prev) => {
      const next = [...prev];
      next[idx] = clean;
      return Array.from(new Set(next));
    });
    setEditingSubjectIndex(null);
    setEditingSubjectValue('');
  };

  const handleRemoveSubject = (subject: string) => {
    setCustomSubjects((prev) => prev.filter((s) => s !== subject));
    setEditingSubjectIndex(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    setProfileError(null);
    try {
      await updateUserPreferences(profile.uid, {
        displayName,
        institution,
        defaultLevel,
        phone,
        customSubjects,
      });
      await onProfileRefresh();
      setProfileNotice('Perfil, celular/WhatsApp y asignaturas personalizadas guardados correctamente.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'No fue posible actualizar tu perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleActivateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setActivating(true);
    setLicenseNotice(null);
    setLicenseError(null);
    try {
      const result = await redeemLicenseCode(profile, codeInput);
      await onProfileRefresh();
      setLicenseNotice(result.message);
      setCodeInput('');
    } catch (err) {
      setLicenseError(
        err instanceof Error ? err.message : 'No fue posible activar el código ingresado.'
      );
    } finally {
      setActivating(false);
    }
  };

  const statusText =
    profile.licenseStatus === 'lifetime'
      ? 'Suscripción Mensual Activa'
      : profile.licenseStatus === 'revoked'
      ? 'Suscripción Suspendida'
      : 'Prueba Gratuita Inicial';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-[#0891B2] mb-1">Cuenta docente, estilo visual y plan mensual</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">Mi Perfil</h1>
          <p className="text-sm text-slate-600 mt-1">
            Administra tus datos institucionales, fondo visual, asignaturas propias y suscripción mensual.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <PWAInstallButton variant="outline" />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* License & AI Capacity Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#0B1F3A] text-white rounded-2xl p-6 sm:p-7 border-b-2 border-[#C89B3C] flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-[#DFB75B] text-xs font-semibold mb-2">
              <ShieldCheck className="w-4 h-4" />
              <span>{statusText}</span>
            </div>
            <h2 className="font-display text-xl font-bold">{profile.displayName}</h2>
            <p className="text-xs text-blue-200 mt-0.5">{profile.email}</p>

            <div className="mt-6 grid grid-cols-3 gap-4 pt-5 border-t border-white/15">
              <div>
                <p className="text-[11px] text-blue-200">Disponibles</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#06B6D4] mt-0.5">
                  {remainingQuota}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-blue-200">Usadas</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-white mt-0.5">
                  {profile.aiUsedCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-blue-200">Materiales</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-white mt-0.5">
                  {materialsCount}
                </p>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/15 text-xs text-blue-200 space-y-1.5">
              <p>
                Cuota mensual:{' '}
                <strong className="font-mono text-white">{profile.aiMonthlyLimit}</strong> · Créditos extra:{' '}
                <strong className="font-mono text-white">{profile.aiBonusCredits}</strong>
              </p>
              {profile.licenseStatus === 'lifetime' ? (
                <p className="text-[#F2D27A]">
                  Próximo reinicio de cuota mensual:{' '}
                  <strong>
                    {serverTime?.nextRenewalLabel ||
                      getNextRenewalDateLabel(serverTime?.currentCycleKey || profile.usageCycleKey)}
                  </strong>{' '}
                  · Plan Mensual Docente ({formatCop(systemConfig.lifetimePriceCop)} COP/mes).
                </p>
              ) : (
                <p>
                  Plan Mensual Docente:{' '}
                  <strong className="text-[#F2D27A]">{formatCop(systemConfig.lifetimePriceCop)} COP / mes</strong>{' '}
                  ({systemConfig.lifetimeMonthlyLimit} generaciones IA al mes + estudiantes y QR ilimitados).
                </p>
              )}
              {profile.licenseCode && (
                <p>
                  Código vinculado: <strong className="font-mono text-[#F2D27A]">{profile.licenseCode}</strong>
                </p>
              )}
              {profile.activeDeviceLabel && (
                <p className="text-blue-200/80">
                  Dispositivo personal activo: <strong className="text-white">{profile.activeDeviceLabel}</strong> (1 sesión simultánea).
                </p>
              )}
            </div>
          </div>

          <div className="mt-6">
            <a
              href={buildWhatsAppLink(
                `Hola AULALISTA, soy ${profile.displayName} (${profile.email}). Deseo activar o renovar mi Plan Mensual Docente (${formatCop(systemConfig.lifetimePriceCop)} COP/mes) o un Paquete Adicional de Generaciones.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-xl bg-white/10 border border-white/20 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
            >
              Activar o renovar plan mensual por WhatsApp
            </a>
          </div>
        </div>

        {/* Redeem License / Pack Code Form */}
        <form
          onSubmit={handleActivateCode}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center gap-2 text-[#1D63FF] text-xs font-semibold mb-2">
              <KeyRound className="w-4 h-4" />
              <span>Activación de código único</span>
            </div>
            <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
              Activar Plan Mensual o Paquete IA
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Ingresa el código único entregado tras tu pago (ej: <span className="font-mono text-xs text-[#0B1F3A]">AULA-XXXX-XXXX-XXXX</span> o <span className="font-mono text-xs text-[#0B1F3A]">PACK-XXXX-XXXX-XXXX</span>). El código quedará vinculado a tu cuenta docente.
            </p>

            <div className="mt-5">
              <label htmlFor="license-code-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                Código de activación
              </label>
              <input
                id="license-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="AULA-XXXX-XXXX-XXXX"
                maxLength={40}
                className="w-full px-4 py-3 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm tracking-wider text-[#0B1F3A] uppercase focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
            </div>

            {licenseError && (
              <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{licenseError}</span>
              </div>
            )}

            {licenseNotice && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{licenseNotice}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={activating || !codeInput.trim()}
            className="mt-6 w-full py-3 px-4 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {activating ? 'Validando y activando código...' : 'Activar código en mi cuenta'}
          </button>
        </form>
      </section>

      {/* Visual Background & Color Theme Selector */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-[#DFB75B] flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                Paleta de colores de AULALISTA (8 estilos)
              </h2>
              <p className="text-xs text-slate-500">
                Elige tu estilo favorito y se guardará automáticamente en tu cuenta para celular y computador.
              </p>
            </div>
          </div>
          {onOpenThemePicker && (
            <button
              type="button"
              onClick={onOpenThemePicker}
              className="al-palette-btn inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0"
            >
              <Palette className="w-3.5 h-3.5 text-[#F0CE7B]" />
              <span>Abrir vista previa</span>
            </button>
          )}
        </div>
        <ThemeGalleryGrid
          selectedThemeId={selectedThemeId}
          savedThemeId={selectedThemeId}
          onSelectTheme={onSelectTheme}
          themesList={COLOR_SHOWCASE_THEMES}
          actionMode="apply"
        />
      </section>

      {/* Private Per-Teacher QR Security Configuration */}
      <QrSecuritySettingsCard
        uid={profile.uid}
        userEmail={profile.email}
        userPhone={profile.phone}
        userName={profile.displayName}
        onPhoneUpdated={onProfileRefresh}
      />

      {/* Teacher Preferences & Custom Subjects */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
            Preferencias docentes y asignaturas personalizadas
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Esta información se incluye automáticamente en las portadas de tus documentos Word y PDF.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Nombre del docente
            </label>
            <input
              id="prof-name"
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          <div>
            <label htmlFor="prof-phone" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Celular / WhatsApp del docente{' '}
              <span className="font-normal text-slate-500">(para recuperación y soporte)</span>
            </label>
            <input
              id="prof-phone"
              type="tel"
              maxLength={30}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej: +57 310 570 5568"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          <div>
            <label htmlFor="prof-inst" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Colegio, universidad o academia
            </label>
            <input
              id="prof-inst"
              type="text"
              maxLength={160}
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Ej: I.E. San José / Docente independiente"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          <div>
            <label htmlFor="prof-level" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Nivel educativo predeterminado
            </label>
            <select
              id="prof-level"
              value={defaultLevel}
              onChange={(e) => setDefaultLevel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            >
              {EDUCATION_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Subjects & Specialties Manager */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <label htmlFor="custom-sub" className="block text-xs font-semibold text-[#0B1F3A]">
            Especialidades y asignaturas personalizadas ({customSubjects.length}/30)
          </label>
          <div className="flex items-center gap-2 max-w-md">
            <input
              id="custom-sub"
              type="text"
              maxLength={60}
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSubject();
                }
              }}
              placeholder="Ej: Soldadura Industrial, Enfermería, Balística..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
            <button
              type="button"
              onClick={handleAddSubject}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>

          {customSubjects.length > 0 && (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl max-w-md">
              {customSubjects.map((sub, idx) => (
                <div key={`${sub}-${idx}`} className="px-3.5 py-2 flex items-center justify-between gap-2 text-sm text-slate-700">
                  {editingSubjectIndex === idx ? (
                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={60}
                        value={editingSubjectValue}
                        onChange={(e) => setEditingSubjectValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEditedSubject(idx);
                          }
                        }}
                        className="flex-1 px-2.5 py-1 rounded-lg border border-[#1D63FF] text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEditedSubject(idx)}
                        className="p-1 text-emerald-600 hover:text-emerald-700 cursor-pointer"
                        aria-label="Guardar cambio"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubjectIndex(null);
                          setEditingSubjectValue('');
                        }}
                        className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Cancelar edición"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="truncate">{sub}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSubjectIndex(idx);
                            setEditingSubjectValue(sub);
                          }}
                          className="p-1 text-slate-400 hover:text-[#1D63FF] cursor-pointer"
                          aria-label={`Editar ${sub}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSubject(sub)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label={`Eliminar ${sub}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {profileError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {profileError}
          </div>
        )}
        {profileNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {profileNotice}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingProfile ? 'Guardando...' : 'Guardar preferencias'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
