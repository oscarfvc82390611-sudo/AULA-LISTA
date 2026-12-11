import React from 'react';
import { ArrowLeft, Lock, ShieldCheck, ShieldAlert } from 'lucide-react';
import { AulaListaLogo } from './AulaListaLogo';

interface StudentQrNoticeViewProps {
  qrToken: string;
  onSignIn: () => void;
  onBackHome: () => void;
  authError: string | null;
}

/**
 * Zero-leak public view displayed when an unauthenticated person (e.g. a student)
 * scans an evaluation QR code (/?qr=QR-...).
 * NEVER queries Firestore and NEVER reveals answers, solutions, teacher data, or grades.
 */
export const StudentQrNoticeView: React.FC<StudentQrNoticeViewProps> = ({
  qrToken,
  onSignIn,
  onBackHome,
  authError,
}) => {
  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#0F172A] flex flex-col">
      <header className="bg-[#0B1F3A] text-white border-b border-white/10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <AulaListaLogo variant="light" size="sm" />
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Ir al inicio
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-[#06B6D4] flex items-center justify-center shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#0891B2]">
                Código QR protegido · Calificador IA
              </p>
              <h1 className="text-xl font-bold text-[#0B1F3A] mt-1">
                Acceso exclusivo para el profesor propietario
              </h1>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm text-slate-600">
            <p className="font-medium text-[#0B1F3A] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              Protección de integridad académica activa
            </p>
            <p className="leading-relaxed">
              Este código QR (<span className="font-mono font-semibold text-[#0B1F3A]">{qrToken}</span>)
              sirve únicamente como identificador técnico para que el docente califique la evaluación dentro
              de AULALISTA IA.
            </p>
            <ul className="space-y-1.5 text-xs text-slate-600 pt-1">
              <li>• No contiene respuestas correctas ni solucionarios.</li>
              <li>• No almacena contraseñas, calificaciones ni datos personales.</li>
              <li>• Si eres estudiante, no es necesario escanear este código para presentar tu evaluación.</li>
            </ul>
          </div>

          {authError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            <p className="text-xs text-slate-500">
              ¿Eres el profesor propietario de esta evaluación? Inicia sesión con tu cuenta docente y valida
              tu PIN o contraseña privada de seguridad QR.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="w-full py-3 px-4 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Iniciar sesión como profesor
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-sm font-medium transition-colors cursor-pointer"
            >
              Volver a AULALISTA IA
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
