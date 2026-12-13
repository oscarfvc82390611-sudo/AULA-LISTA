import React from 'react';
import { Check, Palette, X } from 'lucide-react';
import { APP_THEMES, type AppThemeId, type AppThemeOption } from '../constants/themes';

interface ThemeGalleryGridProps {
  selectedThemeId: AppThemeId;
  onSelectTheme: (id: AppThemeId) => void;
  compact?: boolean;
}

export const ThemeGalleryGrid: React.FC<ThemeGalleryGridProps> = ({
  selectedThemeId,
  onSelectTheme,
  compact = false,
}) => {
  return (
    <div
      className={`grid gap-3.5 ${
        compact
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      }`}
    >
      {APP_THEMES.map((theme: AppThemeOption) => {
        const isSelected = theme.id === selectedThemeId;
        return (
          <button
            key={theme.id}
            type="button"
            onClick={() => onSelectTheme(theme.id)}
            className={`group text-left rounded-2xl overflow-hidden border transition-all cursor-pointer bg-white flex flex-col ${
              isSelected
                ? 'border-[#1D63FF] ring-2 ring-[#1D63FF]/25 shadow-md'
                : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
            }`}
          >
            {/* Real Photo Preview + Mini App Chrome Simulation */}
            <div className={`relative w-full overflow-hidden ${compact ? 'h-24' : 'h-36'}`}>
              {theme.imageUrl ? (
                <img
                  src={theme.imageUrl}
                  alt={theme.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#F7F9FC] via-white to-[#E6EEF8]" />
              )}

              {/* Simulated Mini Sidebar + Header Accent Preview */}
              <div
                className="absolute inset-y-0 left-0 w-7 flex flex-col items-center py-2 gap-1.5 border-r border-white/15"
                style={{ backgroundColor: theme.sidebarBg }}
              >
                <span
                  className="w-3.5 h-3.5 rounded-md"
                  style={{ backgroundColor: theme.goldText }}
                />
                <span
                  className="w-3.5 h-1.5 rounded-sm"
                  style={{ backgroundColor: theme.accentBg }}
                />
                <span className="w-3.5 h-1 rounded-sm bg-white/30" />
                <span className="w-3.5 h-1 rounded-sm bg-white/25" />
              </div>

              {/* Mini Frosted Card Overlay inside Preview */}
              <div className="absolute right-2.5 bottom-2.5 left-9 bg-white/90 backdrop-blur-xs rounded-lg p-1.5 shadow-xs border border-white/60">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="h-1.5 w-12 rounded-full"
                    style={{ backgroundColor: theme.sidebarBg }}
                  />
                  <span
                    className="h-2.5 w-7 rounded-sm"
                    style={{ backgroundColor: theme.accentBg }}
                  />
                </div>
                <div className="mt-1 h-1 w-16 rounded-full bg-slate-300" />
              </div>

              {isSelected && (
                <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#1D63FF] text-white flex items-center justify-center shadow">
                  <Check className="w-3.5 h-3.5" />
                </div>
              )}
            </div>

            {/* Label & Color Swatches */}
            <div className="p-3 flex-1 flex flex-col justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0B1F3A] leading-snug">{theme.name}</p>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{theme.subtitle}</p>
              </div>
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-1.5">
                  {theme.swatches.map((hex, idx) => (
                    <span
                      key={`${theme.id}-${idx}`}
                      className="w-4 h-4 rounded-full border border-slate-300 shadow-2xs"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    isSelected ? 'text-[#1D63FF]' : 'text-slate-400 group-hover:text-[#0B1F3A]'
                  }`}
                >
                  {isSelected ? 'Activo' : 'Probar'}
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};

interface ThemePickerModalProps {
  open: boolean;
  selectedThemeId: AppThemeId;
  onSelectTheme: (id: AppThemeId) => void;
  onClose: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  open,
  selectedThemeId,
  onSelectTheme,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061325]/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-picker-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-[#DFB75B] flex items-center justify-center">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 id="theme-picker-title" className="font-display text-base sm:text-lg font-bold text-[#0B1F3A]">
                Estilos visuales y fondos de AULALISTA
              </h2>
              <p className="text-xs text-slate-500">
                Toca cualquier foto para ver en vivo cómo queda la aplicación con cada fondo y paleta de colores.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Cerrar selector de fondos"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <ThemeGalleryGrid
            selectedThemeId={selectedThemeId}
            onSelectTheme={onSelectTheme}
          />
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132E54] cursor-pointer"
            >
              Listo, dejar este estilo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
