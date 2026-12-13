import React from 'react';
import {
  Building2,
  Check,
  KeyRound,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  BRAND_NAME,
  buildWhatsAppLink,
  COMMERCIAL_PHONE_DISPLAY,
  COMMERCIAL_PHONE_RAW,
  formatCop,
} from '../constants/education';
import type { SystemConfig, UserProfile } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface SupportViewProps {
  profile: UserProfile;
  systemConfig: SystemConfig;
}

export const SupportView: React.FC<SupportViewProps> = ({ profile, systemConfig }) => {
  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-xs font-semibold text-[#0891B2] mb-1">Atención comercial y soporte oficial</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
          Contacto y Soporte
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-2xl">
          Comunícate directamente con el equipo comercial de {BRAND_NAME} en Colombia para adquirir tu plan mensual docente, paquetes adicionales de generaciones o planes para instituciones educativas.
        </p>
      </div>

      {/* Primary Contact Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0B1F3A] text-white rounded-2xl p-7 sm:p-8 border-b-2 border-[#C89B3C] flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#DFB75B]">Línea comercial directa</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2 font-mono tabular-nums">
              +57 {COMMERCIAL_PHONE_DISPLAY}
            </h2>
            <p className="text-sm text-blue-100 mt-3 leading-relaxed max-w-lg">
              Te atendemos por llamada o WhatsApp para enviarte tu código único de activación, resolver dudas técnicas o cotizar licencias por volumen para colegios, universidades y academias.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <a
              href={buildWhatsAppLink(
                `Hola equipo de AULALISTA, soy ${profile.displayName} (${profile.email}). Necesito información comercial y soporte.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#06B6D4] text-[#061325] text-sm font-bold hover:bg-[#22D3EE] transition-colors whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>Escribir por WhatsApp</span>
            </a>

            <a
              href={`tel:+57${COMMERCIAL_PHONE_RAW}`}
              className="inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-semibold hover:bg-white/15 transition-colors whitespace-nowrap"
            >
              <Phone className="w-4 h-4 text-[#DFB75B] shrink-0" />
              <span>Llamar al {COMMERCIAL_PHONE_RAW}</span>
            </a>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-7 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-[#F7F9FC] border border-slate-200 text-[#0B1F3A] flex items-center justify-center mb-4">
              <Smartphone className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              Web Progresiva (PWA) preparada para crecer
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Instala AULALISTA en tu celular o tableta hoy mismo como aplicación web progresiva. Tu cuenta, licencia y biblioteca están alojadas en Firebase para sincronizarse sin cambios con una futura aplicación móvil nativa Android.
            </p>
          </div>
          <div className="mt-6">
            <PWAInstallButton variant="primary" fullWidth />
          </div>
        </div>
      </section>

      {/* Transparent Commercial Model */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#1D63FF]">Docentes individuales</p>
            <h3 className="font-display text-xl font-bold text-[#0B1F3A] mt-1">
              Plan Mensual Docente
            </h3>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A] mt-3">
              {formatCop(systemConfig.lifetimePriceCop)}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">COP / mes</span>
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-600">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>Mensualidad accesible y transparente — renueva mes a mes sin permanencia obligatoria</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>
                  {systemConfig.lifetimeMonthlyLimit} generaciones mensuales con renovación automática el 1 de cada mes
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>Licencia personal e intransferible (1 docente · 1 dispositivo activo)</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>Exportación ilimitada a Word, PDF y Calificador IA con QR</span>
              </li>
            </ul>
          </div>
          <a
            href={buildWhatsAppLink(
              `Hola AULALISTA, deseo activar el Plan Mensual Docente (${formatCop(systemConfig.lifetimePriceCop)} COP/mes) para mi cuenta ${profile.email}.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Solicitar plan mensual por WhatsApp</span>
          </a>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#0891B2]">Capacidad extra opcional</p>
            <h3 className="font-display text-xl font-bold text-[#0B1F3A] mt-1">
              Paquete de Generaciones IA
            </h3>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A] mt-3">
              {formatCop(systemConfig.packPriceCop)}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">COP recarga única</span>
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-600">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>Suma +{systemConfig.defaultPackCredits} generaciones IA acumulables</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>Modelo transparente y sostenible, sin promesas irreales</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                <span>Se activa al instante con código único</span>
              </li>
            </ul>
          </div>
          <a
            href={buildWhatsAppLink(
              `Hola AULALISTA, deseo adquirir un Paquete Adicional de +${systemConfig.defaultPackCredits} generaciones para mi cuenta ${profile.email}.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] transition-colors"
          >
            <span>Solicitar paquete adicional</span>
          </a>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#C89B3C]">Instituciones educativas</p>
            <h3 className="font-display text-xl font-bold text-[#0B1F3A] mt-1">
              Colegios, Universidades y Academias
            </h3>
            <p className="text-sm text-slate-600 mt-3 leading-relaxed">
              Licenciamiento institucional con códigos dedicados para toda tu planta docente, acompañamiento en adopción y cuotas ajustadas a la escala de tu institución.
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-[#0891B2] shrink-0" />
              <span>Cada docente conserva su cuenta y biblioteca privada.</span>
            </div>
          </div>
          <a
            href={buildWhatsAppLink(
              `Hola AULALISTA, deseo cotizar licencias institucionales para mi colegio/universidad/academia. Mi correo es ${profile.email}.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 transition-colors"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Cotizar para institución</span>
          </a>
        </div>
      </section>
    </div>
  );
};
