import React, { useMemo, useState } from 'react';
import { FolderOpen, Search, Star, Trash2, X } from 'lucide-react';
import { MODULE_METADATA } from '../constants/education';
import {
  deleteMaterialFromLibrary,
  toggleMaterialFavorite,
  updateMaterialInLibrary,
} from '../services/firestoreService';
import type {
  AppSection,
  EducationalMaterial,
  MaterialContent,
  ModuleType,
  UserProfile,
} from '../types';
import { MaterialViewer } from './MaterialViewer';

interface LibraryViewProps {
  profile: UserProfile;
  materials: EducationalMaterial[];
  loading: boolean;
  initialSelected?: EducationalMaterial | null;
  onRefresh: () => Promise<void>;
  onNavigate: (section: AppSection) => void;
  onOpenCalificador?: (qrToken?: string) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  profile,
  materials,
  loading,
  initialSelected = null,
  onRefresh,
  onNavigate,
  onOpenCalificador,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ModuleType>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [selected, setSelected] = useState<EducationalMaterial | null>(initialSelected);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EducationalMaterial | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    materials.forEach((m) => set.add(m.subject));
    return Array.from(set).sort();
  }, [materials]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (subjectFilter !== 'all' && m.subject !== subjectFilter) return false;
      if (onlyFavorites && !m.favorite) return false;
      if (q) {
        const hay = `${m.title} ${m.subject} ${m.topic} ${m.level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, searchQuery, typeFilter, subjectFilter, onlyFavorites]);

  const handleToggleFav = async (mat: EducationalMaterial) => {
    await toggleMaterialFavorite(mat.id, !mat.favorite);
    if (selected?.id === mat.id) {
      setSelected({ ...mat, favorite: !mat.favorite });
    }
    await onRefresh();
  };

  const handleSaveEdit = async (updatedTitle: string, updatedContent: MaterialContent) => {
    if (!selected) return;
    setSaving(true);
    try {
      await updateMaterialInLibrary(selected.id, {
        title: updatedTitle,
        subject: selected.subject,
        topic: selected.topic,
        level: selected.level,
        studentAge: selected.studentAge,
        studentCount: selected.studentCount,
        duration: selected.duration,
        difficulty: selected.difficulty,
        learningObjective: selected.learningObjective,
        extraInstructions: selected.extraInstructions,
        content: updatedContent,
        favorite: selected.favorite,
      });
      setSelected({ ...selected, title: updatedTitle, content: updatedContent });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMaterialFromLibrary(deleteTarget.id);
      if (selected?.id === deleteTarget.id) {
        setSelected(null);
      }
      setDeleteTarget(null);
      await onRefresh();
    } finally {
      setDeleting(false);
    }
  };

  if (selected) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="text-xs font-semibold text-[#1D63FF] hover:underline cursor-pointer"
        >
          ← Volver a Mi Biblioteca
        </button>

        <MaterialViewer
          moduleType={selected.type}
          config={{
            subject: selected.subject,
            topic: selected.topic,
            level: selected.level,
            studentAge: selected.studentAge,
            studentCount: selected.studentCount,
            duration: selected.duration,
            difficulty: selected.difficulty,
            learningObjective: selected.learningObjective,
            extraInstructions: selected.extraInstructions,
          }}
          content={selected.content}
          teacherName={profile.displayName}
          institution={profile.institution}
          materialId={selected.id}
          ownerId={profile.uid}
          isSaved
          isFavorite={selected.favorite}
          saving={saving}
          onSave={handleSaveEdit}
          onToggleFavorite={() => handleToggleFav(selected)}
          onOpenCalificador={onOpenCalificador}
          onClose={() => setSelected(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-[#0891B2] mb-1">Archivo personal encriptado en la nube</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">Mi Biblioteca</h1>
          <p className="text-sm text-slate-600 mt-1">
            Consulta, edita, organiza, exporta a Word/PDF o elimina tus clases, talleres y evaluaciones.
          </p>
        </div>
        <p className="font-mono tabular-nums text-xs text-slate-500">
          {filtered.length} de {materials.length} materiales
        </p>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, asignatura, tema o nivel..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filtrar por asignatura"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            >
              <option value="all">Todas las asignaturas</option>
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`w-full py-2.5 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                onlyFavorites
                  ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-[#DFB75B] text-[#DFB75B]' : ''}`} />
              <span>Favoritos</span>
            </button>
          </div>
        </div>

        {/* Interactive Module Type Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'clase', label: 'Clases' },
              { key: 'taller', label: 'Talleres' },
              { key: 'evaluacion', label: 'Evaluaciones' },
              { key: 'presentacion', label: 'Presentaciones' },
              { key: 'guia', label: 'Guías' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTypeFilter(tab.key)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                typeFilter === tab.key
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-[#F7F9FC] text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Materials List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#F7F9FC] border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
            <FolderOpen className="w-6 h-6" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
            {materials.length === 0
              ? 'Tu biblioteca está lista para tus primeros materiales'
              : 'No se encontraron materiales con esos filtros'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {materials.length === 0
              ? 'Cada clase, taller, evaluación, presentación o guía que generes se guardará automáticamente aquí.'
              : 'Prueba limpiando la búsqueda o seleccionando otra asignatura.'}
          </p>
          {materials.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('clase')}
              className="mt-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer"
            >
              Crear mi primera clase
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
          {filtered.map((mat) => {
            const updatedStr = mat.updatedAt?.toDate
              ? mat.updatedAt.toDate().toLocaleDateString('es-CO', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Reciente';
            return (
              <div
                key={mat.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F7F9FC]/70 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setSelected(mat)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="font-display text-base font-bold text-[#0B1F3A] truncate">
                    {mat.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-[#1D63FF]">
                      {MODULE_METADATA[mat.type].shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{mat.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{mat.level}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{mat.duration}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{updatedStr}</span>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleFav(mat)}
                    className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                      mat.favorite
                        ? 'border-[#C89B3C] bg-amber-50 text-[#C89B3C]'
                        : 'border-slate-200 text-slate-400 hover:text-[#C89B3C]'
                    }`}
                    aria-label="Marcar favorito"
                  >
                    <Star className={`w-4 h-4 ${mat.favorite ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelected(mat)}
                    className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] whitespace-nowrap cursor-pointer"
                  >
                    Abrir / Exportar
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(mat)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 transition-colors cursor-pointer"
                    aria-label="Eliminar material"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#061325]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-3">
              <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                Eliminar material de tu biblioteca
              </h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              ¿Seguro que deseas eliminar <strong>{deleteTarget.title}</strong>? Esta acción no se puede deshacer.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
