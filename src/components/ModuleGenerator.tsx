import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, KeyRound, Layers, Loader2, Minus, Plus, Sparkles } from 'lucide-react';
import {
  DEFAULT_SUBJECTS,
  DIFFICULTY_LEVELS,
  DURATION_PRESETS,
  EDUCATION_LEVELS,
  getNextRenewalDateLabel,
  MODULE_METADATA,
  OTHER_SUBJECT_OPTION,
} from '../constants/education';
import { generateEducationalMaterial } from '../services/aiService';
import { generateSmartTemplateMaterial } from '../services/templateEngine';
import {
  checkAndRenewMonthlyQuota,
  fetchAuthoritativeServerTime,
  incrementUserUsageAndLog,
  saveMaterialToLibrary,
  updateMaterialInLibrary,
  updateUserPreferences,
} from '../services/firestoreService';
import type {
  ActivityConfig,
  AppSection,
  DifficultyLevel,
  EducationalMaterial,
  MaterialContent,
  ModuleType,
  ServerTimeInfo,
  UserProfile,
} from '../types';
import { CustomEvaluationPanel } from './CustomEvaluationPanel';
import { MaterialViewer } from './MaterialViewer';

interface ModuleGeneratorProps {
  moduleType: ModuleType;
  profile: UserProfile;
  serverTime?: ServerTimeInfo | null;
  onProfileRefresh: () => Promise<void>;
  onMaterialSaved: (material: EducationalMaterial) => void;
  onNavigate: (section: AppSection) => void;
  onOpenCalificador?: (qrToken?: string) => void;
}

