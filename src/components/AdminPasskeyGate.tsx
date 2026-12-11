import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { reauthenticateWithGoogle } from '../lib/firebase';
import {
  apiGetAdminSecurityStatus,
  apiResetAdminPasscode,
  apiSetupAdminPasscode,
  apiVerifyAdminPasscode,
  getAdminSecurityConfig,
  saveNewAdminSecurityConfig,
  syncAdminLockoutState,
  updateAdminSecuritySecret,
  type AdminSessionState,
} from '../services/adminSecurityService';
import type { AdminSecurityConfig } from '../types';

interface AdminPasskeyGateProps {
  adminUid: string;
  adminEmail: string;
  onUnlocked: (
    session: AdminSessionState,
    secConfig: AdminSecurityConfig | null,
    envPasscodeConfigured: boolean
  ) => void;
}

export const AdminPasskeyGate: React.FC<AdminPasskeyGateProps> = ({
  adminUid,
  adminEmail,
  onUnlocked,
}) => {
  const [loading, setLoading] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [secConfig, setSecConfig] = useState<AdminSecurityConfig | null>(null);

  const [mode, setMode] = useState<'setup' | 'unlock' | 'reset'>('unlock');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        const [status, cfg] = await Promise.all([
          apiGetAdminSecurityStatus().catch(() => ({ envPasscodeConfigured: false })),
          getAdminSecurityConfig(adminUid).catch(() => null),
        ]);
        if (!active) return;
        setEnvConfigured(status.envPasscodeConfigured);
        setSecConfig(cfg);
        if (cfg && cfg.lockedUntilMs > Date.now()) {
          setLockedUntilMs(cfg.lockedUntilMs);
        }
        setMode(!status.envPasscodeConfigured && !cfg ? 'setup' : 'unlock');
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'No fue posible cargar la seguridad del Panel Administrativo.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [adminUid]);

  useEffect(() => {
    if (lockedUntilMs <= Date.now()) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [lockedUntilMs]);

  const remainingLockSec = Math.max(0, Math.ceil((lockedUntilMs - nowMs) / 1000));
  const isLocked = remainingLockSec > 0;

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const clean = passcode.trim();
    if (clean.length < 6 || clean.length > 40) {
      setError('Tu clave de administración debe tener entre 6 y 40 caracteres.');
      return;
    }
    if (clean !== confirmPasscode.trim()) {
      setError('Las claves ingresadas no coinciden. Verifícalas e intenta nuevamente.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiSetupAdminPasscode(clean);
      const saved = await saveNewAdminSecurityConfig(adminUid, {
        passHash: res.passHash,
        passSalt: res.passSalt,
      });
      setSecConfig(saved);
      onUnlocked(
        { token: res.adminSessionToken, expiresAtMs: res.expiresAtMs },
        saved,
        false
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar tu clave de administración.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!passcode.trim()) {
      setError('Ingresa tu clave de administración para continuar.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiVerifyAdminPasscode(passcode, secConfig);
      if (secConfig && !envConfigured) {
        await syncAdminLockoutState(adminUid, result.failedAttempts, result.lockedUntilMs).catch(
          () => {}
        );
      }
      if (!result.verified || !result.adminSessionToken || !result.expiresAtMs) {
        if (result.locked && result.lockedUntilMs > Date.now()) {
          setLockedUntilMs(result.lockedUntilMs);
        }
        setSecConfig((prev) =>
          prev
            ? {
                ...prev,
                failedAttempts: result.failedAttempts,
                lockedUntilMs: result.lockedUntilMs,
              }
            : prev
        );
        setError(result.error || 'Clave de administración incorrecta.');
        return;
      }

      const updatedCfg = secConfig
        ? { ...secConfig, failedAttempts: 0, lockedUntilMs: 0 }
        : null;
      onUnlocked(
        { token: result.adminSessionToken, expiresAtMs: result.expiresAtMs },
        updatedCfg,
        envConfigured
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo validar tu clave de administración.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetWithGoogle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const clean = passcode.trim();
    if (clean.length < 6 || clean.length > 40) {
      setError('La nueva clave de administración debe tener entre 6 y 40 caracteres.');
      return;
    }
    if (clean !== confirmPasscode.trim()) {
      setError('Las claves ingresadas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      await reauthenticateWithGoogle();
      const res = await apiResetAdminPasscode(clean, secConfig?.passVersion || 1);
      const saved = secConfig
        ? await updateAdminSecuritySecret(adminUid, {
            passHash: res.passHash,
            passSalt: res.passSalt,
            passVersion: res.passVersion,
          })
        : await saveNewAdminSecurityConfig(adminUid, {
            passHash: res.passHash,
            passSalt: res.passSalt,
          });
      setSecConfig(saved);
      setLockedUntilMs(0);
      setNotice('Clave de administración restablecida correctamente.');
      onUnlocked(
        { token: res.adminSessionToken, expiresAtMs: res.expiresAtMs },
        saved,
        false
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo restablecer la clave. Confirma tu identidad con Google e intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-[#1D63FF]" />
        <p className="text-sm font-medium">Verificando seguridad del Panel Administrativo...</p>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto">
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="bg-[#0B1F3A] text-white px-6 py-6 border-b-2 border-[#C89B3C]">
          <div className="flex items-center gap-2 text-[#DFB75B] text-xs font-semibold mb-1.5">
            <Lock className="w-4 h-4" />
            <span>Doble protección administrativa · {adminEmail}</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">
            {mode === 'setup'
              ? 'Crea tu Clave de Administración'
              : mode === 'reset'
              ? 'Restablecer Clave de Administración'
              : 'Desbloquear Panel Administrativo'}
          </h1>
          <p className="text-xs sm:text-sm text-blue-100 mt-1.5 leading-relaxed">
            {mode === 'setup'
              ? 'Define una clave privada independiente de tu correo Google. Solo tú podrás abrir el panel para crear licencias, ver usuarios y ajustar cuotas.'
              : mode === 'reset'
              ? 'Confirma tu identidad con tu cuenta Google de administrador para definir una nueva clave privada.'
              : 'Ingresa tu clave privada de administrador para acceder a la emisión de códigos, control de cuentas y límites globales.'}
          </p>
        </div>

        <form
          onSubmit={
            mode === 'setup'
              ? handleSetup
              : mode === 'reset'
              ? handleResetWithGoogle
              : handleUnlock
          }
          className="p-6 sm:p-7 space-y-5"
        >
          {envConfigured && mode === 'unlock' && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1D63FF]" />
              <span>
                Clave gestionada desde el servidor (<span className="font-mono">ADMIN_PANEL_PASSCODE</span>).
              </span>
            </div>
          )}

          {isLocked && mode === 'unlock' && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
              <p className="font-semibold">Acceso bloqueado temporalmente por intentos fallidos</p>
              <p>
                Tiempo restante:{' '}
                <strong className="font-mono tabular-nums">
                  {Math.floor(remainingLockSec / 60)}:
                  {String(remainingLockSec % 60).padStart(2, '0')}
                </strong>
                . {!envConfigured && 'Puedes esperar o restablecer tu clave confirmando con Google.'}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="admin-pass-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              {mode === 'unlock' ? 'Clave de administración' : 'Nueva clave de administración (6 a 40 caracteres)'}
            </label>
            <div className="relative">
              <input
                id="admin-pass-input"
                type={showPass ? 'text' : 'password'}
                autoComplete={mode === 'unlock' ? 'current-password' : 'new-password'}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                disabled={submitting || (isLocked && mode === 'unlock')}
                placeholder="Ingresa tu clave privada..."
                maxLength={40}
                className="w-full px-4 py-3 pr-11 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                aria-label={showPass ? 'Ocultar clave' : 'Mostrar clave'}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {(mode === 'setup' || mode === 'reset') && (
            <div>
              <label
                htmlFor="admin-pass-confirm"
                className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
              >
                Confirmar clave de administración
              </label>
              <input
                id="admin-pass-confirm"
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                disabled={submitting}
                placeholder="Repite exactamente la clave..."
                maxLength={40}
                className="w-full px-4 py-3 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (isLocked && mode === 'unlock')}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            <span>
              {mode === 'setup'
                ? 'Guardar clave y abrir Panel Administrativo'
                : mode === 'reset'
                ? 'Confirmar con Google y guardar nueva clave'
                : 'Desbloquear Panel Administrativo'}
            </span>
          </button>

          {!envConfigured && mode === 'unlock' && (
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500">¿Olvidaste tu clave administrativa?</span>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setPasscode('');
                  setConfirmPasscode('');
                  setError(null);
                }}
                className="inline-flex items-center gap-1 font-semibold text-[#1D63FF] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer con Google</span>
              </button>
            </div>
          )}

          {mode === 'reset' && (
            <div className="pt-2 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setMode('unlock');
                  setPasscode('');
                  setConfirmPasscode('');
                  setError(null);
                }}
                className="text-xs font-semibold text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
              >
                Volver a iniciar con clave
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
