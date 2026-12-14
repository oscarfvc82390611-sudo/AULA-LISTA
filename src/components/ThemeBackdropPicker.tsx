import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Loader2,
  Maximize2,
  Moon,
  Palette,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COLOR_SHOWCASE_THEMES,
  getThemeById,
  type AppThemeId,
  type AppThemeOption,
} from '../constants/themes';
import { AulaListaLogo } from './AulaListaLogo';

interface ThemeGalleryGridProps {
  selectedThemeId: AppThemeId;
  savedThemeId?: AppThemeId;
  onSelectTheme: (id: AppThemeId) => void;
  compact?: boolean;
  themesList?: AppThemeOption[];
  actionMode?: 'preview' | 'apply';
}

export const ThemeGalleryGrid: React.FC<ThemeGalleryGridProps> = ({
  selectedThemeId,
  savedThemeId,
  onSelectTheme,
  compact = false,
  themesList = COLOR_SHOWCASE_THEMES,
  actionMode = 'apply',
}) => {
  const [zoomedTheme, setZoomedTheme] = useState<AppThemeOption | null>(null);

  return (
    <>
      <div
        className={`grid gap-4 ${
          compact
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {themesList.map((theme: AppThemeOption) => {
          const isSelected = theme.id === selectedThemeId;
          const isSaved = savedThemeId ? theme.id === savedThemeId : false;
          const displayImg = theme.previewMockupUrl || theme.imageUrl;

          return (
            <div
              key={theme.id}
              style={
                isSelected
                  ? {
                      borderColor: theme.isDark ? '#D4A745' : theme.accentBg,
                      boxShadow: theme.isDark
                        ? '0 8px 24px -6px rgba(212, 167, 69, 0.35)'
                        : `0 8px 24px -6px ${theme.accentBg}35`,
                    }
                  : undefined
              }
              className={`group text-left rounded-2xl overflow-hidden border-2 transition-all bg-white flex flex-col ${
                isSelected
                  ? 'scale-[1.01]'
                  : 'border-slate-200 hover:border-slate-300 hover:shadow-md'
              }`}
            >
              {/* Crisp 16:9 Photo Mockup Preview */}
              <div className="relative w-full aspect-video overflow-hidden bg-slate-100">
                <button
                  type="button"
                  onClick={() => onSelectTheme(theme.id)}
                  className="block w-full h-full cursor-pointer text-left"
                  aria-label={`Seleccionar Opción ${theme.optionNumber ?? ''} ${theme.name}`}
                >
                  {displayImg ? (
                    <img
                      src={displayImg}
                      alt={theme.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div
                      className="w-full h-full"
                      style={{
                        background: `linear-gradient(135deg, ${theme.sidebarBg} 0%, ${theme.accentBg} 100%)`,
                      }}
                    />
                  )}
                </button>

                <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5">
                  {typeof theme.optionNumber === 'number' && (
                    <span
                      style={{ backgroundColor: theme.sidebarBg }}
                      className="px-2.5 py-1 rounded-lg text-white text-[11px] font-bold shadow-sm border border-white/20"
                    >
                      Opción {theme.optionNumber}
                    </span>
                  )}
                  {theme.isDark && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0B0F16]/90 text-[#F0CE7B] text-[10px] font-bold border border-[#D4A745]/40">
                      <Moon className="w-2.5 h-2.5" />
                      Oscuro
                    </span>
                  )}
                </div>

                <div className="absolute top-2 right-2 flex items-center gap-1.5">
                  {displayImg && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomedTheme(theme);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/95 hover:bg-white text-[#0B1F3A] text-[11px] font-semibold shadow-sm cursor-pointer"
                      title="Ver imagen en pantalla completa"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span className="hidden xl:inline">Ver grande</span>
                    </button>
                  )}
                  {isSelected && (
                    <div
                      style={{
                        backgroundColor: theme.accentBg,
                        color: theme.accentText,
                      }}
                      className="w-6 h-6 rounded-full flex items-center justify-center shadow-md"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </div>
                  )}
                </div>
              </div>

              {/* Label, Live Color Bar & Selection Button */}
              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5 bg-white">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-[#0B1F3A] leading-snug">{theme.name}</p>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{theme.subtitle}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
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

                  <button
                    type="button"
                    onClick={() => onSelectTheme(theme.id)}
                    style={
                      isSelected
                        ? { backgroundColor: theme.accentBg, color: theme.accentText }
                        : undefined
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'shadow-xs'
                        : 'bg-slate-100 text-[#0B1F3A] hover:bg-[#0B1F3A] hover:text-white'
                    }`}
                  >
                    {actionMode === 'preview'
                      ? isSelected
                        ? isSaved
                          ? 'Guardado'
                          : 'Vista previa'
                        : 'Seleccionar'
                      : isSelected
                      ? 'Estilo activo'
                      : 'Aplicar'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Fullscreen Lightbox for Mobile & Desktop Photo Inspection */}
      {zoomedTheme && (zoomedTheme.previewMockupUrl || zoomedTheme.imageUrl) && (
        <div
          className="fixed inset-0 z-[80] bg-[#061325]/92 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedTheme(null)}
        >
          <div
            className="w-full max-w-5xl bg-white rounded-2xl overflow-hidden shadow-2xl border border-white/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{ backgroundColor: zoomedTheme.sidebarBg }}
              className="px-5 py-3.5 text-white flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {zoomedTheme.optionNumber ? `Opción ${zoomedTheme.optionNumber} · ` : ''}
                  {zoomedTheme.name}
                </p>
                <p className="text-xs text-white/75 truncate">{zoomedTheme.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setZoomedTheme(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                aria-label="Cerrar imagen ampliada"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-950">
              <img
                src={zoomedTheme.previewMockupUrl || zoomedTheme.imageUrl || ''}
                alt={zoomedTheme.name}
                referrerPolicy="no-referrer"
                className="w-full max-h-[70vh] object-contain mx-auto"
              />
            </div>
            <div className="px-5 py-3.5 bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>Colores:</span>
                {zoomedTheme.swatches.map((hex, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1 font-mono text-[11px]">
                    <span
                      className="w-4 h-4 rounded-full border border-slate-300"
                      style={{ backgroundColor: hex }}
                    />
                    {hex}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoomedTheme(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Seguir viendo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTheme(zoomedTheme.id);
                    setZoomedTheme(null);
                  }}
                  style={{
                    backgroundColor: zoomedTheme.accentBg,
                    color: zoomedTheme.accentText,
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  Elegir esta opción
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface ThemePickerModalProps {
  open: boolean;
  savedThemeId: AppThemeId;
  previewThemeId: AppThemeId;
  saving?: boolean;
  onPreviewTheme: (id: AppThemeId) => void;
  onSaveTheme: (id: AppThemeId) => Promise<void> | void;
  onCancel: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  open,
  savedThemeId,
  previewThemeId,
  saving = false,
  onPreviewTheme,
  onSaveTheme,
  onCancel,
}) => {
  if (!open) return null;

  const previewTheme = getThemeById(previewThemeId);
  const hasUnsavedChanges = previewThemeId !== savedThemeId;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061325]/65 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-picker-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header — reflects selected sidebar theme live */}
        <div
          style={{ backgroundColor: previewTheme.sidebarBg }}
          className="px-5 sm:px-6 py-4 text-white border-b-2 border-[#C89B3C] flex items-center justify-between gap-4 shrink-0 transition-colors duration-300"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="hidden sm:block shrink-0">
              <AulaListaLogo variant="light" size="sm" />
            </div>
            <div className="w-9 h-9 sm:hidden rounded-xl bg-white/10 text-[#F0CE7B] flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div className="hidden sm:block h-7 w-px bg-white/15 shrink-0" />
            <div className="min-w-0">
              <h2
                id="theme-picker-title"
                className="font-display text-base sm:text-lg font-bold text-white leading-tight truncate"
              >
                Paleta de colores · Personaliza tu AULALISTA
              </h2>
              <p className="text-xs text-white/75 mt-0.5 truncate">
                Toca cualquiera de las 8 combinaciones para probarla al instante y pulsa Guardar estilo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar paleta de colores"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable 8-Option Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F6F8FC]">
          <ThemeGalleryGrid
            selectedThemeId={previewThemeId}
            savedThemeId={savedThemeId}
            onSelectTheme={onPreviewTheme}
            themesList={COLOR_SHOWCASE_THEMES}
            actionMode="preview"
          />
        </div>

        {/* Sticky Windows-Style Save / Cancel Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center -space-x-1 shrink-0">
              {previewTheme.swatches.map((hex, i) => (
                <span
                  key={i}
                  className="w-5 h-5 rounded-full border-2 border-white shadow-xs"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] truncate">
                {previewTheme.optionNumber ? `Opción ${previewTheme.optionNumber}: ` : ''}
                {previewTheme.name}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {hasUnsavedChanges
                  ? 'Vista previa activa · Pulsa Guardar estilo para fijarlo en tu cuenta'
                  : 'Este es tu estilo guardado actualmente en celular y computador'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => onSaveTheme(previewThemeId)}
              disabled={saving}
              style={{
                backgroundColor: previewTheme.accentBg,
                color: previewTheme.accentText,
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-md hover:opacity-95 transition-all cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Guardar estilo</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ThemeShowcasePageProps {
  selectedThemeId: AppThemeId;
  onSelectTheme: (id: AppThemeId) => void;
  onBackToApp: () => void;
}

export const ThemeShowcasePage: React.FC<ThemeShowcasePageProps> = ({
  selectedThemeId,
  onSelectTheme,
  onBackToApp,
}) => {
  const activeTheme = getThemeById(selectedThemeId);

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#0F172A]">
      <header
        style={{ backgroundColor: activeTheme.sidebarBg }}
        className="sticky top-0 z-30 text-white border-b-2 border-[#C89B3C] transition-colors duration-300"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <AulaListaLogo variant="light" size="sm" />
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a AULALISTA</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-6">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D63FF] mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Paleta de colores · 8 combinaciones ejecutivas</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
            Elige el estilo visual de tu espacio docente
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Selecciona cualquiera de las 8 combinaciones para aplicarla al instante en toda la aplicación.
          </p>
        </div>

        <ThemeGalleryGrid
          selectedThemeId={selectedThemeId}
          onSelectTheme={onSelectTheme}
          themesList={COLOR_SHOWCASE_THEMES}
          actionMode="apply"
        />
      </main>
    </div>
  );
};
