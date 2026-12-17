import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DURATION_PRESETS,
  EDUCATION_LEVELS,
  getNextRenewalDateLabel,
  OTHER_SUBJECT_OPTION,
} from '../constants/education';
import { generateCustomEvaluationFromInput } from '../services/aiService';
import {
  compressQuestionPhoto,
  MAX_CUSTOM_PHOTOS,
  prepareCustomQuestionFile,
  type PreparedQuestionFile,
  type PreparedQuestionPhoto,
} from '../services/customQuestionImportService';
import {
  checkAndRenewMonthlyQuota,
  fetchAuthoritativeServerTime,
  incrementUserUsageAndLog,
  saveMaterialToLibrary,
} from '../services/firestoreService';
import type {
  ActivityConfig,
  EducationalMaterial,
  EvaluationContent,
  ServerTimeInfo,
  UserProfile,
} from '../types';

interface CustomEvaluationPanelProps {
  profile: UserProfile;
  serverTime?: ServerTimeInfo | null;
  selectableSubjects: string[];
  selectedSubjectOption: string;
  customSubjectInput: string;
  isOtherSelected: boolean;
  onSelectSubjectOption: (next: string) => void;
  onChangeCustomSubjectInput: (next: string) => void;
  config: ActivityConfig;
  onUpdateConfig: (updater: (prev: ActivityConfig) => ActivityConfig) => void;
  persistCustomSubjectIfNeeded: (activeProfile: UserProfile, effectiveSubject: string) => Promise<void>;
  onProfileRefresh: () => Promise<void>;
  onEvaluationReady: (params: {
    content: EvaluationContent;
    saved: EducationalMaterial;
    effectiveConfig: ActivityConfig;
    notice: string;
  }) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CustomEvaluationPanel: React.FC<CustomEvaluationPanelProps> = ({
  profile,
  serverTime,
  selectableSubjects,
  selectedSubjectOption,
  customSubjectInput,
  isOtherSelected,
  onSelectSubjectOption,
  onChangeCustomSubjectInput,
  config,
  onUpdateConfig,
  persistCustomSubjectIfNeeded,
  onProfileRefresh,
  onEvaluationReady,
}) => {
  const [fidelityMode, setFidelityMode] = useState<'exact' | 'polish'>('exact');
  const [photos, setPhotos] = useState<PreparedQuestionPhoto[]>([]);
  const [attachedFile, setAttachedFile] = useState<PreparedQuestionFile | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [showFilePreview, setShowFilePreview] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [processingUpload, setProcessingUpload] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - profile.aiUsedCount);
  const isRevoked = profile.licenseStatus === 'revoked';

  const handlePhotoFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const availableSlots = MAX_CUSTOM_PHOTOS - photos.length;
    if (availableSlots <= 0) {
      setError(`Ya alcanzaste el máximo de ${MAX_CUSTOM_PHOTOS} fotos por evaluación.`);
      return;
    }

