import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { reauthenticateWithGoogle } from '../lib/firebase';
import {
  apiChangeQrSecret,
  apiResetQrSecret,
  apiSetupQrSecret,
  getQrSecurityConfig,
  listQrAuditLogs,
  logQrAuditEvent,
  saveNewQrSecurityConfig,
  syncQrLockoutState,
  updateQrSecurityPolicy,
  updateQrSecuritySecret,
  type GradingSessionState,
} from '../services/qrSecurityService';
import type { QrAuditLog, QrSecretMode, QrSecurityConfig } from '../types';

interface QrSecuritySettingsCardProps {
  uid: string;
  compact?: boolean;
  onConfigUpdated?: (config: QrSecurityConfig, session?: GradingSessionState) => void;
}

const AUDIT_LABELS: Record<string, string> = {
  pin_configured: 'PIN/Contraseña configurados',
  pin_changed: 'PIN/Contraseña actualizados',
  pin_reset_reauth: 'PIN restablecido con Google',
  pin_verify_success: 'Acceso autorizado al Calificador',
  pin_verify_failed: 'Intento de PIN incorrecto',
  lockout_triggered: 'Bloqueo temporal activado',
  qr_generated: 'Código QR generado',
  qr_revoked: 'Código QR revocado',
  qr_scanned_valid: 'QR verificado correctamente',
  qr_scan_denied: 'Escaneo QR rechazado',
  grading_completed: 'Evaluación calificada con IA',
};

