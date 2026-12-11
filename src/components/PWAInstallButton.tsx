import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'sidebar' | 'outline';
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'outline',
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClass =
    variant === 'primary'
      ? 'bg-[#1D63FF] text-white hover:bg-[#154ED6]'
      : variant === 'sidebar'
      ? 'bg-white/10 text-white hover:bg-white/15 border border-white/15'
      : 'bg-white text-[#0B1F3A] border border-slate-300 hover:bg-slate-50';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${baseClass} ${
          fullWidth ? 'w-full' : ''
        }`}
      >
        {isInstallable ? <Download className="w-4 h-4 shrink-0" /> : <Smartphone className="w-4 h-4 shrink-0" />}
        <span>{isInstallable ? 'Instalar app' : 'Instalar en celular'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#061325]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 shadow-xl text-left">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 id="pwa-guide-title" className="text-lg font-bold text-[#0B1F3A]">
                  Instalar AULALISTA IA en tu dispositivo
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Aplicación Web Progresiva (PWA) sin ocupar espacio extra
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
                <li>
                  Abre AULALISTA IA en <strong>Safari</strong> desde tu iPhone o iPad.
                </li>
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior del navegador.
                </li>
                <li>
                  Desplázate y selecciona <strong>Agregar a pantalla de inicio</strong>.
                </li>
                <li>
                  Confirma tocando <strong>Agregar</strong> para usarla como app instalada.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
                <li>
                  En <strong>Android (Chrome o Edge)</strong>, abre el menú de tres puntos en la esquina superior derecha.
                </li>
                <li>
                  Selecciona <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla principal</strong>.
                </li>
                <li>
                  En <strong>PC</strong>, haz clic en el ícono de instalación en la barra de direcciones del navegador.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-2.5 px-4 rounded-xl bg-[#0B1F3A] text-white text-sm font-medium hover:bg-[#112C52] transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#0B1F3A] border border-amber-400/50 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>Sin conexión · Mostrando datos en caché</span>
    </div>
  );
};