    const filesToRead = Array.from(fileList).slice(0, availableSlots);
    setProcessingUpload(true);
    try {
      const quality = photos.length + filesToRead.length >= 4 ? 0.68 : 0.76;
      const prepared: PreparedQuestionPhoto[] = [];
      for (const file of filesToRead) {
        const photo = await compressQuestionPhoto(file, 1400, quality);
        prepared.push(photo);
      }
      setPhotos((prev) => [...prev, ...prepared].slice(0, MAX_CUSTOM_PHOTOS));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron procesar las fotos seleccionadas.');
    } finally {
      setProcessingUpload(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleDocumentSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const file = fileList[0];
    setProcessingUpload(true);
    try {
      const prepared = await prepareCustomQuestionFile(file);
      setAttachedFile(prepared);
      setShowFilePreview(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo seleccionado.');
    } finally {
      setProcessingUpload(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removePhoto = (photoId: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const hasAnyInput =
    photos.length > 0 || Boolean(attachedFile) || pastedText.trim().length >= 5;

  const handleOrganizeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isRevoked) {
      setError('Tu licencia se encuentra suspendida. Contacta a soporte comercial al 310 570 5568.');
      return;
    }

    const effectiveSubject = (
      isOtherSelected ? customSubjectInput.trim() : selectedSubjectOption.trim()
    ).slice(0, 100);

    if (isOtherSelected && !effectiveSubject) {
      setError('Escribe el nombre de la asignatura o especialidad antes de continuar.');
      return;
    }

    if (!hasAnyInput) {
      setError(
        'Sube al menos una foto de tus preguntas, un archivo (Word .docx, PDF o TXT), o pega tus preguntas en el cuadro de texto.'
      );
      return;
    }

    let activeProfile = profile;
    const nextRenewalLabel =
      serverTime?.nextRenewalLabel ||
      getNextRenewalDateLabel(serverTime?.currentCycleKey || profile.usageCycleKey);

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
          ? `Has utilizado tus ${activeTotal} créditos IA de este mes. Tu cupo de ${activeProfile.aiMonthlyLimit} créditos se renovará automáticamente el ${nextRenewalLabel}.`
          : 'Has agotado tus generaciones IA de prueba gratuita. Activa una Licencia Vitalicia Personal para continuar.'
      );
      return;
    }

    setOrganizing(true);
    try {
      await persistCustomSubjectIfNeeded(activeProfile, effectiveSubject);

      const combinedTextParts: string[] = [];
      if (attachedFile?.extractedText) {
        combinedTextParts.push(attachedFile.extractedText);
      }
      if (pastedText.trim()) {
        combinedTextParts.push(pastedText.trim());
      }
      const combinedRawText = combinedTextParts.join('\n\n').slice(0, 30_000);

      const result = await generateCustomEvaluationFromInput({
        subject: effectiveSubject,
        topic: config.topic.trim(),
        level: config.level,
        duration: config.duration,
        fidelityMode,
        rawText: combinedRawText || undefined,
        sourceFileName: attachedFile?.fileName || undefined,
        sheetImages: photos.map((p) => ({ base64: p.base64, mime: p.mime })),
        pdfDocument:
          attachedFile?.kind === 'pdf' && attachedFile.pdfBase64
            ? {
                base64: attachedFile.pdfBase64,
                mime: 'application/pdf',
                fileName: attachedFile.fileName,
              }
            : null,
      });

      const resolvedTopic = (config.topic.trim() || result.detectedTopic || result.content.title)
        .trim()
        .slice(0, 200);

      const effectiveConfig: ActivityConfig = {
        ...config,
        subject: effectiveSubject,
        topic: resolvedTopic || `Evaluación personalizada de ${effectiveSubject}`,
      };
      onUpdateConfig(() => effectiveConfig);

      await incrementUserUsageAndLog(
        activeProfile,
        'evaluacion',
        effectiveConfig.subject,
        effectiveConfig.level
      );
      const saved = await saveMaterialToLibrary(
        activeProfile.uid,
        'evaluacion',
        effectiveConfig,
        result.content
      );

      onEvaluationReady({
        content: result.content,
        saved,
        effectiveConfig,
        notice: `Se organizaron ${result.detectedCount} pregunta(s) personalizada(s) respetando tu nivel y la evaluación quedó guardada en Mi Biblioteca (lista para Word/PDF con QR o WhatsApp).`,
      });
      await onProfileRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No fue posible organizar tus preguntas personalizadas. Intenta nuevamente.'
      );
    } finally {
      setOrganizing(false);
    }
  };

  return (
    <form
      onSubmit={handleOrganizeSubmit}
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-6"
    >
      {/* Intro banner */}
      <div className="p-4 rounded-xl bg-[#F0F7FF] border border-blue-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1D63FF] mt-0.5 shrink-0" />
        <div className="space-y-1">
          <p className="text-sm font-bold text-[#0B1F3A]">
            Tus propias preguntas, organizadas al instante (de 1 hasta 40 preguntas)
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sube fotos de tu hoja escrita a mano o impresa, o sube directamente tu archivo de{' '}
            <strong className="text-[#0B1F3A]">Word (.docx)</strong>,{' '}
            <strong className="text-[#0B1F3A]">PDF</strong> o{' '}
            <strong className="text-[#0B1F3A]">Texto</strong>. AULALISTA las organiza respetando tu
            nivel, crea la clave de respuestas y la deja lista para imprimir con QR, enviar por
            WhatsApp o calificar con IA.
          </p>
        </div>
      </div>

      {/* Basic Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label htmlFor="custom-subject-select" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
            Asignatura o especialidad
          </label>
          <select
            id="custom-subject-select"
            value={selectedSubjectOption}
            onChange={(e) => onSelectSubjectOption(e.target.value)}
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
            <input
              type="text"
              required
              maxLength={100}
              value={customSubjectInput}
              onChange={(e) => onChangeCustomSubjectInput(e.target.value)}
              placeholder="Escribe la especialidad..."
              className="mt-2 w-full px-3.5 py-2 rounded-xl bg-white border border-[#1D63FF] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
          )}
        </div>

        <div className="lg:col-span-1">
          <label htmlFor="custom-topic-input" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
            Título o tema (opcional)
          </label>
          <input
            id="custom-topic-input"
            type="text"
            maxLength={200}
            value={config.topic}
            onChange={(e) => onUpdateConfig((prev) => ({ ...prev, topic: e.target.value }))}
            placeholder="Auto-detectar o escribe un título..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
          />
        </div>

        <div>
          <label htmlFor="custom-level-select" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
            Nivel educativo
          </label>
          <select
            id="custom-level-select"
            value={config.level}
            onChange={(e) => onUpdateConfig((prev) => ({ ...prev, level: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
          >
            {EDUCATION_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="custom-duration-select" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
            Duración estimada
          </label>
          <select
            id="custom-duration-select"
            value={config.duration}
            onChange={(e) => onUpdateConfig((prev) => ({ ...prev, duration: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
          >
            {DURATION_PRESETS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Fidelity Mode */}
      <div>
        <p className="text-xs font-semibold text-[#0B1F3A] mb-2">
          ¿Cómo deseas que AULALISTA trate tus preguntas?
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setFidelityMode('exact')}
            className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
              fidelityMode === 'exact'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm'
                : 'bg-[#F7F9FC] text-[#0B1F3A] border-slate-200 hover:border-slate-400'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Respetar exactamente mis preguntas</span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                  fidelityMode === 'exact'
                    ? 'bg-emerald-400/20 text-emerald-200'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                Recomendado
              </span>
            </div>
            <p
              className={`text-[11px] mt-1 ${
                fidelityMode === 'exact' ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              Mantiene tus palabras, tus opciones y tu nivel exacto sin volverlas más avanzadas.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFidelityMode('polish')}
            className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
              fidelityMode === 'polish'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm'
                : 'bg-[#F7F9FC] text-[#0B1F3A] border-slate-200 hover:border-slate-400'
            }`}
          >
            <span className="text-xs font-bold block">Mejorar redacción manteniendo mi nivel</span>
            <p
              className={`text-[11px] mt-1 ${
                fidelityMode === 'polish' ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              Corrige ortografía y deja el texto más claro y presentable sin subir la dificultad.
            </p>
          </button>
        </div>
      </div>

      {/* Two Upload Options: Photos OR File (Word/PDF/TXT) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Option 1: Photos */}
        <div className="p-4 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-[#1D63FF] flex items-center justify-center shrink-0">
                <Camera className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#0B1F3A]">Opción 1: Subir fotos</p>
                <p className="text-[11px] text-slate-500">
                  Hojas escritas a mano o impresas (hasta {MAX_CUSTOM_PHOTOS} fotos)
                </p>
              </div>
            </div>
            {photos.length > 0 && (
              <span className="text-xs font-mono font-bold text-[#1D63FF]">
                {photos.length}/{MAX_CUSTOM_PHOTOS}
              </span>
            )}
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handlePhotoFilesSelected(e.target.files)}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void handlePhotoFilesSelected(e.target.files)}
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={processingUpload || organizing || photos.length >= MAX_CUSTOM_PHOTOS}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] disabled:opacity-50 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Tomar foto</span>
            </button>
            <button
              type="button"
              disabled={processingUpload || organizing || photos.length >= MAX_CUSTOM_PHOTOS}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:border-[#1D63FF] hover:text-[#1D63FF] disabled:opacity-50 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Galería</span>
            </button>
          </div>

          {photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {photos.map((photo, index) => (
                <div
                  key={photo.id}
                  className="relative rounded-xl overflow-hidden border border-slate-200 bg-white aspect-[3/4]"
                >
                  <img
                    src={photo.previewUrl}
                    alt={`Hoja ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold">
                    Hoja {index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePhoto(photo.id)}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center hover:bg-red-700 cursor-pointer"
                    aria-label={`Quitar hoja ${index + 1}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Option 2: File Upload (Word .docx, PDF, TXT) */}
        <div className="p-4 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileUp className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0B1F3A]">Opción 2: Subir archivo</p>
              <p className="text-[11px] text-slate-500">
                Word (.docx), PDF (.pdf hasta 2.5 MB) o Texto (.txt)
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.pdf,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,text/plain"
            className="hidden"
            onChange={(e) => void handleDocumentSelected(e.target.files)}
          />

          {!attachedFile ? (
            <button
              type="button"
              disabled={processingUpload || organizing}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-5 px-4 rounded-xl border-2 border-dashed border-slate-300 bg-white hover:border-[#1D63FF] hover:bg-blue-50/40 transition-colors flex flex-col items-center justify-center gap-1.5 text-center disabled:opacity-50 cursor-pointer"
            >
              <FileText className="w-6 h-6 text-[#1D63FF]" />
              <span className="text-xs font-bold text-[#0B1F3A]">
                Seleccionar archivo Word (.docx), PDF o TXT
              </span>
              <span className="text-[11px] text-slate-500">
                Si alistaste tus preguntas en Word o PDF, súbelo aquí directamente
              </span>
            </button>
          ) : (
            <div className="p-3.5 rounded-xl bg-white border border-emerald-200 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B1F3A] truncate">
                      {attachedFile.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {attachedFile.kind === 'docx'
                        ? `Word (.docx) · ${attachedFile.extractedText?.length || 0} caracteres leídos`
                        : attachedFile.kind === 'pdf'
                          ? `PDF listo para lectura IA · ${formatFileSize(attachedFile.fileSizeBytes)}`
                          : `Texto (.txt) · ${attachedFile.extractedText?.length || 0} caracteres leídos`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedFile(null);
                    setShowFilePreview(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                  aria-label="Quitar archivo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] font-semibold text-[#1D63FF] hover:underline cursor-pointer"
                >
                  Cambiar archivo
                </button>
                {attachedFile.extractedText && (
                  <button
                    type="button"
                    onClick={() => setShowFilePreview((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
                  >
                    <span>{showFilePreview ? 'Ocultar texto leído' : 'Ver texto leído'}</span>
                    {showFilePreview ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              {showFilePreview && attachedFile.extractedText && (
                <pre className="max-h-40 overflow-y-auto p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap font-sans">
                  {attachedFile.extractedText}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Optional Direct Text / Paste Box */}
      <div className="border border-slate-200 rounded-xl bg-[#F8FAFC] p-3.5">
        <button
          type="button"
          onClick={() => setShowPasteBox((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="text-xs font-semibold text-[#0B1F3A]">
            También puedes escribir o pegar preguntas directamente (opcional)
            {pastedText.trim().length > 0 && (
              <span className="ml-2 text-[#1D63FF] font-mono">
                ({pastedText.trim().length} caracteres)
              </span>
            )}
          </span>
          {showPasteBox ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showPasteBox && (
          <textarea
            rows={5}
            maxLength={30000}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder={`Pega o escribe aquí tus preguntas (ej. 1. ¿Qué es...? A. ... B. ... C. ... D. ...)\nPuedes combinarlo con las fotos o el archivo si quieres agregar más preguntas.`}
            className="mt-3 w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
          />
        )}
      </div>

      {processingUpload && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Preparando archivo o fotografía para lectura...</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-200">
        <p className="text-xs text-slate-500 max-w-md">
          Al organizar tus preguntas podrás editarlas, descargarlas en{' '}
          <strong className="text-[#0B1F3A]">Word o PDF con QR</strong> y compartirlas{' '}
          <strong className="text-[#0B1F3A]">En Línea por WhatsApp</strong>.
        </p>
        <button
          type="submit"
          disabled={organizing || processingUpload || remainingQuota <= 0 || isRevoked || !hasAnyInput}
          className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
        >
          {organizing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Organizando tus preguntas...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Organizar mis preguntas (1 crédito IA)</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
};