export const QrSecuritySettingsCard: React.FC<QrSecuritySettingsCardProps> = ({
  uid,
  compact = false,
  onConfigUpdated,
}) => {
  const [config, setConfig] = useState<QrSecurityConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [recentLogs, setRecentLogs] = useState<QrAuditLog[]>([]);

  // Initial setup form
  const [setupMode, setSetupMode] = useState<QrSecretMode>('pin');
  const [setupSecret, setSetupSecret] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupMaxAttempts, setSetupMaxAttempts] = useState(5);
  const [setupLockoutMinutes, setSetupLockoutMinutes] = useState(15);
  const [showSetupSecret, setShowSetupSecret] = useState(false);

  // Manage mode tabs when already configured
  const [activeAction, setActiveAction] = useState<'none' | 'change' | 'reset' | 'policy'>('none');

  // Change PIN form
  const [currentSecret, setCurrentSecret] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [confirmNewSecret, setConfirmNewSecret] = useState('');
  const [newMode, setNewMode] = useState<QrSecretMode>('pin');
  const [showChangeSecrets, setShowChangeSecrets] = useState(false);

  // Reset PIN via Google re-auth form
  const [resetMode, setResetMode] = useState<QrSecretMode>('pin');
  const [resetSecret, setResetSecret] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [reauthVerified, setReauthVerified] = useState(false);
  const [reauthing, setReauthing] = useState(false);

  // Policy form
  const [policyMaxAttempts, setPolicyMaxAttempts] = useState(5);
  const [policyLockoutMinutes, setPolicyLockoutMinutes] = useState(15);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, logs] = await Promise.all([
        getQrSecurityConfig(uid),
        compact ? Promise.resolve([]) : listQrAuditLogs(uid).catch(() => []),
      ]);
      setConfig(cfg);
      if (cfg) {
        setPolicyMaxAttempts(cfg.maxAttempts);
        setPolicyLockoutMinutes(cfg.lockoutMinutes);
        setNewMode(cfg.secretMode);
        setResetMode(cfg.secretMode);
      }
      setRecentLogs(logs.slice(0, 6));
    } catch (err) {
      console.error('Error loading QR security settings:', err);
    } finally {
      setLoading(false);
    }
  }, [uid, compact]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const validateLocalSecret = (secret: string, confirm: string, mode: QrSecretMode): string | null => {
    if (mode === 'pin' && !/^\d{4,8}$/.test(secret)) {
      return 'El PIN debe contener entre 4 y 8 dígitos numéricos.';
    }
    if (mode === 'password' && (secret.length < 6 || secret.length > 32)) {
      return 'La contraseña independiente debe tener entre 6 y 32 caracteres.';
    }
    if (secret !== confirm) {
      return 'La confirmación no coincide. Verifica ambos campos.';
    }
    return null;
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const clean = setupSecret.trim();
    const err = validateLocalSecret(clean, setupConfirm.trim(), setupMode);
    if (err) {
      setFeedback({ type: 'error', text: err });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiSetupQrSecret(clean, setupMode);
      const saved = await saveNewQrSecurityConfig(uid, {
        pinHash: res.pinHash,
        pinSalt: res.pinSalt,
        secretMode: res.secretMode,
        maxAttempts: setupMaxAttempts,
        lockoutMinutes: setupLockoutMinutes,
      });
      await logQrAuditEvent(
        uid,
        'pin_configured',
        'info',
        '',
        `Protección QR configurada (${setupMode === 'pin' ? 'PIN numérico' : 'contraseña independiente'}, límite ${setupMaxAttempts} intentos).`
      ).catch(() => {});

      setConfig(saved);
      setSetupSecret('');
      setSetupConfirm('');
      setPolicyMaxAttempts(saved.maxAttempts);
      setPolicyLockoutMinutes(saved.lockoutMinutes);
      setFeedback({
        type: 'success',
        text: 'Seguridad QR activada correctamente. Tu Calificador IA ahora requiere tu clave privada.',
      });
      onConfigUpdated?.(saved, {
        token: res.gradingSessionToken,
        expiresAtMs: res.expiresAtMs,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'No se pudo guardar tu configuración de seguridad QR.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setFeedback(null);

    const err = validateLocalSecret(newSecret.trim(), confirmNewSecret.trim(), newMode);
    if (err) {
      setFeedback({ type: 'error', text: err });
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiChangeQrSecret(currentSecret.trim(), newSecret.trim(), newMode, config);
      if (result.ok === false) {
        if (typeof result.failedAttempts === 'number') {
          await syncQrLockoutState(uid, result.failedAttempts, result.lockedUntilMs).catch(() => {});
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  failedAttempts: result.failedAttempts ?? prev.failedAttempts,
                  lockedUntilMs: result.lockedUntilMs,
                }
              : prev
          );
        }
        await logQrAuditEvent(
          uid,
          result.locked ? 'lockout_triggered' : 'pin_verify_failed',
          result.locked ? 'alert' : 'warning',
          '',
          result.locked
            ? 'Bloqueo temporal activado al intentar cambiar PIN con clave incorrecta.'
            : 'Clave actual incorrecta durante intento de cambio de PIN.'
        ).catch(() => {});
        setFeedback({ type: 'error', text: result.error });
        return;
      }

      const updated = await updateQrSecuritySecret(uid, {
        pinHash: result.data.pinHash,
        pinSalt: result.data.pinSalt,
        secretMode: result.data.secretMode,
        pinVersion: result.data.pinVersion,
      });
      await logQrAuditEvent(
        uid,
        'pin_changed',
        'info',
        '',
        `Clave de seguridad QR cambiada a ${newMode === 'pin' ? 'PIN numérico' : 'contraseña independiente'} (v${result.data.pinVersion}).`
      ).catch(() => {});

      setConfig(updated);
      setCurrentSecret('');
      setNewSecret('');
      setConfirmNewSecret('');
      setActiveAction('none');
      setFeedback({
        type: 'success',
        text: 'Tu PIN o contraseña QR fue actualizado y las sesiones anteriores fueron revocadas.',
      });
      onConfigUpdated?.(updated, {
        token: result.data.gradingSessionToken,
        expiresAtMs: result.data.expiresAtMs,
      });
      if (!compact) void loadData();
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Error al actualizar la clave de seguridad QR.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleReauth = async () => {
    setFeedback(null);
    setReauthing(true);
    try {
      await reauthenticateWithGoogle();
      setReauthVerified(true);
      setFeedback({
        type: 'success',
        text: 'Identidad confirmada con Google. Ahora define tu nuevo PIN o contraseña (válido por 5 minutos).',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error && error.message.includes('popup-closed-by-user')
            ? 'Verificación con Google cancelada. Intenta nuevamente.'
            : 'No se pudo completar la reautenticación con Google. Permite las ventanas emergentes e intenta de nuevo.',
      });
    } finally {
      setReauthing(false);
    }
  };

  const handleResetSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setFeedback(null);

    if (!reauthVerified) {
      setFeedback({
        type: 'error',
        text: 'Primero debes confirmar tu identidad con Google usando el botón de verificación.',
      });
      return;
    }

    const err = validateLocalSecret(resetSecret.trim(), resetConfirm.trim(), resetMode);
    if (err) {
      setFeedback({ type: 'error', text: err });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiResetQrSecret(resetSecret.trim(), resetMode, config.pinVersion);
      const updated = await updateQrSecuritySecret(uid, {
        pinHash: res.pinHash,
        pinSalt: res.pinSalt,
        secretMode: res.secretMode,
        pinVersion: res.pinVersion,
      });
      await logQrAuditEvent(
        uid,
        'pin_reset_reauth',
        'warning',
        '',
        `Clave QR restablecida tras reautenticación con Google (v${res.pinVersion}). Bloqueo limpiado.`
      ).catch(() => {});

      setConfig(updated);
      setResetSecret('');
      setResetConfirm('');
      setReauthVerified(false);
      setActiveAction('none');
      setFeedback({
        type: 'success',
        text: 'PIN o contraseña restablecido de forma segura. Se desbloqueó el acceso al Calificador IA.',
      });
      onConfigUpdated?.(updated, {
        token: res.gradingSessionToken,
        expiresAtMs: res.expiresAtMs,
      });
      if (!compact) void loadData();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'REAUTH_REQUIRED') {
        setReauthVerified(false);
      }
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'No se pudo restablecer tu PIN.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const updated = await updateQrSecurityPolicy(uid, policyMaxAttempts, policyLockoutMinutes);
      setConfig(updated);
      setActiveAction('none');
      setFeedback({
        type: 'success',
        text: `Política de protección actualizada: máximo ${updated.maxAttempts} intentos y bloqueo de ${updated.lockoutMinutes} minutos.`,
      });
      onConfigUpdated?.(updated);
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'No se pudo actualizar la política de bloqueo.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex items-center gap-3 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#1D63FF]" />
        <span>Cargando configuración de seguridad QR...</span>
      </div>
    );
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#06B6D4] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Seguridad QR del Calificador IA
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Configuración privada e individual de tu cuenta docente. Protege el escaneo de códigos QR y la
              calificación automática con un PIN o contraseña independiente.
            </p>
          </div>
        </div>
        {config && (
          <div className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg shrink-0">
            Protección activa ({config.secretMode === 'pin' ? 'PIN numérico' : 'Contraseña'})
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {!config ? (
        /* INITIAL SETUP FORM */
        <form onSubmit={handleInitialSetup} className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-[#0B1F3A]">¿Por qué crear una clave independiente?</p>
            <p>
              Incluso si dejas tu sesión abierta en un salón o computador compartido, nadie podrá escanear un
              código QR, consultar calificaciones ni ejecutar el Calificador IA sin tu PIN privado.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1F3A] mb-2">
              Tipo de clave privada para el Calificador IA
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setSetupMode('pin');
                  setSetupSecret('');
                  setSetupConfirm('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  setupMode === 'pin'
                    ? 'border-[#1D63FF] bg-[#1D63FF]/5 text-[#0B1F3A]'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <p className="text-sm font-semibold">PIN numérico</p>
                <p className="text-[11px] text-slate-500 mt-0.5">4 a 8 dígitos (rápido en celular)</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupMode('password');
                  setSetupSecret('');
                  setSetupConfirm('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  setupMode === 'password'
                    ? 'border-[#1D63FF] bg-[#1D63FF]/5 text-[#0B1F3A]'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <p className="text-sm font-semibold">Contraseña independiente</p>
                <p className="text-[11px] text-slate-500 mt-0.5">6 a 32 caracteres alfanuméricos</p>
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                {setupMode === 'pin' ? 'Nuevo PIN (4–8 dígitos)' : 'Nueva contraseña (6–32 caracteres)'}
              </label>
              <div className="relative">
                <input
                  type={showSetupSecret ? 'text' : 'password'}
                  inputMode={setupMode === 'pin' ? 'numeric' : 'text'}
                  autoComplete="new-password"
                  value={setupSecret}
                  onChange={(e) => setSetupSecret(e.target.value)}
                  placeholder={setupMode === 'pin' ? 'Ej. 4829' : 'Ej. AulaSegura2026'}
                  maxLength={setupMode === 'pin' ? 8 : 32}
                  required
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1D63FF]"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupSecret((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Mostrar u ocultar clave"
                >
                  {showSetupSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                Confirmar {setupMode === 'pin' ? 'PIN' : 'contraseña'}
              </label>
              <input
                type={showSetupSecret ? 'text' : 'password'}
                inputMode={setupMode === 'pin' ? 'numeric' : 'text'}
                autoComplete="new-password"
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                placeholder="Repite tu clave privada"
                maxLength={setupMode === 'pin' ? 8 : 32}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1D63FF]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                Intentos permitidos antes de bloqueo
              </label>
              <select
                value={setupMaxAttempts}
                onChange={(e) => setSetupMaxAttempts(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#1D63FF]"
              >
                {[3, 4, 5, 6, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} intentos fallidos
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                Duración del bloqueo temporal
              </label>
              <select
                value={setupLockoutMinutes}
                onChange={(e) => setSetupLockoutMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#1D63FF]"
              >
                {[5, 10, 15, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} minutos
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            Activar seguridad QR en mi cuenta
          </button>
        </form>
      ) : (
        /* ALREADY CONFIGURED — MANAGE / CHANGE / RESET / POLICY */
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-medium text-slate-500">Método configurado</p>
              <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                {config.secretMode === 'pin' ? 'PIN numérico' : 'Contraseña independiente'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-medium text-slate-500">Límite de intentos</p>
              <p className="text-sm font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
                {config.maxAttempts} intentos · {config.lockoutMinutes} min bloqueo
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-medium text-slate-500">Estado de bloqueo</p>
              <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                {config.lockedUntilMs > Date.now()
                  ? `Bloqueado (${Math.ceil((config.lockedUntilMs - Date.now()) / 60000)} min)`
                  : 'Desbloqueado · Seguro'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setActiveAction(activeAction === 'change' ? 'none' : 'change');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                activeAction === 'change'
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#0B1F3A] border-slate-200 hover:bg-slate-50'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Cambiar PIN / Contraseña
            </button>

            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setReauthVerified(false);
                setActiveAction(activeAction === 'reset' ? 'none' : 'reset');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                activeAction === 'reset'
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#0B1F3A] border-slate-200 hover:bg-slate-50'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Restablecer con Google
            </button>

            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setActiveAction(activeAction === 'policy' ? 'none' : 'policy');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                activeAction === 'policy'
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#0B1F3A] border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Ajustar límites de bloqueo
            </button>
          </div>

          {activeAction === 'change' && (
            <form
              onSubmit={handleChangeSecret}
              className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4"
            >
              <p className="text-xs font-bold text-[#0B1F3A]">Cambiar clave actual del Calificador IA</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    PIN o contraseña actual
                  </label>
                  <input
                    type={showChangeSecrets ? 'text' : 'password'}
                    value={currentSecret}
                    onChange={(e) => setCurrentSecret(e.target.value)}
                    required
                    placeholder="Ingresa tu clave actual"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nuevo formato</label>
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as QrSecretMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                  >
                    <option value="pin">PIN numérico (4–8 dígitos)</option>
                    <option value="password">Contraseña independiente (6–32 caracteres)</option>
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nueva clave</label>
                  <input
                    type={showChangeSecrets ? 'text' : 'password'}
                    inputMode={newMode === 'pin' ? 'numeric' : 'text'}
                    value={newSecret}
                    onChange={(e) => setNewSecret(e.target.value)}
                    required
                    placeholder={newMode === 'pin' ? '4 a 8 dígitos' : '6 a 32 caracteres'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Confirmar nueva clave</label>
                  <input
                    type={showChangeSecrets ? 'text' : 'password'}
                    inputMode={newMode === 'pin' ? 'numeric' : 'text'}
                    value={confirmNewSecret}
                    onChange={(e) => setConfirmNewSecret(e.target.value)}
                    required
                    placeholder="Repite la nueva clave"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowChangeSecrets((v) => !v)}
                  className="text-xs font-medium text-slate-600 hover:text-[#0B1F3A] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {showChangeSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showChangeSecrets ? 'Ocultar claves' : 'Mostrar claves'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Guardar nueva clave
                </button>
              </div>
            </form>
          )}

          {activeAction === 'reset' && (
            <form
              onSubmit={handleResetSecret}
              className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4"
            >
              <div>
                <p className="text-xs font-bold text-[#0B1F3A]">
                  Restablecimiento seguro mediante reautenticación con Google
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  El servidor exige una confirmación reciente de tu cuenta de Google (máximo 5 minutos) antes de
                  permitir crear un nuevo PIN o desbloquear intentos fallidos.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGoogleReauth}
                  disabled={reauthing}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#14335D] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {reauthing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#06B6D4]" />
                  )}
                  {reauthVerified ? 'Identidad confirmada con Google' : 'Paso 1: Confirmar identidad con Google'}
                </button>
                {reauthVerified && (
                  <span className="text-xs font-semibold text-emerald-700">
                    Verificación activa · define tu nueva clave
                  </span>
                )}
              </div>

              {reauthVerified && (
                <>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Formato</label>
                      <select
                        value={resetMode}
                        onChange={(e) => setResetMode(e.target.value as QrSecretMode)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                      >
                        <option value="pin">PIN numérico</option>
                        <option value="password">Contraseña</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Nueva clave</label>
                      <input
                        type="password"
                        inputMode={resetMode === 'pin' ? 'numeric' : 'text'}
                        value={resetSecret}
                        onChange={(e) => setResetSecret(e.target.value)}
                        required
                        placeholder={resetMode === 'pin' ? '4 a 8 dígitos' : '6 a 32 caracteres'}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Confirmar clave</label>
                      <input
                        type="password"
                        inputMode={resetMode === 'pin' ? 'numeric' : 'text'}
                        value={resetConfirm}
                        onChange={(e) => setResetConfirm(e.target.value)}
                        required
                        placeholder="Repite la nueva clave"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Paso 2: Restablecer PIN y desbloquear
                  </button>
                </>
              )}
            </form>
          )}

          {activeAction === 'policy' && (
            <form
              onSubmit={handleSavePolicy}
              className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4"
            >
              <p className="text-xs font-bold text-[#0B1F3A]">
                Política contra intentos sospechosos
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Máximo de intentos fallidos
                  </label>
                  <select
                    value={policyMaxAttempts}
                    onChange={(e) => setPolicyMaxAttempts(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                  >
                    {[3, 4, 5, 6, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        {n} intentos
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tiempo de bloqueo temporal
                  </label>
                  <select
                    value={policyLockoutMinutes}
                    onChange={(e) => setPolicyLockoutMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                  >
                    {[5, 10, 15, 30, 45, 60].map((m) => (
                      <option key={m} value={m}>
                        {m} minutos
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Guardar política de seguridad
              </button>
            </form>
          )}

          {!compact && recentLogs.length > 0 && (
            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              <p className="text-xs font-bold text-[#0B1F3A]">Últimos eventos de auditoría QR</p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {recentLogs.map((log) => (
                  <div key={log.id} className="px-3.5 py-2.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                    <div className="min-w-0">
                      <span
                        className={`font-semibold ${
                          log.severity === 'alert'
                            ? 'text-red-700'
                            : log.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-[#0B1F3A]'
                        }`}
                      >
                        {AUDIT_LABELS[log.eventType] || log.eventType}
                      </span>
                      <p className="text-slate-500 truncate">{log.details}</p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {log.createdAt?.toDate
                        ? log.createdAt.toDate().toLocaleString('es-CO', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Reciente'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
