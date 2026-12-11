import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  KeyRound,
  Lock,
  MessageSquare,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import {
  buildWhatsAppLink,
  COMMERCIAL_PHONE_DISPLAY,
  COMMERCIAL_PHONE_RAW,
  formatCop,
} from '../constants/education';
import { redeemLicenseCode } from '../services/firestoreService';
import type { SystemConfig, UserProfile } from '../types';

interface LicenseRequiredGateProps {
  profile: UserProfile;
  systemConfig: SystemConfig;
  initialCode?: string | null;
  onActivated: () => Promise<void>;
}

export const LicenseRequiredGate: React.FC<LicenseRequiredGateProps> = ({
  profile,
  systemConfig,
  initialCode,
  onActivated,
}) => {
  const [codeInput, setCodeInput] = useState((initialCode || '').trim().toUpperCase());
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isRevoked = profile.licenseStatus === 'revoked';

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setActivating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await redeemLicenseCode(profile, codeInput);
      setNotice(res.message);
      setCodeInput('');
      await onActivated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible activar el código ingresado.');
    } finally {
      setActivating(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="bg-[#0B1F3A] text-white px-6 sm:px-8 py-7 border-b-2 border-[#C89B3C]">
          <div className="flex items-center gap-2 text-[#DFB75B] text-xs font-semibold mb-2">
            <Lock className="w-4 h-4" />
            <span>Acceso exclusivo con licencia personal e intransferible</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">
            {isRevoked
              ? 'Tu licencia se encuentra suspendida'
              : 'Activa tu Licencia Personal de AULALISTA IA'}
          </h1>
          <p className="text-sm text-blue-100 mt-2 leading-relaxed max-w-2xl">
            {isRevoked
              ? 'Comunícate con nuestra línea comercial para revisar el estado de tu licencia.'
              : 'Cada licencia de AULALISTA IA es única y exclusiva para un solo docente. Ingresa el código personal que recibiste después de tu pago único para habilitar todos los generadores IA, el Calificador QR y el Asistente Educativo.'}
          </p>
        </div>

        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7">
          {/* Direct Code Redemption */}
          <form onSubmit={handleActivate} className="lg:col-span-7 space-y-4">
            <div>
              <label
                htmlFor="gate-license-input"
                className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
              >
                Código único de activación
              </label>
              <input
                id="gate-license-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="AULA-XXXX-XXXX-XXXX"
                maxLength={40}
                disabled={activating || isRevoked}
                className="w-full px-4 py-3 rounded-xl bg-[#F7F9FC] border border-slate-300 font-mono text-sm tracking-wider text-[#0B1F3A] uppercase focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Cuenta que quedará vinculada:{' '}
                <strong className="text-[#0B1F3A]">{profile.email}</strong>
              </p>
            </div>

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
              disabled={activating || !codeInput.trim() || isRevoked}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>{activating ? 'Validando licencia...' : 'Activar mi licencia ahora'}</span>
            </button>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
              <a
                href={buildWhatsAppLink(
                  `Hola AULALISTA IA, soy ${profile.displayName} (${profile.email}). Deseo comprar mi Licencia Vitalicia Personal de pago único (${formatCop(systemConfig.lifetimePriceCop)} COP) para activar mi cuenta.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#06B6D4]" />
                <span>Comprar código por WhatsApp</span>
              </a>
              <a
                href={`tel:+57${COMMERCIAL_PHONE_RAW}`}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-[#0891B2]" />
                <span>{COMMERCIAL_PHONE_DISPLAY}</span>
              </a>
            </div>
          </form>

          {/* Transparent Single-Payment Summary */}
          <div className="lg:col-span-5 bg-[#F7F9FC] border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#0891B2]">Licencia Vitalicia Personal</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A] mt-1">
                {formatCop(systemConfig.lifetimePriceCop)}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">COP pago único</span>
              </p>
              <ul className="mt-4 space-y-2 text-xs text-slate-700">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#0891B2] mt-0.5 shrink-0" />
                  <span>
                    <strong>{systemConfig.lifetimeMonthlyLimit} generaciones mensuales</strong> que se renuevan gratis el 1 de cada mes.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#0891B2] mt-0.5 shrink-0" />
                  <span>Un solo pago, sin suscripciones ni cobros mensuales.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#0891B2] mt-0.5 shrink-0" />
                  <span>Uso exclusivo e intransferible para 1 docente en 1 dispositivo activo.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#0891B2] mt-0.5 shrink-0" />
                  <span>Clases, talleres, evaluaciones QR, presentaciones, guías, Word y PDF.</span>
                </li>
              </ul>
            </div>
            <div className="pt-3 border-t border-slate-200 flex items-center gap-2 text-[11px] text-slate-500">
              <ShieldCheck className="w-4 h-4 text-[#1D63FF] shrink-0" />
              <span>Entrega inmediata de código personal tras confirmar tu pago.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
