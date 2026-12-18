import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  QrCode,
  Save,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { MODULE_METADATA } from '../constants/education';
import { exportMaterialToExcel, exportMaterialToPdf, exportMaterialToWord } from '../services/documentExporter';
import {
  buildOnlineExamUrl,
  buildOnlineExamWhatsAppUrl,
  listTeacherOnlineExams,
  publishOrSyncOnlineExam,
} from '../services/onlineExamService';
import { getOrCreateEvaluationQr, renderQrCodeDataUrl } from '../services/qrSecurityService';
import type {
  ActivityConfig,
  ClassContent,
  EducationalDiagram,
  EducationalMaterial,
  EvaluationContent,
  LearningGuideContent,
  MaterialContent,
  ModuleType,
  OnlineExam,
  PresentationContent,
  WorkshopContent,
} from '../types';

interface MaterialViewerProps {
  moduleType: ModuleType;
  config: ActivityConfig;
  content: MaterialContent;
  teacherName: string;
  institution: string;
  materialId?: string;
  ownerId?: string;
  isSaved?: boolean;
  isFavorite?: boolean;
  saving?: boolean;
  onSave?: (updatedTitle: string, updatedContent: MaterialContent) => Promise<void>;
  onToggleFavorite?: () => Promise<void>;
  onOpenCalificador?: (qrToken?: string) => void;
  onClose?: () => void;
}