export const ModuleGenerator: React.FC<ModuleGeneratorProps> = ({
  moduleType,
  profile,
  serverTime,
  onProfileRefresh,
  onMaterialSaved,
  onNavigate,
  onOpenCalificador,
}) => {
  const savedCustomSubjects = (profile.customSubjects || []).filter(
    (s) => s && s !== OTHER_SUBJECT_OPTION && !DEFAULT_SUBJECTS.includes(s)
  );
  const selectableSubjects = Array.from(new Set([...DEFAULT_SUBJECTS, ...savedCustomSubjects]));
  const [selectedSubjectOption, setSelectedSubjectOption] = useState<string>(
    selectableSubjects[0] || 'Matemáticas'
  );
  const [customSubjectInput, setCustomSubjectInput] = useState<string>('');
  const isOtherSelected = selectedSubjectOption === OTHER_SUBJECT_OPTION;

  const [config, setConfig] = useState<ActivityConfig>({
    subject: selectableSubjects[0] || 'Matemáticas',
    topic: '',
    level: profile.defaultLevel || 'Secundaria',
    studentAge: '13 - 15 años',
    studentCount: 30,
    duration: '60 minutos',
    difficulty: 'Intermedia',
    learningObjective: '',
    extraInstructions: '',
  });

  const [studentCountText, setStudentCountText] = useState('30');
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);

  const applyStudentCount = (rawValue: number) => {
    const clamped = Math.max(1, Math.min(500, Math.round(rawValue)));
    setConfig((prev) => ({ ...prev, studentCount: clamped }));
    setStudentCountText(String(clamped));
  };

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedContent, setGeneratedContent] = useState<MaterialContent | null>(null);
  const [savedMaterial, setSavedMaterial] = useState<EducationalMaterial | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [evaluationMode, setEvaluationMode] = useState<'ai' | 'custom'>('ai');

  const meta = MODULE_METADATA[moduleType];
  const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - profile.aiUsedCount);
  const isRevoked = profile.licenseStatus === 'revoked';

  const handleAddCustomSubject = async () => {
    const clean = newSubjectInput.trim().slice(0, 60);
    if (!clean || clean.toLowerCase() === OTHER_SUBJECT_OPTION.toLowerCase()) return;
    setAddingSubject(true);
    try {
      const updated = Array.from(new Set([...(profile.customSubjects || []), clean])).slice(0, 30);
      await updateUserPreferences(profile.uid, {
        displayName: profile.displayName,
        institution: profile.institution,
        defaultLevel: profile.defaultLevel,
        customSubjects: updated,
      });
      await onProfileRefresh();
      setSelectedSubjectOption(clean);
      setCustomSubjectInput('');
      setConfig((prev) => ({ ...prev, subject: clean }));
      setNewSubjectInput('');
      setShowAddSubject(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la especialidad.');
    } finally {
      setAddingSubject(false);
    }
  };

  const prepareValidatedConfig = (): { effectiveConfig: ActivityConfig; effectiveSubject: string } | null => {
    const effectiveSubject = (
      isOtherSelected ? customSubjectInput.trim() : selectedSubjectOption.trim()
    ).slice(0, 100);

    if (isOtherSelected && !effectiveSubject) {
      setError('Escribe el nombre de la asignatura, oficio, programa o especialidad antes de generar.');
      return null;
    }

    if (!config.topic.trim()) {
      setError('Escribe el tema que deseas enseñar para generar el recurso.');
      return null;
    }

    const parsedCount = parseInt(studentCountText, 10);
    const finalCount = Number.isNaN(parsedCount)
      ? config.studentCount
      : Math.max(1, Math.min(500, parsedCount));
    const effectiveConfig: ActivityConfig = {
      ...config,
      subject: effectiveSubject,
      studentCount: finalCount,
    };
    setConfig(effectiveConfig);
    setStudentCountText(String(finalCount));
    return { effectiveConfig, effectiveSubject };
  };

  const persistCustomSubjectIfNeeded = async (activeProfile: UserProfile, effectiveSubject: string) => {
    const cleanForProfile = effectiveSubject.slice(0, 60);
    if (
      isOtherSelected &&
      cleanForProfile &&
      !DEFAULT_SUBJECTS.includes(cleanForProfile) &&
      !(activeProfile.customSubjects || []).includes(cleanForProfile)
    ) {
      try {
        const updatedCustom = Array.from(
          new Set([...(activeProfile.customSubjects || []), cleanForProfile])
        ).slice(0, 30);
        await updateUserPreferences(activeProfile.uid, {
          displayName: activeProfile.displayName,
          institution: activeProfile.institution,
          defaultLevel: activeProfile.defaultLevel,
          customSubjects: updatedCustom,
        });
      } catch {
        // Never block generation if custom subject list update fails
      }
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveNotice(null);

    if (isRevoked) {
      setError('Tu licencia se encuentra suspendida. Contacta a soporte comercial al 310 570 5568.');
      return;
    }

    let activeProfile = profile;
    const nextRenewalLabel =
      serverTime?.nextRenewalLabel || getNextRenewalDateLabel(serverTime?.currentCycleKey || profile.usageCycleKey);

    if (remainingQuota <= 0 && profile.licenseStatus === 'lifetime') {
      const freshTime = await fetchAuthoritativeServerTime(true);
      if (profile.usageCycleKey !== freshTime.currentCycleKey) {
        activeProfile = await checkAndRenewMonthlyQuota(profile, freshTime.currentCycleKey);
        await onProfileRefresh();
      }
    }

    const activeTotal = activeProfile.aiMonthlyLimit + activeProfile.aiBonusCredits;
    const activeRemaining = Math.max(0, activeTotal - activeProfile.aiUsedCount);

    if (activeRemaining <= 0) {
      setError(
        activeProfile.licenseStatus === 'lifetime'
          ? `Has utilizado tus ${activeTotal} créditos IA de este mes. Tu cupo de ${activeProfile.aiMonthlyLimit} créditos se renovará automáticamente el ${nextRenewalLabel} sin pagos adicionales. Mientras tanto, puedes seguir creando con Plantilla Inteligente (0 créditos).`
          : 'Has agotado tus generaciones IA de prueba gratuita. Activa una Licencia Vitalicia Personal o usa el modo Plantilla Inteligente (0 créditos).'
      );
      return;
    }

    const prepared = prepareValidatedConfig();
    if (!prepared) return;
    const { effectiveConfig, effectiveSubject } = prepared;

    setGenerating(true);
    setSavedMaterial(null);
    try {
      await persistCustomSubjectIfNeeded(activeProfile, effectiveSubject);

      const content = await generateEducationalMaterial(moduleType, effectiveConfig);
      setGeneratedContent(content);

      // Record usage + auto-save directly into the teacher's private library
      await incrementUserUsageAndLog(activeProfile, moduleType, effectiveConfig.subject, effectiveConfig.level);
      const saved = await saveMaterialToLibrary(activeProfile.uid, moduleType, effectiveConfig, content);
      setSavedMaterial(saved);
      onMaterialSaved(saved);
      setSaveNotice('Material generado con IA y guardado automáticamente en Mi Biblioteca.');
      await onProfileRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ocurrió un error al generar el material educativo.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateTemplate = async () => {
    setError(null);
    setSaveNotice(null);

    if (isRevoked) {
      setError('Tu licencia se encuentra suspendida. Contacta a soporte comercial al 310 570 5568.');
      return;
    }

    const prepared = prepareValidatedConfig();
    if (!prepared) return;
    const { effectiveConfig, effectiveSubject } = prepared;

    setGenerating(true);
    setSavedMaterial(null);
    try {
      await persistCustomSubjectIfNeeded(profile, effectiveSubject);

      const content = generateSmartTemplateMaterial(moduleType, effectiveConfig);
      setGeneratedContent(content);

      // Save directly to Mi Biblioteca with 0 AI credits consumed
      const saved = await saveMaterialToLibrary(profile.uid, moduleType, effectiveConfig, content);
      setSavedMaterial(saved);
      onMaterialSaved(saved);
      setSaveNotice(
        'Plantilla Inteligente creada al instante (0 créditos IA) y guardada en Mi Biblioteca. Puedes editarla y exportarla a Word o PDF.'
      );
      await onProfileRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No fue posible guardar la plantilla en tu biblioteca.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdited = async (updatedTitle: string, updatedContent: MaterialContent) => {
    setSaving(true);
    setSaveNotice(null);
    try {
      if (savedMaterial) {
        await updateMaterialInLibrary(savedMaterial.id, {
          title: updatedTitle,
          subject: config.subject,
          topic: config.topic,
          level: config.level,
          studentAge: config.studentAge,
          studentCount: config.studentCount,
          duration: config.duration,
          difficulty: config.difficulty,
          learningObjective: config.learningObjective,
          extraInstructions: config.extraInstructions,
          content: updatedContent,
          favorite: savedMaterial.favorite,
        });
        const updatedRecord: EducationalMaterial = {
          ...savedMaterial,
          title: updatedTitle,
          content: updatedContent,
        };
        setSavedMaterial(updatedRecord);
        setGeneratedContent(updatedContent);
        onMaterialSaved(updatedRecord);
        setSaveNotice('Cambios actualizados en Mi Biblioteca.');
      } else {
        const created = await saveMaterialToLibrary(profile.uid, moduleType, config, updatedContent);
        setSavedMaterial(created);
        setGeneratedContent(updatedContent);
        onMaterialSaved(created);
        setSaveNotice('Material guardado en Mi Biblioteca.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-[#0891B2] mb-1">Generador pedagógico con IA</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">{meta.label}</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{meta.description}</p>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <p className="text-xs text-slate-500">Generaciones disponibles</p>
          <p className="font-mono tabular-nums text-lg font-bold text-[#0B1F3A]">
            {remainingQuota} <span className="text-xs font-normal text-slate-500">/ {totalQuota}</span>
          </p>
        </div>
      </div>

      {/* Quota Warning if low */}
      {remainingQuota === 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Alcanzaste tus créditos IA de este ciclo — puedes seguir trabajando sin costo
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                {profile.licenseStatus === 'lifetime'
                  ? `Tus ${profile.aiMonthlyLimit} créditos IA se renuevan gratis el ${
                      serverTime?.nextRenewalLabel ||
                      getNextRenewalDateLabel(serverTime?.currentCycleKey || profile.usageCycleKey)
                    }. Mientras tanto, usa "Plantilla Inteligente (0 créditos)" abajo de forma ilimitada y exporta a Word o PDF.`
                  : 'Usa "Plantilla Inteligente (0 créditos)" de forma ilimitada o activa tu Licencia Vitalicia Personal para desbloquear créditos IA mensuales.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('perfil')}
            className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] whitespace-nowrap cursor-pointer"
          >
            {profile.licenseStatus === 'lifetime' ? 'Ver mi cupo' : 'Activar código ahora'}
          </button>
        </div>
      )}

      {/* Evaluation Mode Switcher: AI Generator vs Custom Teacher Questions (Photo or Word/PDF) */}
      {moduleType === 'evaluacion' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setEvaluationMode('ai');
              setError(null);
            }}
            className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              evaluationMode === 'ai'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm'
                : 'bg-white text-[#0B1F3A] border-slate-200 hover:border-[#1D63FF]'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                evaluationMode === 'ai' ? 'bg-white/15 text-white' : 'bg-blue-50 text-[#1D63FF]'
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold">Generar evaluación con IA</p>
              <p
                className={`text-xs mt-0.5 ${
                  evaluationMode === 'ai' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Escribe un tema y AULALISTA crea todas las preguntas
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEvaluationMode('custom');
              setError(null);
            }}
            className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              evaluationMode === 'custom'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm'
                : 'bg-white text-[#0B1F3A] border-slate-200 hover:border-[#1D63FF]'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                evaluationMode === 'custom' ? 'bg-emerald-400/20 text-emerald-200' : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              <FileUp className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold">Preguntas personalizadas</p>
              <p
                className={`text-xs mt-0.5 ${
                  evaluationMode === 'custom' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Sube foto(s) o archivo Word (.docx) / PDF con tus preguntas
              </p>
            </div>
          </button>
        </div>
      )}

      {/* Custom Teacher Questions Panel (Evaluation Only) */}
      {moduleType === 'evaluacion' && evaluationMode === 'custom' ? (
        <>
          <CustomEvaluationPanel
            profile={profile}
            serverTime={serverTime}
            selectableSubjects={selectableSubjects}
            selectedSubjectOption={selectedSubjectOption}
            customSubjectInput={customSubjectInput}
            isOtherSelected={isOtherSelected}
            onSelectSubjectOption={(next) => {
              setSelectedSubjectOption(next);
              if (next === OTHER_SUBJECT_OPTION) {
                setConfig((prev) => ({ ...prev, subject: customSubjectInput.trim() }));
              } else {
                setConfig((prev) => ({ ...prev, subject: next }));
              }
            }}
            onChangeCustomSubjectInput={(val) => {
              setCustomSubjectInput(val);
              setConfig((prev) => ({ ...prev, subject: val.trim() }));
            }}
            config={config}
            onUpdateConfig={setConfig}
            persistCustomSubjectIfNeeded={persistCustomSubjectIfNeeded}
            onProfileRefresh={onProfileRefresh}
            onEvaluationReady={({ content, saved, notice }) => {
              setGeneratedContent(content);
              setSavedMaterial(saved);
              onMaterialSaved(saved);
              setSaveNotice(notice);
            }}
          />
          {saveNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}
        </>
      ) : (
        /* Configuration Form */
        <form
          onSubmit={handleGenerate}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
        >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Subject / Specialty */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="subject-select" className="text-xs font-semibold text-[#0B1F3A]">
                Asignatura o especialidad
              </label>
              <button
                type="button"
                onClick={() => setShowAddSubject((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D63FF] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Guardar especialidad</span>
              </button>
            </div>
            <select
              id="subject-select"
              value={selectedSubjectOption}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedSubjectOption(next);
                if (next === OTHER_SUBJECT_OPTION) {
                  setConfig((prev) => ({ ...prev, subject: customSubjectInput.trim() }));
                } else {
                  setConfig((prev) => ({ ...prev, subject: next }));
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            >
              {selectableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value={OTHER_SUBJECT_OPTION}>{OTHER_SUBJECT_OPTION}</option>
            </select>

            {isOtherSelected && (
              <div className="mt-2.5 space-y-1">
                <label
                  htmlFor="custom-subject-input"
                  className="block text-[11px] font-semibold text-[#0B1F3A]"
                >
                  Nombre de la asignatura, oficio o especialidad *
                </label>
                <input
                  id="custom-subject-input"
                  type="text"
                  required
                  maxLength={100}
                  value={customSubjectInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomSubjectInput(val);
                    setConfig((prev) => ({ ...prev, subject: val.trim() }));
                  }}
                  placeholder="Ej: Soldadura Industrial, Enfermería Auxiliar, Gastronomía, Derecho..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#1D63FF] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
                />
                <p className="text-[11px] text-slate-500">
                  Se usará como contexto en todo el recurso y en los documentos Word y PDF exportados.
                </p>
              </div>
            )}

            {!isOtherSelected && savedCustomSubjects.includes(selectedSubjectOption) && (
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                <span>Especialidad personalizada guardada</span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomSubjectInput(selectedSubjectOption);
                    setSelectedSubjectOption(OTHER_SUBJECT_OPTION);
                    setConfig((prev) => ({ ...prev, subject: selectedSubjectOption }));
                  }}
                  className="font-medium text-[#1D63FF] hover:underline cursor-pointer"
                >
                  Editar nombre
                </button>
              </div>
            )}

            {showAddSubject && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder="Ej: Robótica, Mecánica Automotriz, Balística..."
                  maxLength={60}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
                />
                <button
                  type="button"
                  disabled={addingSubject || !newSubjectInput.trim()}
                  onClick={handleAddCustomSubject}
                  className="px-3 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-medium hover:bg-[#112C52] disabled:opacity-50 cursor-pointer"
                >
                  {addingSubject ? '...' : 'Agregar'}
                </button>
              </div>
            )}
          </div>

          {/* Topic */}
          <div className="md:col-span-1 lg:col-span-2">
            <label htmlFor="topic-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Tema específico *
            </label>
            <input
              id="topic-input"
              type="text"
              required
              maxLength={200}
              value={config.topic}
              onChange={(e) => setConfig((prev) => ({ ...prev, topic: e.target.value }))}
              placeholder="Ej: Sistema de frenos hidráulicos, Cadena de custodia, Ecuaciones lineales, Contabilidad básica..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          {/* Education Level */}
          <div>
            <label htmlFor="level-select" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Nivel educativo
            </label>
            <select
              id="level-select"
              value={config.level}
              onChange={(e) => setConfig((prev) => ({ ...prev, level: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            >
              {EDUCATION_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          {/* Student Age */}
          <div>
            <label htmlFor="age-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Edad de estudiantes
            </label>
            <input
              id="age-input"
              type="text"
              maxLength={40}
              value={config.studentAge}
              onChange={(e) => setConfig((prev) => ({ ...prev, studentAge: e.target.value }))}
              placeholder="Ej: 10 - 12 años / Adultos"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          {/* Student Count (1 to 500, mobile-friendly stepper + presets) */}
          <div>
            <label htmlFor="count-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Cantidad de estudiantes (1 a 500)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyStudentCount(config.studentCount - 1)}
                disabled={config.studentCount <= 1}
                className="w-10 h-10 rounded-xl bg-[#F7F9FC] border border-slate-300 flex items-center justify-center text-[#0B1F3A] hover:bg-slate-100 disabled:opacity-40 shrink-0 cursor-pointer"
                aria-label="Disminuir cantidad de estudiantes"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="count-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={studentCountText}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
                  setStudentCountText(digitsOnly);
                  const n = parseInt(digitsOnly, 10);
                  if (!Number.isNaN(n) && n >= 1) {
                    setConfig((prev) => ({
                      ...prev,
                      studentCount: Math.min(500, n),
                    }));
                  }
                }}
                onBlur={() => {
                  const n = parseInt(studentCountText, 10);
                  applyStudentCount(Number.isNaN(n) || n < 1 ? 1 : n);
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-center font-mono tabular-nums text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
              <button
                type="button"
                onClick={() => applyStudentCount(config.studentCount + 1)}
                disabled={config.studentCount >= 500}
                className="w-10 h-10 rounded-xl bg-[#F7F9FC] border border-slate-300 flex items-center justify-center text-[#0B1F3A] hover:bg-slate-100 disabled:opacity-40 shrink-0 cursor-pointer"
                aria-label="Aumentar cantidad de estudiantes"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-1 flex-wrap">
              {[1, 5, 10, 20, 30, 40].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyStudentCount(preset)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-medium border transition-colors cursor-pointer ${
                    config.studentCount === preset
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#1D63FF] hover:text-[#1D63FF]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Duration */}
          <div>
            <label htmlFor="duration-select" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Duración estimada
            </label>
            <select
              id="duration-select"
              value={config.duration}
              onChange={(e) => setConfig((prev) => ({ ...prev, duration: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            >
              {DURATION_PRESETS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Difficulty */}
          <div className="md:col-span-2">
            <span className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">Dificultad</span>
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#F7F9FC] border border-slate-200 rounded-xl">
              {DIFFICULTY_LEVELS.map((diff: DifficultyLevel) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, difficulty: diff }))}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    config.difficulty === diff
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Learning Objective & Extra Instructions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="objective-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Objetivo de aprendizaje
            </label>
            <textarea
              id="objective-input"
              rows={2}
              maxLength={600}
              value={config.learningObjective}
              onChange={(e) => setConfig((prev) => ({ ...prev, learningObjective: e.target.value }))}
              placeholder="Ej: Al finalizar, el estudiante resolverá problemas cotidianos aplicando los conceptos clave."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>

          <div>
            <label htmlFor="extra-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
              Instrucciones adicionales (opcional)
            </label>
            <textarea
              id="extra-input"
              rows={2}
              maxLength={1000}
              value={config.extraInstructions}
              onChange={(e) => setConfig((prev) => ({ ...prev, extraInstructions: e.target.value }))}
              placeholder="Ej: Incluir ejemplos del contexto colombiano, trabajo en parejas o enfoque inclusivo."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
            {!isRevoked && config.topic.trim().length > 0 && (
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateTemplate()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-red-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#0891B2]" />
                <span>Usar Plantilla Inteligente (0 créditos)</span>
              </button>
            )}
          </div>
        )}

        {saveNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveNotice}</span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-3 border-t border-slate-200">
          <p className="text-xs text-slate-500 max-w-md">
            Elige <strong className="text-[#0B1F3A]">Generar con IA</strong> (1 crédito) para redacción avanzada o{' '}
            <strong className="text-[#0B1F3A]">Plantilla Inteligente</strong> (0 créditos, ilimitada) lista para editar y exportar a Word o PDF.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={generating || isRevoked}
              onClick={() => void handleGenerateTemplate()}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-sm font-semibold hover:bg-slate-50 hover:border-[#0891B2] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-4 h-4 text-[#0891B2]" />
              <span>Plantilla Inteligente (0 créditos)</span>
            </button>
            <button
              type="submit"
              disabled={generating || remainingQuota <= 0 || isRevoked}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generando material...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{meta.actionLabel} (1 crédito IA)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
      )}

      {/* Generated Material Preview */}
      {generatedContent && (
        <MaterialViewer
          moduleType={moduleType}
          config={config}
          content={generatedContent}
          teacherName={profile.displayName}
          institution={profile.institution}
          materialId={savedMaterial?.id}
          ownerId={profile.uid}
          isSaved={Boolean(savedMaterial)}
          isFavorite={savedMaterial?.favorite ?? false}
          saving={saving}
          onSave={handleSaveEdited}
          onOpenCalificador={onOpenCalificador}
        />
      )}
    </div>
  );
};