const DiagramCard: React.FC<{ diagram?: EducationalDiagram }> = ({ diagram }) => {
  if (!diagram || !diagram.nodes || diagram.nodes.length === 0) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-[#F7F9FC] overflow-hidden">
      <div className="bg-[#0B1F3A] px-6 py-4 border-b-2 border-[#C89B3C]">
        <h3 className="font-display text-base font-semibold text-white">{diagram.title}</h3>
        <p className="text-xs text-blue-200 mt-0.5">{diagram.subtitle}</p>
      </div>
      <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {diagram.nodes.map((node, idx) => (
          <div
            key={`${node.label}-${idx}`}
            className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3"
          >
            <span
              className={`w-7 h-7 rounded-lg text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0 ${
                idx % 2 === 0 ? 'bg-[#1D63FF]' : 'bg-[#0891B2]'
              }`}
            >
              {idx + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B1F3A]">{node.label}</p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{node.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export const MaterialViewer: React.FC<MaterialViewerProps> = ({
  moduleType,
  config,
  content,
  teacherName,
  institution,
  materialId,
  ownerId,
  isSaved = false,
  isFavorite = false,
  saving = false,
  onSave,
  onToggleFavorite,
  onOpenCalificador,
  onClose,
}) => {
  const [showSolutions, setShowSolutions] = useState(true);
  const [includeSolutionsInExport, setIncludeSolutionsInExport] = useState(true);
  const [includeQrInExport, setIncludeQrInExport] = useState(true);
  const [exporting, setExporting] = useState<'word' | 'pdf' | 'excel' | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(content.title || config.topic);
  const [editNotes, setEditNotes] = useState('');

  // Protected Evaluation QR state
  const [qrPanelOpen, setQrPanelOpen] = useState(false);
  const [loadingQr, setLoadingQr] = useState(false);
  const [evalQrToken, setEvalQrToken] = useState<string | null>(null);
  const [evalQrDataUrl, setEvalQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  // Direct Online Exam (WhatsApp) share drawer state
  const [onlinePanelOpen, setOnlinePanelOpen] = useState(false);
  const [publishingOnline, setPublishingOnline] = useState(false);
  const [onlineExam, setOnlineExam] = useState<OnlineExam | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [copiedOnlineLink, setCopiedOnlineLink] = useState(false);

  // Presentation projector state
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [isProjecting, setIsProjecting] = useState(false);
  const [showSpeakerNotes, setShowSpeakerNotes] = useState(true);

  useEffect(() => {
    setEditTitle(content.title || config.topic);
    if (moduleType === 'clase') {
      setEditNotes((content as ClassContent).introduction || '');
    } else if (moduleType === 'taller') {
      setEditNotes((content as WorkshopContent).introduction || '');
    } else if (moduleType === 'evaluacion') {
      setEditNotes((content as EvaluationContent).instructions || '');
    } else if (moduleType === 'presentacion') {
      setEditNotes((content as PresentationContent).subtitle || '');
    } else {
      setEditNotes((content as LearningGuideContent).introduction || '');
    }
    setActiveSlideIdx(0);
  }, [content, config.topic, moduleType]);

  useEffect(() => {
    setEvalQrToken(null);
    setEvalQrDataUrl(null);
    setQrPanelOpen(false);
    setOnlineExam(null);
    setOnlinePanelOpen(false);
    setOnlineError(null);
    setCopiedOnlineLink(false);
  }, [materialId]);

  // Keyboard navigation in presentation projection mode
  useEffect(() => {
    if (!isProjecting || moduleType !== 'presentacion') return;
    const slides = (content as PresentationContent).slides || [];
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setActiveSlideIdx((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveSlideIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Escape') {
        setIsProjecting(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isProjecting, moduleType, content]);

  const ensureEvaluationQr = async (): Promise<{ token: string; dataUrl: string } | null> => {
    if (moduleType !== 'evaluacion' || !materialId || !ownerId) return null;
    if (evalQrToken && evalQrDataUrl) {
      return { token: evalQrToken, dataUrl: evalQrDataUrl };
    }
    const qr = await getOrCreateEvaluationQr(ownerId, {
      id: materialId,
      title: content.title || config.topic,
      subject: config.subject,
      level: config.level,
    });
    const dataUrl = await renderQrCodeDataUrl(qr.qrToken, 280);
    setEvalQrToken(qr.qrToken);
    setEvalQrDataUrl(dataUrl);
    return { token: qr.qrToken, dataUrl };
  };

  const handleToggleQrPanel = async () => {
    if (qrPanelOpen) {
      setQrPanelOpen(false);
      return;
    }
    setQrError(null);
    setQrPanelOpen(true);
    if (!evalQrToken || !evalQrDataUrl) {
      setLoadingQr(true);
      try {
        await ensureEvaluationQr();
      } catch (err) {
        setQrError(err instanceof Error ? err.message : 'No se pudo generar el código QR protegido.');
      } finally {
        setLoadingQr(false);
      }
    }
  };

  const handleToggleOnlineWhatsApp = async () => {
    if (onlinePanelOpen && onlineExam) {
      setOnlinePanelOpen(false);
      return;
    }
    if (moduleType !== 'evaluacion' || !materialId || !ownerId) return;

    setOnlineError(null);
    setOnlinePanelOpen(true);
    setPublishingOnline(true);
    try {
      let existing = onlineExam;
      if (!existing) {
        const allExams = await listTeacherOnlineExams(ownerId);
        existing = allExams.find((ex) => ex.evaluationId === materialId) || null;
      }

      const evaluationRecord: EducationalMaterial = {
        id: materialId,
        ownerId,
        type: 'evaluacion',
        title: content.title || config.topic,
        subject: config.subject,
        topic: config.topic || content.title || 'Evaluación',
        level: config.level,
        studentAge: config.studentAge,
        studentCount: config.studentCount,
        duration: config.duration,
        difficulty: config.difficulty,
        learningObjective: config.learningObjective,
        extraInstructions: config.extraInstructions,
        content,
        favorite: isFavorite,
        createdAt: null,
        updatedAt: null,
      };

      const published = await publishOrSyncOnlineExam({
        evaluation: evaluationRecord,
        teacherName,
        institution,
        existingExam: existing,
        active: true,
      });
      setOnlineExam(published);
    } catch (err) {
      setOnlineError(
        err instanceof Error
          ? err.message
          : 'No fue posible activar el enlace en línea para WhatsApp. Intenta nuevamente.'
      );
    } finally {
      setPublishingOnline(false);
    }
  };

  const handleCopyOnlineLink = async () => {
    if (!onlineExam) return;
    try {
      await navigator.clipboard.writeText(buildOnlineExamUrl(onlineExam.shareToken));
      setCopiedOnlineLink(true);
      setTimeout(() => setCopiedOnlineLink(false), 2500);
    } catch {
      setOnlineError('No se pudo copiar automáticamente; selecciona el enlace manualmente.');
    }
  };

  const handleExport = async (format: 'word' | 'pdf' | 'excel') => {
    setExporting(format);
    setExportMessage(null);
    try {
      let qrCodeDataUrl: string | undefined;
      let qrCodeToken: string | undefined;
      if (moduleType === 'evaluacion' && includeQrInExport && materialId && ownerId && format !== 'excel') {
        const qrInfo = await ensureEvaluationQr().catch(() => null);
        if (qrInfo) {
          qrCodeDataUrl = qrInfo.dataUrl;
          qrCodeToken = qrInfo.token;
        }
      }

      const options = {
        moduleType,
        config,
        content,
        teacherName,
        institution,
        includeSolutions: includeSolutionsInExport,
        qrCodeDataUrl,
        qrCodeToken,
      };
      if (format === 'word') {
        await exportMaterialToWord(options);
        setExportMessage(
          qrCodeToken
            ? `Documento Word (.docx) descargado justificado, paginado y listo para imprimir con QR docente (${qrCodeToken}).`
            : 'Documento Word (.docx) descargado justificado, paginado y listo para imprimir.'
        );
      } else if (format === 'pdf') {
        await exportMaterialToPdf(options);
        setExportMessage(
          qrCodeToken
            ? `Documento PDF descargado justificado y listo para imprimir con QR docente (${qrCodeToken}).`
            : 'Documento PDF descargado justificado y listo para imprimir.'
        );
      } else {
        await exportMaterialToExcel(options);
        setExportMessage(
          'Libro de Excel (.xlsx) descargado con texto justificado, filas ajustadas y configuración lista para imprimir.'
        );
      }
    } catch (err) {
      setExportMessage(
        err instanceof Error ? err.message : 'No fue posible exportar el documento.'
      );
    } finally {
      setExporting(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!onSave) return;
    const updatedContent = { ...content, title: editTitle.trim() || content.title };
    if (moduleType === 'clase') {
      (updatedContent as ClassContent).introduction = editNotes;
    } else if (moduleType === 'taller') {
      (updatedContent as WorkshopContent).introduction = editNotes;
    } else if (moduleType === 'evaluacion') {
      (updatedContent as EvaluationContent).instructions = editNotes;
    } else if (moduleType === 'presentacion') {
      (updatedContent as PresentationContent).subtitle = editNotes;
    } else {
      (updatedContent as LearningGuideContent).introduction = editNotes;
    }
    await onSave(updatedContent.title, updatedContent);
    setEditing(false);
  };

  const hasSolutions = moduleType === 'taller' || moduleType === 'evaluacion';
  const moduleMeta = MODULE_METADATA[moduleType];

  // Fullscreen Classroom Projector Mode for Presentations
  if (isProjecting && moduleType === 'presentacion') {
    const pres = content as PresentationContent;
    const slides = pres.slides || [];
    const current = slides[activeSlideIdx] || slides[0];
    if (!current) return null;

    return (
      <div className="fixed inset-0 z-50 bg-[#061325] text-white flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3 text-sm text-blue-200">
            <span className="font-display font-semibold text-white">{pres.title}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Diapositiva {activeSlideIdx + 1} / {slides.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSpeakerNotes((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              {showSpeakerNotes ? 'Ocultar notas' : 'Ver notas docente'}
            </button>
            <button
              type="button"
              onClick={() => setIsProjecting(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Salir (Esc)</span>
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          <div className="flex-1 flex items-center justify-center p-6 sm:p-12 overflow-y-auto">
            <div className="w-full max-w-4xl bg-white text-[#0B1F3A] rounded-2xl p-8 sm:p-14 shadow-2xl border-t-4 border-[#C89B3C]">
              <p className="text-xs font-semibold text-[#1D63FF] mb-3">
                {config.subject} · {config.level} · Diapositiva {current.slideNumber}
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1F3A] leading-tight">
                {current.title}
              </h2>
              <ul className="mt-7 space-y-4 text-lg sm:text-xl text-slate-700 leading-relaxed">
                {current.bullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-3.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#06B6D4] mt-2.5 shrink-0" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-8 pt-4 border-t border-slate-200 text-xs text-slate-500">
                Sugerencia visual: {current.visualSuggestion}
              </p>
            </div>
          </div>

          {showSpeakerNotes && (
            <aside className="lg:w-80 bg-[#0B1F3A] border-t lg:border-t-0 lg:border-l border-white/10 p-6 overflow-y-auto">
              <p className="text-xs font-semibold text-[#DFB75B] mb-2">Guion del profesor</p>
              <p className="text-sm text-slate-200 leading-relaxed">{current.speakerNotes}</p>
            </aside>
          )}
        </div>

        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-between">
          <button
            type="button"
            disabled={activeSlideIdx === 0}
            onClick={() => setActiveSlideIdx((p) => Math.max(0, p - 1))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-sm font-medium cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Anterior</span>
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto max-w-md px-2">
            {slides.map((s, idx) => (
              <button
                key={s.slideNumber}
                type="button"
                onClick={() => setActiveSlideIdx(idx)}
                className={`w-8 h-8 rounded-lg font-mono text-xs font-semibold transition-colors cursor-pointer ${
                  idx === activeSlideIdx
                    ? 'bg-[#1D63FF] text-white'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={activeSlideIdx >= slides.length - 1}
            onClick={() => setActiveSlideIdx((p) => Math.min(slides.length - 1, p + 1))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1D63FF] hover:bg-[#154ED6] disabled:opacity-40 text-sm font-medium cursor-pointer"
          >
            <span>Siguiente</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Header Toolbar */}
      <div className="bg-[#0B1F3A] text-white px-6 py-6 border-b-2 border-[#C89B3C]">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-blue-200 mb-2">
              <span className="font-semibold text-[#DFB75B]">{moduleMeta.shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{config.subject}</span>
              <span aria-hidden="true">·</span>
              <span>{config.level}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{config.duration}</span>
              <span aria-hidden="true">·</span>
              <span>Dificultad {config.difficulty}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
              {content.title || config.topic}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={onToggleFavorite}
                className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                  isFavorite
                    ? 'bg-[#C89B3C]/20 border-[#C89B3C] text-[#F2D27A]'
                    : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                }`}
                aria-label="Marcar favorito"
                title={isFavorite ? 'Quitar de favoritos' : 'Marcar como favorito'}
              >
                <Star className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
              </button>
            )}

            {onSave && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editing ? 'Cancelar edición' : 'Editar'}</span>
              </button>
            )}

            {onSave && !isSaved && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onSave(content.title || config.topic, content)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#06B6D4] text-[#061325] text-xs font-semibold hover:bg-[#22D3EE] disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar en biblioteca'}</span>
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2.5 rounded-xl bg-white/10 border border-white/15 text-white hover:bg-white/15 cursor-pointer"
                aria-label="Cerrar vista"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Action Strip: Word / PDF Export & Solutions Toggle */}
      <div className="px-6 py-4 bg-[#F7F9FC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('word')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>{exporting === 'word' ? 'Generando Word...' : 'Exportar a Word (.docx)'}</span>
          </button>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{exporting === 'pdf' ? 'Generando PDF...' : 'Exportar a PDF'}</span>
          </button>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#047857] text-white text-xs font-semibold hover:bg-[#065F46] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exporting === 'excel' ? 'Generando Excel...' : 'Exportar a Excel (.xlsx)'}</span>
          </button>

          {moduleType === 'presentacion' && (
            <button
              type="button"
              onClick={() => setIsProjecting(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Maximize2 className="w-4 h-4 text-[#1D63FF]" />
              <span>Proyectar en clase</span>
            </button>
          )}

          {moduleType === 'evaluacion' && materialId && ownerId && (
            <>
              <button
                type="button"
                disabled={publishingOnline}
                onClick={() => void handleToggleOnlineWhatsApp()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] disabled:opacity-60 whitespace-nowrap cursor-pointer shadow-sm"
              >
                {publishingOnline ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MessageCircle className="w-4 h-4" />
                )}
                <span>
                  {publishingOnline
                    ? 'Creando enlace...'
                    : onlinePanelOpen
                      ? 'Ocultar enlace WhatsApp'
                      : 'Enviar por WhatsApp (En Línea)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleQrPanel()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#0891B2]" />
                <span>{qrPanelOpen ? 'Ocultar QR docente' : 'Código QR protegido'}</span>
              </button>
            </>
          )}
        </div>

        {hasSolutions && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            {moduleType === 'evaluacion' && materialId && ownerId && (
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeQrInExport}
                  onChange={(e) => setIncludeQrInExport(e.target.checked)}
                  className="rounded border-slate-300 text-[#1D63FF] focus:ring-[#1D63FF]"
                />
                <span>Incluir QR protegido</span>
              </label>
            )}
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSolutionsInExport}
                onChange={(e) => setIncludeSolutionsInExport(e.target.checked)}
                className="rounded border-slate-300 text-[#1D63FF] focus:ring-[#1D63FF]"
              />
              <span>Incluir solucionario al exportar</span>
            </label>
            <button
              type="button"
              onClick={() => setShowSolutions((v) => !v)}
              className="inline-flex items-center gap-1.5 font-medium text-[#0B1F3A] hover:text-[#1D63FF] cursor-pointer whitespace-nowrap"
            >
              {showSolutions ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showSolutions ? 'Ocultar solucionario' : 'Ver solucionario'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Direct WhatsApp Online Exam Share Drawer */}
      {onlinePanelOpen && moduleType === 'evaluacion' && materialId && ownerId && (
        <div className="px-6 py-5 bg-emerald-50/70 border-b border-emerald-200">
          {publishingOnline ? (
            <div className="flex items-center gap-2.5 text-xs text-emerald-900">
              <Loader2 className="w-4 h-4 animate-spin text-[#16A34A]" />
              <span>Activando enlace seguro sin clave de respuestas para tus estudiantes...</span>
            </div>
          ) : onlineError ? (
            <p className="text-xs text-red-700">{onlineError}</p>
          ) : onlineExam ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <MessageCircle className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    ¡Enlace listo para enviar al grupo de WhatsApp!
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Tus estudiantes abren el enlace desde celular o computador sin crear cuenta, responden
                    y sus respuestas te llegan directo a <strong>Calificador IA → En Línea (WhatsApp)</strong>.
                    La clave de respuestas nunca se muestra al estudiante.
                  </p>
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-mono text-slate-700 break-all">
                {buildOnlineExamUrl(onlineExam.shareToken)}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildOnlineExamWhatsAppUrl(onlineExam)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Compartir por WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyOnlineLink()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  {copiedOnlineLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>¡Enlace copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar enlace</span>
                    </>
                  )}
                </button>

                <a
                  href={buildOnlineExamUrl(onlineExam.shareToken)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#1D63FF]" />
                  <span>Ver como estudiante</span>
                </a>

                {onOpenCalificador && (
                  <button
                    type="button"
                    onClick={() => onOpenCalificador()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#14335D] cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Ver respuestas y calificar</span>
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Protected Evaluation QR Drawer */}
      {qrPanelOpen && moduleType === 'evaluacion' && materialId && ownerId && (
        <div className="px-6 py-5 bg-slate-50 border-b border-slate-200">
          {loadingQr ? (
            <div className="flex items-center gap-2.5 text-xs text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-[#1D63FF]" />
              <span>Generando código QR único vinculado a tu cuenta docente...</span>
            </div>
          ) : qrError ? (
            <p className="text-xs text-red-700">{qrError}</p>
          ) : evalQrToken && evalQrDataUrl ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <img
                src={evalQrDataUrl}
                alt={`QR protegido ${evalQrToken}`}
                className="w-28 h-28 rounded-xl bg-white p-1.5 border border-slate-200 shrink-0"
              />
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A]">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>QR único del Calificador IA: <span className="font-mono text-[#0891B2]">{evalQrToken}</span></span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Este código QR está vinculado exclusivamente a tu cuenta y a esta evaluación. No contiene
                  respuestas, solucionarios, contraseñas ni datos personales. Si un estudiante lo escanea, no
                  podrá ver notas ni funciones docentes.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const a = document.createElement('a');
                      a.href = evalQrDataUrl;
                      a.download = `AULALISTA_QR_${evalQrToken}.png`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#14335D] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descargar PNG
                  </button>
                  {onOpenCalificador && (
                    <button
                      type="button"
                      onClick={() => onOpenCalificador(evalQrToken)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#1550D6] cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Abrir en Calificador IA
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {exportMessage && (
        <div className="px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{exportMessage}</span>
        </div>
      )}

      {/* Inline Editor Drawer */}
      {editing && onSave && (
        <div className="px-6 py-5 bg-blue-50/60 border-b border-blue-200 space-y-4">
          <p className="text-xs font-semibold text-[#0B1F3A]">
            Editar encabezado e introducción del recurso
          </p>
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Título del material</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                maxLength={200}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Introducción / Instrucciones principales
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveEdit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Main Rendered Educational Content */}
      <div className="p-6 sm:p-8 space-y-8">
        {/* Visual Educational Diagram */}
        <DiagramCard diagram={content.diagram} />

        {/* CLASE */}
        {moduleType === 'clase' && (() => {
          const c = content as ClassContent;
          return (
            <div className="space-y-8">
              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  Objetivos de aprendizaje
                </h3>
                <ul className="space-y-2 text-sm text-slate-700 leading-relaxed">
                  {c.objectives.map((obj, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs font-semibold text-[#1D63FF] mt-0.5">
                        0{idx + 1}.
                      </span>
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  Introducción y motivación
                </h3>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                  {c.introduction}
                </p>
              </section>

              <section className="space-y-5">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                  Explicaciones paso a paso
                </h3>
                {c.explanations.map((ex, idx) => (
                  <div key={idx} className="bg-[#F7F9FC] border border-slate-200 rounded-xl p-5">
                    <h4 className="font-display text-base font-semibold text-[#0B1F3A] mb-2">
                      {idx + 1}. {ex.heading}
                    </h4>
                    <p className="text-sm text-slate-700 leading-relaxed mb-3">{ex.explanation}</p>
                    <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600">
                      {ex.keyPoints.map((kp, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#0891B2] mt-1 shrink-0" />
                          <span>{kp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>

              <section className="space-y-4">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                  Ejemplos prácticos
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {c.examples.map((eg, idx) => (
                    <div key={idx} className="border border-slate-200 rounded-xl p-5">
                      <h4 className="font-semibold text-sm text-[#0B1F3A] mb-1.5">{eg.title}</h4>
                      <p className="text-xs sm:text-sm text-slate-600 mb-3">{eg.scenario}</p>
                      <p className="text-xs sm:text-sm text-slate-800 pt-3 border-t border-slate-200 leading-relaxed">
                        <strong className="text-[#1D63FF]">Desarrollo:</strong> {eg.walkthrough}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  Actividades en clase
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0B1F3A] text-white text-xs">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Actividad</th>
                        <th className="px-4 py-3 font-semibold whitespace-nowrap">Duración</th>
                        <th className="px-4 py-3 font-semibold">Modalidad</th>
                        <th className="px-4 py-3 font-semibold">Instrucciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {c.activities.map((a, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-[#0B1F3A]">{a.name}</td>
                          <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {a.duration}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{a.modality}</td>
                          <td className="px-4 py-3 text-slate-700 leading-relaxed">{a.instructions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                <div className="bg-[#F7F9FC] border border-slate-200 rounded-xl p-5">
                  <h4 className="font-display text-base font-semibold text-[#0B1F3A] mb-2">
                    Materiales necesarios
                  </h4>
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    {c.materialsNeeded.map((m, idx) => (
                      <li key={idx}>• {m}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-[#F7F9FC] border border-slate-200 rounded-xl p-5">
                  <h4 className="font-display text-base font-semibold text-[#0B1F3A] mb-2">
                    Conclusión y cierre
                  </h4>
                  <p className="text-sm text-slate-700 leading-relaxed">{c.conclusion}</p>
                </div>
              </section>
            </div>
          );
        })()}

        {/* TALLER */}
        {moduleType === 'taller' && (() => {
          const w = content as WorkshopContent;
          return (
            <div className="space-y-8">
              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  Instrucciones generales
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed mb-3">{w.introduction}</p>
                <ol className="space-y-1.5 text-sm text-slate-700 list-decimal list-inside">
                  {w.generalInstructions.map((inst, idx) => (
                    <li key={idx}>{inst}</li>
                  ))}
                </ol>
              </section>

              <section className="space-y-4">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                  Ejercicios del taller
                </h3>
                {w.exercises.map((ex) => (
                  <div key={ex.number} className="border border-slate-200 rounded-xl p-5">
                    <div className="flex items-center justify-between gap-4 text-xs text-slate-500 mb-2">
                      <span className="font-semibold text-[#1D63FF]">
                        Ejercicio {ex.number} · {ex.category}
                      </span>
                      <span className="font-mono tabular-nums">{ex.points} puntos</span>
                    </div>
                    <p className="text-sm sm:text-base text-[#0F172A] leading-relaxed">{ex.prompt}</p>
                    <div className="mt-4 space-y-3" aria-hidden="true">
                      {Array.from({ length: Math.min(5, Math.max(2, ex.responseLines || 3)) }).map((_, lineIdx) => (
                        <div key={lineIdx} className="h-5 border-b border-dashed border-slate-300" />
                      ))}
                    </div>
                  </div>
                ))}
              </section>

              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  Rúbrica de evaluación
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#0B1F3A] text-white">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Criterio</th>
                        <th className="px-4 py-3 font-semibold">Superior</th>
                        <th className="px-4 py-3 font-semibold">Básico</th>
                        <th className="px-4 py-3 font-semibold">Por mejorar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {w.rubric.map((r, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-3 font-semibold text-[#0B1F3A]">{r.criterion}</td>
                          <td className="px-4 py-3 text-slate-700">{r.excellent}</td>
                          <td className="px-4 py-3 text-slate-700">{r.good}</td>
                          <td className="px-4 py-3 text-slate-700">{r.needsWork}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {showSolutions && (
                <section className="bg-[#F7F9FC] border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-2 text-[#0B1F3A]">
                    <BookOpen className="w-5 h-5 text-[#C89B3C]" />
                    <h3 className="font-display text-lg font-bold">Solucionario para el profesor</h3>
                  </div>
                  <div className="space-y-3">
                    {w.answerKey.map((ans) => (
                      <div key={ans.exerciseNumber} className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs font-semibold text-[#1D63FF] mb-1">
                          Solución ejercicio {ans.exerciseNumber}
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed">{ans.solution}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          <strong>Orientación docente:</strong> {ans.teacherTip}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          );
        })()}

        {/* EVALUACIÓN */}
        {moduleType === 'evaluacion' && (() => {
          const e = content as EvaluationContent;
          return (
            <div className="space-y-8">
              <section className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <p className="text-sm text-slate-700 max-w-2xl leading-relaxed">{e.instructions}</p>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Puntaje total</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A]">
                    {e.totalPoints} pts
                  </p>
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                  I. Selección múltiple
                </h3>
                {e.multipleChoice.map((q) => (
                  <div key={q.number} className="border border-slate-200 rounded-xl p-5">
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <p className="text-sm sm:text-base font-medium text-[#0B1F3A]">
                        {q.number}. {q.question}
                      </p>
                      <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                        {q.points} pts
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-slate-700">
                      {q.options.map((opt, idx) => (
                        <div key={idx} className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-slate-200">
                          {opt}
                        </div>
                      ))}
                    </div>
                    {showSolutions && (
                      <p className="mt-3 pt-3 border-t border-slate-200 text-xs text-emerald-800">
                        <strong>Respuesta correcta:</strong> {q.correctOption} — {q.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </section>

              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  II. Verdadero o Falso
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0B1F3A] text-white text-xs">
                      <tr>
                        <th className="px-4 py-3 font-semibold">#</th>
                        <th className="px-4 py-3 font-semibold">Enunciado</th>
                        <th className="px-4 py-3 font-semibold text-center">V / F</th>
                        {showSolutions && <th className="px-4 py-3 font-semibold">Clave docente</th>}
                        <th className="px-4 py-3 font-semibold text-right">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {e.trueFalse.map((tf) => (
                        <tr key={tf.number}>
                          <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-500">
                            {tf.number}
                          </td>
                          <td className="px-4 py-3 text-slate-800">{tf.statement}</td>
                          <td className="px-4 py-3 text-center font-mono text-xs text-slate-400">
                            ( ) V · ( ) F
                          </td>
                          {showSolutions && (
                            <td className="px-4 py-3 text-xs text-emerald-800">
                              <strong>{tf.answer ? 'Verdadero' : 'Falso'}:</strong> {tf.justification}
                            </td>
                          )}
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600">
                            {tf.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                  III. Preguntas abiertas
                </h3>
                {e.openQuestions.map((oq) => (
                  <div key={oq.number} className="border border-slate-200 rounded-xl p-5">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <p className="text-sm sm:text-base font-medium text-[#0B1F3A]">
                        {oq.number}. {oq.question}
                      </p>
                      <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                        {oq.points} pts
                      </span>
                    </div>
                    <div className="mt-3 space-y-3" aria-hidden="true">
                      {Array.from({ length: Math.min(5, Math.max(2, oq.responseLines || 3)) }).map((_, i) => (
                        <div key={i} className="h-5 border-b border-dashed border-slate-300" />
                      ))}
                    </div>
                    {showSolutions && (
                      <div className="mt-4 pt-3 border-t border-slate-200 text-xs text-slate-700 space-y-1">
                        <p className="text-emerald-800">
                          <strong>Respuesta esperada:</strong> {oq.expectedAnswer}
                        </p>
                        <p className="text-slate-600">
                          <strong>Criterios de calificación:</strong> {oq.gradingCriteria}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </section>
            </div>
          );
        })()}

        {/* PRESENTACIÓN */}
        {moduleType === 'presentacion' && (() => {
          const p = content as PresentationContent;
          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">{p.subtitle}</p>
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {p.slides.length} diapositivas listas para proyectar
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {p.slides.map((slide, idx) => (
                  <div
                    key={slide.slideNumber}
                    className="border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between bg-white"
                  >
                    <div>
                      <div className="bg-[#0B1F3A] px-5 py-3.5 flex items-center justify-between">
                        <span className="font-mono tabular-nums text-xs text-[#DFB75B]">
                          Diapositiva {slide.slideNumber} · {slide.layout}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSlideIdx(idx);
                            setIsProjecting(true);
                          }}
                          className="text-xs text-blue-200 hover:text-white cursor-pointer"
                        >
                          Proyectar
                        </button>
                      </div>
                      <div className="p-5">
                        <h4 className="font-display text-lg font-bold text-[#0B1F3A] mb-3">
                          {slide.title}
                        </h4>
                        <ul className="space-y-2 text-sm text-slate-700">
                          {slide.bullets.map((b, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#1D63FF] mt-2 shrink-0" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="px-5 py-3.5 bg-[#F7F9FC] border-t border-slate-200 space-y-1.5 text-xs text-slate-600">
                      <p>
                        <strong className="text-[#0B1F3A]">Apoyo visual:</strong> {slide.visualSuggestion}
                      </p>
                      <p>
                        <strong className="text-[#0B1F3A]">Notas del docente:</strong> {slide.speakerNotes}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* GUÍA DE APRENDIZAJE */}
        {moduleType === 'guia' && (() => {
          const g = content as LearningGuideContent;
          return (
            <div className="space-y-8">
              <section>
                <p className="text-sm font-medium text-[#0891B2] mb-2">{g.subtitle}</p>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">{g.introduction}</p>
              </section>

              <section>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200 mb-3">
                  Metas de aprendizaje
                </h3>
                <ul className="space-y-2 text-sm text-slate-700">
                  {g.learningGoals.map((goal, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#0891B2] mt-0.5 shrink-0" />
                      <span>{goal}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {g.conceptualSections.map((sec, idx) => (
                <section key={idx} className="space-y-4">
                  <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                    {idx + 1}. {sec.title}
                  </h3>
                  <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                    {sec.body}
                  </p>
                  {sec.summaryTable &&
                    sec.summaryTable.headers?.length > 0 &&
                    sec.summaryTable.rows?.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-[#0B1F3A] text-white">
                            <tr>
                              {sec.summaryTable.headers.map((h, hIdx) => (
                                <th key={hIdx} className="px-4 py-3 font-semibold">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {sec.summaryTable.rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-slate-50">
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-4 py-3 text-slate-700">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                </section>
              ))}

              <section className="space-y-4">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A] pb-2 border-b border-slate-200">
                  Práctica guiada
                </h3>
                {g.guidedPractice.map((gp) => (
                  <div key={gp.number} className="border border-slate-200 rounded-xl p-5">
                    <p className="text-sm sm:text-base font-medium text-[#0B1F3A]">
                      {gp.number}. {gp.prompt}
                    </p>
                    <div className="mt-3 space-y-3" aria-hidden="true">
                      {Array.from({ length: Math.min(5, Math.max(2, gp.responseLines || 3)) }).map((_, i) => (
                        <div key={i} className="h-5 border-b border-dashed border-slate-300" />
                      ))}
                    </div>
                  </div>
                ))}
              </section>

              <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="border border-slate-200 rounded-xl p-5">
                  <h4 className="font-display text-base font-bold text-[#0B1F3A] mb-3">
                    Autoevaluación del estudiante
                  </h4>
                  <ul className="space-y-2 text-sm text-slate-700">
                    {g.selfAssessment.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="w-4 h-4 rounded border border-slate-400 mt-0.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="border border-slate-200 rounded-xl p-5">
                  <h4 className="font-display text-base font-bold text-[#0B1F3A] mb-3">
                    Recursos recomendados
                  </h4>
                  <ul className="space-y-2 text-sm text-slate-700">
                    {g.recommendedResources.map((rec, idx) => (
                      <li key={idx}>• {rec}</li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
