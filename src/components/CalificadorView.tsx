import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  FileImage,
  Globe,
  History,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { incrementUserUsageAndLog } from '../services/firestoreService';
import {
  apiGradeWithAi,
  apiRevokeGradingSession,
  apiVerifyQrSecret,
  buildEvaluationQrUrl,
  createEvaluationQr,
  deleteGradingRecord,
  extractQrTokenFromText,
  getOrCreateEvaluationQr,
  getQrSecurityConfig,
  listQrAuditLogs,
  listTeacherEvaluationQrs,
  listTeacherGradingRecords,
  logQrAuditEvent,
  lookupOwnedEvaluationQr,
  renderQrCodeDataUrl,
  revokeEvaluationQr,
  saveGradingRecord,
  syncQrLockoutState,
  type GradingSessionState,
} from '../services/qrSecurityService';
import { generateLocalEntryId } from '../services/studentAnalytics';
import {
  listTeacherCourses,
  listTeacherStudents,
  updateStudentGrades,
} from '../services/studentFirestoreService';
import { ensureAndSyncStudentReportCard } from '../services/studentReportCardService';
import type {
  AcademicPeriod,
  AiGradeResponse,
  AppSection,
  EducationalMaterial,
  EvaluationContent,
  EvaluationQr,
  GradingRecord,
  QrAuditLog,
  QrSecurityConfig,
  StudentCourse,
  StudentGradeEntry,
  StudentRecord,
  UserProfile,
} from '../types';
import { OnlineExamsPanel } from './OnlineExamsPanel';
import { QrSecuritySettingsCard } from './QrSecuritySettingsCard';

interface CalificadorViewProps {
  profile: UserProfile;
  materials: EducationalMaterial[];
  gradingSession: GradingSessionState | null;
  onSessionChange: (session: GradingSessionState | null) => void;
  initialQrToken?: string | null;
  onClearInitialQrToken?: () => void;
  onProfileRefresh: () => Promise<void>;
  onNavigate: (section: AppSection) => void;
}

type CalificadorTab = 'calificar' | 'online' | 'qrs' | 'calificaciones' | 'auditoria';

const AUDIT_LABELS: Record<string, string> = {
  pin_configured: 'PIN/Contraseña configurados',
  pin_changed: 'PIN/Contraseña cambiados',
  pin_reset_reauth: 'PIN restablecido con Google',
  pin_verify_success: 'Acceso autorizado al Calificador',
  pin_verify_failed: 'Intento de PIN incorrecto',
  lockout_triggered: 'Bloqueo temporal por intentos',
  qr_generated: 'Código QR único generado',
  qr_revoked: 'Código QR revocado',
  qr_scanned_valid: 'QR verificado correctamente',
  qr_scan_denied: 'Escaneo QR denegado',
  grading_completed: 'Evaluación calificada con IA',
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

const MAX_SHEET_PAGES = 6;

interface SheetImageItem {
  id: string;
  base64: string;
  mime: string;
  previewUrl: string;
  name: string;
}

function normalizeNameForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBestMatchingStudent(
  candidateName: string,
  students: StudentRecord[]
): StudentRecord | null {
  const normCandidate = normalizeNameForMatch(candidateName);
  if (!normCandidate || normCandidate === 'estudiante sin nombre') return null;

  const activeStudents = students.filter((s) => s.status !== 'retirado');
  if (activeStudents.length === 0) return null;

  const candidateTokens = normCandidate.split(' ').filter((t) => t.length >= 2);
  let bestStudent: StudentRecord | null = null;
  let bestScore = 0;

  for (const student of activeStudents) {
    const normStudent = normalizeNameForMatch(student.fullName);
    if (!normStudent) continue;

    if (normStudent === normCandidate) {
      return student;
    }

    let score = 0;
    if (normStudent.includes(normCandidate) || normCandidate.includes(normStudent)) {
      score = 90;
    } else if (candidateTokens.length > 0) {
      const studentTokens = normStudent.split(' ').filter((t) => t.length >= 2);
      const matchedTokens = candidateTokens.filter((ct) =>
        studentTokens.some((st) => st === ct || (ct.length >= 4 && st.startsWith(ct)))
      );
      if (matchedTokens.length >= 2) {
        score = 60 + matchedTokens.length * 10;
      } else if (matchedTokens.length === 1 && matchedTokens[0].length >= 5) {
        score = 40;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestStudent = student;
    }
  }

  return bestScore >= 40 ? bestStudent : null;
}

function compressImageFileToJpeg(file: File): Promise<{ base64: string; mime: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
      img.onload = () => {
        const maxDim = 1200;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen en el navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, mime: 'image/jpeg', previewUrl: dataUrl });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function decodeQrFromImageFile(file: File): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen del código QR.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagen no válida para lectura QR.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const r = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imageData.data, w, h);
        resolve(code ? code.data : null);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const CalificadorView: React.FC<CalificadorViewProps> = ({
  profile,
  materials,
  gradingSession,
  onSessionChange,
  initialQrToken,
  onClearInitialQrToken,
  onProfileRefresh,
  onNavigate,
}) => {
  const evaluations = useMemo(
    () => materials.filter((m) => m.type === 'evaluacion'),
    [materials]
  );

  const [qrConfig, setQrConfig] = useState<QrSecurityConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Unlock Gate State
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [showForgotReset, setShowForgotReset] = useState(false);

  // Unlocked Workspace State
  const [activeTab, setActiveTab] = useState<CalificadorTab>('calificar');
  const [evaluationQrs, setEvaluationQrs] = useState<EvaluationQr[]>([]);
  const [gradingRecords, setGradingRecords] = useState<GradingRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<QrAuditLog[]>([]);
  const [loadingWorkspaceData, setLoadingWorkspaceData] = useState(false);

  // QR Scanning & Selection State
  const [manualQrInput, setManualQrInput] = useState('');
  const [scanStatus, setScanStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // Active Evaluation Being Graded
  const [activeEvaluation, setActiveEvaluation] = useState<EducationalMaterial | null>(null);
  const [activeQrToken, setActiveQrToken] = useState<string>('');
  const [studentLabel, setStudentLabel] = useState('');
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [tfAnswers, setTfAnswers] = useState<Record<string, string>>({});
  const [openAnswers, setOpenAnswers] = useState<Record<string, string>>({});
  const [sheetImages, setSheetImages] = useState<SheetImageItem[]>([]);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [showManualInputs, setShowManualInputs] = useState(false);
  const [gradingLoading, setGradingLoading] = useState(false);
  const [latestResult, setLatestResult] = useState<AiGradeResponse | null>(null);
  const [latestSavedRecord, setLatestSavedRecord] = useState<GradingRecord | null>(null);
  const [detectedNameUsed, setDetectedNameUsed] = useState(false);

  // 1-Click Send Grade to "Mis Estudiantes y Notas" State
  const [teacherCourses, setTeacherCourses] = useState<StudentCourse[]>([]);
  const [teacherStudents, setTeacherStudents] = useState<StudentRecord[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [autoMatchedStudentId, setAutoMatchedStudentId] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<AcademicPeriod>('P1');
  const [gradeWeight, setGradeWeight] = useState<number>(20);
  const [sendingToGradebook, setSendingToGradebook] = useState(false);
  const [gradebookSentInfo, setGradebookSentInfo] = useState<string | null>(null);
  const [gradebookError, setGradebookError] = useState<string | null>(null);

  // QR Management Tab State
  const [qrPreview, setQrPreview] = useState<{ qr: EvaluationQr; dataUrl: string } | null>(null);
  const [qrBusyId, setQrBusyId] = useState<string | null>(null);
  const [confirmRevokeToken, setConfirmRevokeToken] = useState<string | null>(null);

  // Saved Grades Tab State
  const [gradeFilterEvalId, setGradeFilterEvalId] = useState<string>('all');
  const [gradeSearch, setGradeSearch] = useState('');
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<string | null>(null);

  const isSessionValid = Boolean(gradingSession && gradingSession.expiresAtMs > nowMs);
  const isLockedOut = Boolean(qrConfig && qrConfig.lockedUntilMs > nowMs);

  // Tick timer for session countdown & lockout countdown
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (gradingSession && gradingSession.expiresAtMs <= current) {
        onSessionChange(null);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [gradingSession, onSessionChange]);

  // Load teacher's private QR security config
  const loadSecurityConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const cfg = await getQrSecurityConfig(profile.uid);
      setQrConfig(cfg);
    } catch (err) {
      console.error('Error loading QR security config:', err);
    } finally {
      setLoadingConfig(false);
    }
  }, [profile.uid]);

  useEffect(() => {
    void loadSecurityConfig();
  }, [loadSecurityConfig]);

  // Load private QRs, grading records, audit logs, and teacher's courses/students ONLY when unlocked
  const refreshWorkspaceData = useCallback(async () => {
    setLoadingWorkspaceData(true);
    try {
      const [qrs, records, logs, courses, students] = await Promise.all([
        listTeacherEvaluationQrs(profile.uid),
        listTeacherGradingRecords(profile.uid),
        listQrAuditLogs(profile.uid),
        listTeacherCourses(profile.uid).catch(() => [] as StudentCourse[]),
        listTeacherStudents(profile.uid).catch(() => [] as StudentRecord[]),
      ]);
      setEvaluationQrs(qrs);
      setGradingRecords(records);
      setAuditLogs(logs);
      setTeacherCourses(courses);
      setTeacherStudents(students);
    } catch (err) {
      console.error('Error loading Calificador IA workspace data:', err);
    } finally {
      setLoadingWorkspaceData(false);
    }
  }, [profile.uid]);

  useEffect(() => {
    if (isSessionValid) {
      void refreshWorkspaceData();
    }
  }, [isSessionValid, refreshWorkspaceData]);

  // Stop camera helper
  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Resolve scanned or entered QR token with strict ownership verification
  const handleResolveQrToken = useCallback(
    async (rawInput: string) => {
      setScanStatus(null);
      const token = extractQrTokenFromText(rawInput);
      if (!token) {
        await logQrAuditEvent(
          profile.uid,
          'qr_scan_denied',
          'warning',
          rawInput.slice(0, 40),
          'Se intentó procesar un código QR con formato no válido.'
        ).catch(() => {});
        setScanStatus({
          type: 'error',
          text: 'El código ingresado o escaneado no tiene formato válido de evaluación AULALISTA (QR-...).',
        });
        return;
      }

      const lookup = await lookupOwnedEvaluationQr(token);
      if (lookup.status === 'denied') {
        await logQrAuditEvent(
          profile.uid,
          'qr_scan_denied',
          'alert',
          token,
          'Intento de escaneo rechazado: QR inexistente o perteneciente a otro docente.'
        ).catch(() => {});
        setScanStatus({ type: 'error', text: lookup.reason });
        void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
        return;
      }

      if (lookup.status === 'revoked') {
        await logQrAuditEvent(
          profile.uid,
          'qr_scan_denied',
          'warning',
          token,
          `Se escaneó un código QR revocado de "${lookup.qr.evaluationTitle}".`
        ).catch(() => {});
        setScanStatus({
          type: 'error',
          text: `Este código QR (${token}) fue revocado. Genera un nuevo código QR desde la pestaña "Códigos QR".`,
        });
        void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
        return;
      }

      const matchedEval = evaluations.find((ev) => ev.id === lookup.qr.evaluationId);
      if (!matchedEval) {
        setScanStatus({
          type: 'error',
          text: 'El código QR es tuyo, pero la evaluación asociada ya fue eliminada de Mi Biblioteca.',
        });
        return;
      }

      await logQrAuditEvent(
        profile.uid,
        'qr_scanned_valid',
        'info',
        token,
        `Evaluación "${matchedEval.title}" cargada en el Calificador IA tras verificación de propietario.`
      ).catch(() => {});

      setActiveEvaluation(matchedEval);
      setActiveQrToken(token);
      setMcAnswers({});
      setTfAnswers({});
      setOpenAnswers({});
      setSheetImages([]);
      setShowManualInputs(false);
      setLatestResult(null);
      setLatestSavedRecord(null);
      setDetectedNameUsed(false);
      setGradebookSentInfo(null);
      setGradebookError(null);
      setManualQrInput(token);
      setScanStatus({
        type: 'success',
        text: `QR verificado (${token}) · Evaluación "${matchedEval.title}" lista para calificar.`,
      });
      void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
    },
    [evaluations, profile.uid]
  );

  // Auto-resolve scanned URL ?qr=... once teacher unlocks with PIN
  useEffect(() => {
    if (isSessionValid && initialQrToken) {
      void handleResolveQrToken(initialQrToken);
      onClearInitialQrToken?.();
    }
  }, [isSessionValid, initialQrToken, handleResolveQrToken, onClearInitialQrToken]);

  const startCameraScanner = async () => {
    setCameraError(null);
    setScanStatus(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Tu navegador no permite acceso directo a la cámara. Puedes subir una foto del QR o pegar el código.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();

        const scanFrame = () => {
          const vid = videoRef.current;
          const canvas = canvasRef.current;
          if (!vid || !canvas || !streamRef.current) return;
          if (vid.readyState === vid.HAVE_ENOUGH_DATA) {
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded && decoded.data) {
                stopCamera();
                void handleResolveQrToken(decoded.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      }, 150);
    } catch {
      stopCamera();
      setCameraError(
        'No se obtuvo permiso de cámara. Permite el acceso a la cámara o utiliza la opción "Subir imagen del QR".'
      );
    }
  };

  const handleQrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanStatus(null);
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setScanStatus({
          type: 'error',
          text: 'No se detectó ningún código QR legible en la imagen seleccionada. Asegúrate de que esté enfocado.',
        });
        return;
      }
      await handleResolveQrToken(decoded);
    } catch (err) {
      setScanStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al procesar la imagen del QR.',
      });
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrConfig || !pinInput.trim()) return;
    setUnlockError(null);
    setVerifyingPin(true);

    try {
      const result = await apiVerifyQrSecret(pinInput.trim(), qrConfig);
      if (!result.verified) {
        await syncQrLockoutState(profile.uid, result.failedAttempts, result.lockedUntilMs).catch(() => {});
        setQrConfig((prev) =>
          prev
            ? {
                ...prev,
                failedAttempts: result.failedAttempts,
                lockedUntilMs: result.lockedUntilMs,
              }
            : prev
        );
        await logQrAuditEvent(
          profile.uid,
          result.locked ? 'lockout_triggered' : 'pin_verify_failed',
          result.locked ? 'alert' : 'warning',
          initialQrToken || '',
          result.locked
            ? `Bloqueo temporal activado tras ${result.failedAttempts} intentos fallidos de PIN.`
            : `Intento fallido de verificación PIN (${result.failedAttempts}/${qrConfig.maxAttempts}).`
        ).catch(() => {});
        setUnlockError(result.error || 'PIN o contraseña incorrectos.');
        setPinInput('');
        return;
      }

      // Sync reset of lockout/attempts if previously > 0
      if (qrConfig.failedAttempts > 0 || qrConfig.lockedUntilMs > 0) {
        await syncQrLockoutState(profile.uid, 0, 0).catch(() => {});
        setQrConfig((prev) => (prev ? { ...prev, failedAttempts: 0, lockedUntilMs: 0 } : prev));
      }

      await logQrAuditEvent(
        profile.uid,
        'pin_verify_success',
        'info',
        initialQrToken || '',
        'Docente validó su PIN privado y desbloqueó el Calificador IA.'
      ).catch(() => {});

      setPinInput('');
      setUnlockError(null);
      if (result.gradingSessionToken && result.expiresAtMs) {
        onSessionChange({
          token: result.gradingSessionToken,
          expiresAtMs: result.expiresAtMs,
        });
      }
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : 'No fue posible validar tu clave de seguridad.'
      );
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleLockNow = async () => {
    stopCamera();
    await apiRevokeGradingSession();
    onSessionChange(null);
    setActiveEvaluation(null);
    setActiveQrToken('');
    setLatestResult(null);
    setLatestSavedRecord(null);
    setSheetImages([]);
    setGradebookSentInfo(null);
    setGradebookError(null);
  };

  const handleResetForNextStudent = () => {
    setStudentLabel('');
    setMcAnswers({});
    setTfAnswers({});
    setOpenAnswers({});
    setSheetImages([]);
    setShowManualInputs(false);
    setLatestResult(null);
    setLatestSavedRecord(null);
    setDetectedNameUsed(false);
    setGradebookSentInfo(null);
    setGradebookError(null);
    setAutoMatchedStudentId(null);
    setSelectedStudentId('');
    setScanStatus(null);
  };

  const handleAddSheetPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    const remainingSlots = MAX_SHEET_PAGES - sheetImages.length;
    if (remainingSlots <= 0) {
      setScanStatus({
        type: 'error',
        text: `Ya alcanzaste el máximo de ${MAX_SHEET_PAGES} hojas por estudiante. Elimina alguna si deseas agregar otra.`,
      });
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    const skippedCount = files.length - filesToProcess.length;

    setProcessingPhotos(true);
    setScanStatus(null);
    try {
      const processed: SheetImageItem[] = [];
      for (const file of filesToProcess) {
        const compressed = await compressImageFileToJpeg(file);
        processed.push({
          id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          base64: compressed.base64,
          mime: compressed.mime,
          previewUrl: compressed.previewUrl,
          name: file.name || 'Hoja de examen',
        });
      }
      setSheetImages((prev) => [...prev, ...processed].slice(0, MAX_SHEET_PAGES));
      if (skippedCount > 0) {
        setScanStatus({
          type: 'error',
          text: `Se agregaron ${processed.length} hoja(s). El máximo permitido por estudiante es de ${MAX_SHEET_PAGES} hojas.`,
        });
      }
    } catch (err) {
      setScanStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudieron procesar las fotografías de las hojas.',
      });
    } finally {
      setProcessingPhotos(false);
    }
  };

  const handleRemoveSheetPhoto = (id: string) => {
    setSheetImages((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMoveSheetPhoto = (index: number, direction: -1 | 1) => {
    setSheetImages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleRunAiGrading = async () => {
    if (!activeEvaluation || !gradingSession) return;
    setScanStatus(null);
    setGradebookSentInfo(null);
    setGradebookError(null);

    if (profile.licenseStatus === 'revoked') {
      setScanStatus({
        type: 'error',
        text: 'Tu licencia se encuentra revocada. Contacta a soporte comercial al 310 570 5568.',
      });
      return;
    }

    const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
    if (profile.aiUsedCount >= totalQuota) {
      setScanStatus({
        type: 'error',
        text: 'Has alcanzado tu límite actual de generaciones IA. Activa un paquete adicional desde Mi Perfil o Soporte.',
      });
      return;
    }

    const hasAnyTypedAnswer =
      Object.values(mcAnswers).some((v) => v.trim() !== '') ||
      Object.values(tfAnswers).some((v) => v.trim() !== '') ||
      Object.values(openAnswers).some((v) => v.trim() !== '');

    if (!hasAnyTypedAnswer && sheetImages.length === 0) {
      setScanStatus({
        type: 'error',
        text: 'Toma o sube al menos una foto de las hojas del estudiante (o ingresa respuestas manualmente) para calificar.',
      });
      return;
    }

    const typedStudentName = studentLabel.trim();
    setGradingLoading(true);
    try {
      const result = await apiGradeWithAi(gradingSession.token, {
        evaluationTitle: activeEvaluation.title,
        subject: activeEvaluation.subject,
        level: activeEvaluation.level,
        evaluationContent: activeEvaluation.content as EvaluationContent,
        studentLabel: typedStudentName,
        studentResponses: {
          multipleChoice: mcAnswers,
          trueFalse: tfAnswers,
          openQuestions: openAnswers,
        },
        sheetImages: sheetImages.map((img) => ({ base64: img.base64, mime: img.mime })),
        sheetImageBase64: sheetImages[0]?.base64,
        sheetImageMime: sheetImages[0]?.mime,
      });

      const detectedName = String(result.detectedStudentName || '').trim().slice(0, 120);
      const usedDetected = !typedStudentName && Boolean(detectedName);
      const finalStudentLabel = typedStudentName || detectedName || 'Estudiante sin nombre';
      if (usedDetected) {
        setStudentLabel(detectedName);
      }
      setDetectedNameUsed(usedDetected);

      await incrementUserUsageAndLog(
        profile,
        'evaluacion',
        activeEvaluation.subject,
        activeEvaluation.level
      );
      await onProfileRefresh();

      const savedRecord = await saveGradingRecord(profile.uid, {
        evaluationId: activeEvaluation.id,
        qrToken: activeQrToken,
        evaluationTitle: activeEvaluation.title,
        subject: activeEvaluation.subject,
        studentLabel: finalStudentLabel,
        gradeResult: result,
      });

      await logQrAuditEvent(
        profile.uid,
        'grading_completed',
        'info',
        activeQrToken,
        `Calificación registrada para "${finalStudentLabel}" en "${activeEvaluation.title}" (${sheetImages.length} hoja(s)): ${savedRecord.gradeScale5.toFixed(1)}/5.0 (${savedRecord.percentage}%).`
      ).catch(() => {});

      setLatestResult(result);
      setLatestSavedRecord(savedRecord);
      setGradingRecords((prev) => [savedRecord, ...prev]);

      // Auto-match student in "Mis Estudiantes y Notas" if available
      const matchedStudent = findBestMatchingStudent(finalStudentLabel, teacherStudents);
      if (matchedStudent) {
        setSelectedCourseId(matchedStudent.courseId);
        setSelectedStudentId(matchedStudent.id);
        setAutoMatchedStudentId(matchedStudent.id);
      } else {
        setAutoMatchedStudentId(null);
        setSelectedStudentId('');
        if (!selectedCourseId && teacherCourses.length > 0) {
          const subjectMatch = teacherCourses.find(
            (c) => normalizeNameForMatch(c.subject) === normalizeNameForMatch(activeEvaluation.subject)
          );
          setSelectedCourseId((subjectMatch || teacherCourses[0]).id);
        }
      }

      void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
      setScanStatus({
        type: 'success',
        text: `¡Listo! Calificación automática completada (${savedRecord.gradeScale5.toFixed(1)} / 5.0) y guardada en tu historial.`,
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'PIN_REQUIRED' || code === 'PIN_SESSION_INVALID') {
        onSessionChange(null);
      }
      setScanStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'No fue posible calificar esta evaluación con IA.',
      });
    } finally {
      setGradingLoading(false);
    }
  };

  const studentsInSelectedCourse = useMemo(() => {
    if (!selectedCourseId) return teacherStudents.filter((s) => s.status !== 'retirado');
    return teacherStudents.filter(
      (s) => s.courseId === selectedCourseId && s.status !== 'retirado'
    );
  }, [teacherStudents, selectedCourseId]);

  const handleSendGradeToStudentBook = async () => {
    if (!latestResult || !latestSavedRecord || !activeEvaluation) return;
    setGradebookError(null);
    setGradebookSentInfo(null);

    const targetStudent = teacherStudents.find((s) => s.id === selectedStudentId);
    if (!targetStudent) {
      setGradebookError('Selecciona un estudiante de tu lista para guardar la nota.');
      return;
    }

    const targetCourse = teacherCourses.find((c) => c.id === targetStudent.courseId);

    setSendingToGradebook(true);
    try {
      const existingGrades = [...(targetStudent.grades || [])];
      const existingIdx = existingGrades.findIndex(
        (g) => g.sourceQrRecordId && g.sourceQrRecordId === latestSavedRecord.id
      );

      const cleanWeight = Math.max(0, Math.min(100, Number(gradeWeight) || 0));
      const newEntry: StudentGradeEntry = {
        id: existingIdx >= 0 ? existingGrades[existingIdx].id : generateLocalEntryId('grd'),
        title: activeEvaluation.title.slice(0, 120),
        category: 'evaluacion',
        period: selectedPeriod,
        score: Math.round(Math.max(0, Math.min(5, latestSavedRecord.gradeScale5)) * 100) / 100,
        weight: cleanWeight,
        date: new Date().toISOString().slice(0, 10),
        comment: (latestResult.overallFeedback || 'Calificado con Calificador IA (QR)').slice(0, 300),
        sourceQrRecordId: latestSavedRecord.id,
      };

      if (existingIdx >= 0) {
        existingGrades[existingIdx] = newEntry;
      } else {
        existingGrades.unshift(newEntry);
      }

      const savedGrades = await updateStudentGrades(targetStudent.id, existingGrades);
      const updatedStudent: StudentRecord = { ...targetStudent, grades: savedGrades };

      setTeacherStudents((prev) =>
        prev.map((s) => (s.id === targetStudent.id ? updatedStudent : s))
      );

      // Best-effort sync of the student's individual QR report card
      let syncedQr = false;
      if (targetCourse) {
        try {
          await ensureAndSyncStudentReportCard({
            student: updatedStudent,
            course: targetCourse,
            teacherName: profile.displayName || 'Docente',
            institution: profile.institution || '',
          });
          syncedQr = true;
        } catch {
          syncedQr = false;
        }
      }

      setGradebookSentInfo(
        syncedQr
          ? `¡Nota ${newEntry.score.toFixed(1)} guardada en la planilla de ${targetStudent.fullName} (${selectedPeriod}) y actualizada en su boletín QR!`
          : `¡Nota ${newEntry.score.toFixed(1)} guardada en la planilla de ${targetStudent.fullName} (${selectedPeriod})!`
      );
    } catch (err) {
      setGradebookError(
        err instanceof Error ? err.message : 'No se pudo enviar la nota a Mis Estudiantes y Notas.'
      );
    } finally {
      setSendingToGradebook(false);
    }
  };

  const handleGenerateOrShowQr = async (evaluation: EducationalMaterial) => {
    setQrBusyId(evaluation.id);
    try {
      const qr = await getOrCreateEvaluationQr(profile.uid, evaluation);
      const dataUrl = await renderQrCodeDataUrl(qr.qrToken, 320);
      setQrPreview({ qr, dataUrl });
      const updatedQrs = await listTeacherEvaluationQrs(profile.uid);
      setEvaluationQrs(updatedQrs);
      void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
    } catch (err) {
      setScanStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo generar el código QR.',
      });
    } finally {
      setQrBusyId(null);
    }
  };

  const handleRotateQr = async (evaluation: EducationalMaterial, oldToken: string) => {
    setQrBusyId(evaluation.id);
    try {
      await revokeEvaluationQr(profile.uid, oldToken, evaluation.title);
      const freshQr = await createEvaluationQr(profile.uid, evaluation);
      const dataUrl = await renderQrCodeDataUrl(freshQr.qrToken, 320);
      setQrPreview({ qr: freshQr, dataUrl });
      setConfirmRevokeToken(null);
      const updatedQrs = await listTeacherEvaluationQrs(profile.uid);
      setEvaluationQrs(updatedQrs);
      void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
    } finally {
      setQrBusyId(null);
    }
  };

  const handleRevokeOnly = async (qr: EvaluationQr) => {
    setQrBusyId(qr.evaluationId);
    try {
      await revokeEvaluationQr(profile.uid, qr.qrToken, qr.evaluationTitle);
      setConfirmRevokeToken(null);
      if (qrPreview?.qr.qrToken === qr.qrToken) {
        setQrPreview(null);
      }
      if (activeQrToken === qr.qrToken) {
        setActiveEvaluation(null);
        setActiveQrToken('');
      }
      const updatedQrs = await listTeacherEvaluationQrs(profile.uid);
      setEvaluationQrs(updatedQrs);
      void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
    } finally {
      setQrBusyId(null);
    }
  };

  const handleDownloadQrPng = (qr: EvaluationQr, dataUrl: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `AULALISTA_QR_${qr.qrToken}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDeleteRecord = async (recordId: string) => {
    try {
      await deleteGradingRecord(recordId);
      setGradingRecords((prev) => prev.filter((r) => r.id !== recordId));
      setConfirmDeleteRecordId(null);
    } catch (err) {
      setScanStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la calificación.',
      });
    }
  };

  // Loading state
  if (loadingConfig) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-3 text-sm text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-[#1D63FF]" />
        <span>Verificando protección QR de tu cuenta docente...</span>
      </div>
    );
  }

  // GATE 1: First-time PIN / Password Configuration Required
  if (!qrConfig) {
    return (
      <div className="space-y-6">
        <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#06B6D4]">
              Módulo Protegido · Calificador IA
            </p>
            <h1 className="text-2xl font-bold">Configura tu seguridad QR antes de calificar</h1>
            <p className="text-sm text-blue-200 max-w-2xl">
              Para proteger tus evaluaciones, solucionarios y calificaciones, cada profesor debe crear un PIN
              o contraseña privada independiente antes de usar el escáner QR y el Calificador IA.
            </p>
          </div>
          <div className="w-14 h-14 rounded-2xl bg-white/10 text-[#06B6D4] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-7 h-7" />
          </div>
        </div>

        <QrSecuritySettingsCard
          uid={profile.uid}
          userEmail={profile.email}
          userPhone={profile.phone}
          userName={profile.displayName}
          compact
          onPhoneUpdated={onProfileRefresh}
          onConfigUpdated={(savedCfg, session) => {
            setQrConfig(savedCfg);
            if (session) {
              onSessionChange(session);
            }
          }}
        />
      </div>
    );
  }

  // GATE 2: PIN / Password Authorization Required Before Accessing Grading Panel
  if (!isSessionValid) {
    const remainingLockMs = Math.max(0, qrConfig.lockedUntilMs - nowMs);
    const remainingAttempts = Math.max(0, qrConfig.maxAttempts - qrConfig.failedAttempts);

    return (
      <div className="max-w-xl mx-auto space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-[#06B6D4] flex items-center justify-center shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#0891B2]">
                Autorización docente requerida
              </p>
              <h1 className="text-xl font-bold text-[#0B1F3A] mt-0.5">
                Desbloquear Calificador IA
              </h1>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Sesión verificada como <span className="font-semibold text-[#0B1F3A]">{profile.email}</span>.
                Ingresa tu {qrConfig.secretMode === 'pin' ? 'PIN numérico privado' : 'contraseña privada QR'} para
                autorizar el escaneo y la calificación por 15 minutos.
              </p>
            </div>
          </div>

          {initialQrToken && (
            <div className="p-3.5 rounded-xl bg-[#1D63FF]/5 border border-[#1D63FF]/25 text-xs text-[#0B1F3A] flex items-start gap-2.5">
              <QrCode className="w-4 h-4 text-[#1D63FF] shrink-0 mt-0.5" />
              <span>
                Código QR detectado (<span className="font-mono font-bold">{initialQrToken}</span>). Valida
                tu clave privada para verificar que te pertenece y cargar la evaluación.
              </span>
            </div>
          )}

          {isLockedOut ? (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 space-y-2.5">
              <div className="flex items-center gap-2 text-red-800 font-bold text-sm">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>Acceso bloqueado temporalmente</span>
              </div>
              <p className="text-xs text-red-700 leading-relaxed">
                Se superó el límite de intentos fallidos ({qrConfig.maxAttempts}). Por seguridad, el
                Calificador IA permanecerá bloqueado durante:
              </p>
              <p className="text-2xl font-mono tabular-nums font-bold text-red-800">
                {formatCountdown(remainingLockMs)}
              </p>
              <p className="text-xs text-red-700">
                Si olvidaste tu PIN, puedes restablecerlo de inmediato confirmando tu identidad con Google abajo.
              </p>
            </div>
          ) : (
            <form onSubmit={handleUnlockSubmit} className="space-y-4">
              {unlockError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{unlockError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#0B1F3A]">
                    {qrConfig.secretMode === 'pin'
                      ? 'PIN privado de calificación'
                      : 'Contraseña privada de calificación'}
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    Intentos disponibles: {remainingAttempts} / {qrConfig.maxAttempts}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode={qrConfig.secretMode === 'pin' ? 'numeric' : 'text'}
                    autoComplete="off"
                    autoFocus
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder={
                      qrConfig.secretMode === 'pin' ? 'Ingresa tu PIN (4–8 dígitos)' : 'Ingresa tu contraseña QR'
                    }
                    required
                    className="w-full px-4 py-3 pr-11 rounded-xl border border-slate-200 text-base tracking-widest focus:outline-none focus:border-[#1D63FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Mostrar u ocultar clave"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={verifyingPin || !pinInput.trim()}
                className="w-full py-3 px-4 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {verifyingPin ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                Validar clave y abrir Calificador IA
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowForgotReset((v) => !v)}
              className={`w-full py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                showForgotReset
                  ? 'bg-slate-100 border-slate-300 text-[#0B1F3A]'
                  : 'bg-blue-50 border-blue-200 text-[#1D63FF] hover:bg-blue-100'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
              {showForgotReset
                ? 'Ocultar recuperación de contraseña QR'
                : 'Olvidé mi contraseña o PIN QR (Recuperar acceso)'}
            </button>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => onNavigate('perfil')}
                className="text-xs text-slate-500 hover:text-[#0B1F3A] hover:underline cursor-pointer"
              >
                Ir a Seguridad QR y Celular en Mi Perfil
              </button>
            </div>
          </div>
        </div>

        {showForgotReset && (
          <QrSecuritySettingsCard
            uid={profile.uid}
            userEmail={profile.email}
            userPhone={profile.phone}
            userName={profile.displayName}
            compact
            initialAction="reset"
            onPhoneUpdated={onProfileRefresh}
            onConfigUpdated={(updatedCfg, session) => {
              setQrConfig(updatedCfg);
              setShowForgotReset(false);
              setUnlockError(null);
              if (session) {
                onSessionChange(session);
              }
            }}
          />
        )}
      </div>
    );
  }

  // ============================================================
  // UNLOCKED TEACHER GRADING WORKSPACE
  // ============================================================
  const remainingSessionMs = Math.max(0, (gradingSession?.expiresAtMs || 0) - nowMs);
  const activeEvalContent = activeEvaluation ? (activeEvaluation.content as EvaluationContent) : null;

  const filteredRecords = gradingRecords.filter((rec) => {
    const matchesEval = gradeFilterEvalId === 'all' || rec.evaluationId === gradeFilterEvalId;
    const q = gradeSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      rec.studentLabel.toLowerCase().includes(q) ||
      rec.evaluationTitle.toLowerCase().includes(q) ||
      rec.subject.toLowerCase().includes(q);
    return matchesEval && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Top Protected Session Header */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#06B6D4]">
            <ShieldCheck className="w-4 h-4" />
            <span>Sesión de calificación verificada con PIN · Expira en {formatCountdown(remainingSessionMs)}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold">Calificador IA (Impreso con QR y En Línea)</h1>
          <p className="text-xs sm:text-sm text-blue-200">
            Califica exámenes impresos tomando foto a las hojas con QR o envía el examen en línea por WhatsApp para
            que tus estudiantes respondan desde el celular o computador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void refreshWorkspaceData()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingWorkspaceData ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => void handleLockNow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 text-xs font-semibold text-red-100 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Bloquear ahora
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'calificar', label: 'Impreso (QR y Fotos)', icon: ScanLine },
            { id: 'online', label: 'En Línea (WhatsApp)', icon: Globe },
            { id: 'qrs', label: `Códigos QR (${evaluations.length})`, icon: QrCode },
            { id: 'calificaciones', label: `Calificaciones (${gradingRecords.length})`, icon: ClipboardCheck },
            { id: 'auditoria', label: `Auditoría (${auditLogs.length})`, icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id !== 'calificar') stopCamera();
                setActiveTab(tab.id);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1D63FF] text-white'
                  : 'bg-white border border-slate-200 text-[#0B1F3A] hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {scanStatus && (
        <div
          className={`p-4 rounded-xl border text-xs sm:text-sm flex items-start justify-between gap-3 ${
            scanStatus.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {scanStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{scanStatus.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanStatus(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: SCAN QR & GRADE WITH AI */}
      {activeTab === 'calificar' && (
        <div className="space-y-6">
          {/* QR Scanner + Manual Selector Panel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  1. Identificar evaluación mediante código QR protegido
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Escanea el QR impreso en la portada del examen o selecciona una de tus evaluaciones guardadas.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => void startCameraScanner()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#14335D] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#06B6D4]" />
                    Abrir cámara QR
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Detener cámara
                  </button>
                )}

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Subir imagen del QR
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleQrImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {cameraError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                {cameraError}
              </div>
            )}

            {cameraActive && (
              <div className="rounded-xl overflow-hidden bg-[#061325] border border-slate-200 relative max-w-md mx-auto">
                <video ref={videoRef} playsInline muted className="w-full aspect-square object-cover" />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="w-48 h-48 border-2 border-[#06B6D4] rounded-2xl" />
                </div>
                <p className="text-center text-xs text-blue-100 py-2 bg-[#0B1F3A]">
                  Enfoca el código QR de la evaluación AULALISTA...
                </p>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleResolveQrToken(manualQrInput);
                }}
                className="space-y-1.5"
              >
                <label className="block text-xs font-semibold text-[#0B1F3A]">
                  Verificar código QR o enlace pegado
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualQrInput}
                    onChange={(e) => setManualQrInput(e.target.value)}
                    placeholder="Ej. QR-A7K9M2P4..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:border-[#1D63FF]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Verificar QR
                  </button>
                </div>
              </form>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#0B1F3A]">
                  O cargar directamente desde mis evaluaciones
                </label>
                <div className="flex gap-2">
                  <select
                    value={activeEvaluation?.id || ''}
                    onChange={async (e) => {
                      const evalId = e.target.value;
                      if (!evalId) return;
                      const found = evaluations.find((ev) => ev.id === evalId);
                      if (!found) return;
                      const qr = await getOrCreateEvaluationQr(profile.uid, found);
                      await handleResolveQrToken(qr.qrToken);
                    }}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#1D63FF]"
                  >
                    <option value="">Selecciona una evaluación guardada...</option>
                    {evaluations.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.subject})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {evaluations.length === 0 && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                <span>
                  Aún no tienes evaluaciones guardadas en Mi Biblioteca. Crea una evaluación primero para
                  generar su código QR único.
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('evaluacion')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D63FF] text-white font-semibold shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Crear Evaluación
                </button>
              </div>
            )}
          </div>

          {/* Active Evaluation Grading Form */}
          {activeEvaluation && activeEvalContent && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-semibold text-[#0891B2]">
                    {activeEvaluation.subject} · {activeEvaluation.level} · QR{' '}
                    <span className="font-mono">{activeQrToken}</span>
                  </p>
                  <h2 className="text-lg font-bold text-[#0B1F3A] mt-0.5">{activeEvaluation.title}</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Puntaje total: <span className="font-mono font-semibold">{activeEvalContent.totalPoints} pts</span> ·{' '}
                    {activeEvalContent.multipleChoice.length} selección múltiple, {activeEvalContent.trueFalse.length} V/F,{' '}
                    {activeEvalContent.openQuestions.length} abiertas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetForNextStudent}
                  className="text-xs font-semibold text-slate-600 hover:text-[#0B1F3A] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer self-start"
                >
                  Limpiar para otro estudiante
                </button>
              </div>

              {/* Step 2: Auto-Grading-First Multi-Page Photo Capture */}
              <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3A]">
                      2. Sube las hojas respondidas y la app califica automáticamente
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Toma foto a cada hoja respondida del estudiante (hasta {MAX_SHEET_PAGES} hojas por examen). La IA lee las respuestas marcadas y escritas a mano y calcula la nota sola.
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold text-[#1D63FF] bg-white border border-blue-200 px-3 py-1 rounded-lg self-start sm:self-center shrink-0">
                    {sheetImages.length} / {MAX_SHEET_PAGES} hojas
                  </span>
                </div>

                {/* Optional Student Name */}
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Nombre del estudiante{' '}
                    <span className="font-normal text-slate-500">
                      (opcional — si lo dejas vacío, la IA intenta leerlo en la hoja)
                    </span>
                  </label>
                  <input
                    type="text"
                    value={studentLabel}
                    onChange={(e) => {
                      setStudentLabel(e.target.value);
                      setDetectedNameUsed(false);
                    }}
                    placeholder="Ej. María Fernanda López · Grado 10A (o déjalo en blanco)"
                    maxLength={120}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1D63FF]"
                  />
                </div>

                {/* Camera + Multi-File Gallery Action Buttons */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <label
                    className={`flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-xl border-2 border-dashed text-xs sm:text-sm font-semibold transition-colors ${
                      sheetImages.length >= MAX_SHEET_PAGES || processingPhotos
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-[#1D63FF] bg-white hover:bg-blue-50 text-[#0B1F3A] cursor-pointer'
                    }`}
                  >
                    <Camera className="w-4 h-4 text-[#1D63FF] shrink-0" />
                    <span>
                      {sheetImages.length === 0
                        ? 'Tomar foto de Hoja 1 (Cámara)'
                        : `Tomar foto de Hoja ${sheetImages.length + 1} (Cámara)`}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={sheetImages.length >= MAX_SHEET_PAGES || processingPhotos}
                      onChange={handleAddSheetPhotos}
                      className="hidden"
                    />
                  </label>

                  <label
                    className={`flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-xl border-2 border-dashed text-xs sm:text-sm font-semibold transition-colors ${
                      sheetImages.length >= MAX_SHEET_PAGES || processingPhotos
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-slate-300 bg-white hover:border-[#0891B2] hover:bg-cyan-50/40 text-[#0B1F3A] cursor-pointer'
                    }`}
                  >
                    <FileImage className="w-4 h-4 text-[#0891B2] shrink-0" />
                    <span>Subir varias hojas desde galería</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={sheetImages.length >= MAX_SHEET_PAGES || processingPhotos}
                      onChange={handleAddSheetPhotos}
                      className="hidden"
                    />
                  </label>
                </div>

                {processingPhotos && (
                  <div className="flex items-center gap-2 text-xs font-medium text-[#1D63FF]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Optimizando fotografías para lectura rápida y nítida...
                  </div>
                )}

                {/* Uploaded Pages Numbered Grid */}
                {sheetImages.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0B1F3A]">
                        Hojas cargadas en orden de lectura:
                      </p>
                      <button
                        type="button"
                        onClick={() => setSheetImages([])}
                        className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
                      >
                        Quitar todas
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                      {sheetImages.map((img, idx) => (
                        <div
                          key={img.id}
                          className="relative rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                        >
                          <div className="relative aspect-[3/4] bg-slate-100">
                            <img
                              src={img.previewUrl}
                              alt={`Hoja ${idx + 1} del examen`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-[#0B1F3A]/90 text-white text-[10px] font-bold">
                              Hoja {idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveSheetPhoto(img.id)}
                              title={`Quitar hoja ${idx + 1}`}
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-red-600 hover:bg-red-700 text-white flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {sheetImages.length > 1 && (
                            <div className="flex items-center justify-between px-1.5 py-1 bg-slate-50 border-t border-slate-100">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveSheetPhoto(idx, -1)}
                                title="Mover hoja a la izquierda"
                                className="p-1 rounded text-slate-600 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                              <span className="text-[10px] font-mono text-slate-500">
                                {idx + 1}/{sheetImages.length}
                              </span>
                              <button
                                type="button"
                                disabled={idx === sheetImages.length - 1}
                                onClick={() => handleMoveSheetPhoto(idx, 1)}
                                title="Mover hoja a la derecha"
                                className="p-1 rounded text-slate-600 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Primary Auto-Grade CTA right below photos */}
                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-blue-200/70">
                  <p className="text-xs text-slate-600">
                    Consume 1 crédito de IA sin importar si subes 1 o hasta {MAX_SHEET_PAGES} hojas del mismo estudiante.
                  </p>
                  <button
                    type="button"
                    disabled={gradingLoading || processingPhotos}
                    onClick={() => void handleRunAiGrading()}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer shrink-0"
                  >
                    {gradingLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {gradingLoading
                      ? `Leyendo y calificando ${sheetImages.length > 0 ? `${sheetImages.length} hoja(s)` : 'examen'}...`
                      : sheetImages.length > 0
                        ? `Calificar automáticamente (${sheetImages.length} ${sheetImages.length === 1 ? 'hoja' : 'hojas'})`
                        : 'Calificar automáticamente con IA'}
                  </button>
                </div>
              </div>

              {/* Collapsible Manual Input / Override Accordion */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowManualInputs((prev) => !prev)}
                  className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-xs font-bold text-[#0B1F3A]">
                      ¿Prefieres digitar o corregir respuestas manualmente? (Opcional)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Si ya subiste las fotos arriba, no necesitas llenar nada aquí: la app lee y califica todas las preguntas por ti.
                    </p>
                  </div>
                  {showManualInputs ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>

                {showManualInputs && (
                  <div className="p-4 sm:p-5 space-y-6 bg-white border-t border-slate-200">
                    {/* Multiple Choice Input Grid */}
                    {activeEvalContent.multipleChoice.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-[#0B1F3A]">
                          Parte I: Respuestas de selección múltiple
                        </h3>
                        <div className="grid sm:grid-cols-2 gap-3">
                          {activeEvalContent.multipleChoice.map((q) => {
                            const currentVal = mcAnswers[String(q.number)] || '';
                            return (
                              <div key={q.number} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                                <p className="text-xs font-semibold text-[#0B1F3A]">
                                  {q.number}. {q.question}{' '}
                                  <span className="font-mono text-slate-500">({q.points} pts)</span>
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {q.options.map((opt, idx) => {
                                    const letter = ['A', 'B', 'C', 'D', 'E'][idx] || String(idx + 1);
                                    const selected = currentVal === opt;
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() =>
                                          setMcAnswers((prev) => ({
                                            ...prev,
                                            [String(q.number)]: selected ? '' : opt,
                                          }))
                                        }
                                        title={opt}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                          selected
                                            ? 'bg-[#1D63FF] text-white border-[#1D63FF]'
                                            : 'bg-white text-[#0B1F3A] border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        {letter}
                                      </button>
                                    );
                                  })}
                                </div>
                                {currentVal && (
                                  <p className="text-[11px] text-slate-600 truncate">Marcada: {currentVal}</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* True / False Input Grid */}
                    {activeEvalContent.trueFalse.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-[#0B1F3A]">Parte II: Verdadero o Falso</h3>
                        <div className="space-y-2">
                          {activeEvalContent.trueFalse.map((tf) => {
                            const val = tfAnswers[String(tf.number)] || '';
                            return (
                              <div
                                key={tf.number}
                                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <p className="text-xs text-[#0B1F3A] flex-1">
                                  <span className="font-bold">{tf.number}.</span> {tf.statement}{' '}
                                  <span className="font-mono text-slate-500">({tf.points} pts)</span>
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                  {(['Verdadero', 'Falso'] as const).map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() =>
                                        setTfAnswers((prev) => ({
                                          ...prev,
                                          [String(tf.number)]: val === opt ? '' : opt,
                                        }))
                                      }
                                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                        val === opt
                                          ? 'bg-[#1D63FF] text-white border-[#1D63FF]'
                                          : 'bg-white text-[#0B1F3A] border-slate-200 hover:bg-slate-100'
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Open Questions Inputs */}
                    {activeEvalContent.openQuestions.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-[#0B1F3A]">Parte III: Preguntas abiertas</h3>
                        <div className="space-y-3">
                          {activeEvalContent.openQuestions.map((oq) => (
                            <div key={oq.number} className="space-y-1.5">
                              <label className="block text-xs font-semibold text-[#0B1F3A]">
                                {oq.number}. {oq.question}{' '}
                                <span className="font-mono text-slate-500">({oq.points} pts)</span>
                              </label>
                              <textarea
                                rows={2}
                                value={openAnswers[String(oq.number)] || ''}
                                onChange={(e) =>
                                  setOpenAnswers((prev) => ({
                                    ...prev,
                                    [String(oq.number)]: e.target.value,
                                  }))
                                }
                                placeholder="Solo si deseas escribir o corregir manualmente esta respuesta..."
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1D63FF]"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        disabled={gradingLoading || processingPhotos}
                        onClick={() => void handleRunAiGrading()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                      >
                        {gradingLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        {gradingLoading ? 'Calificando...' : 'Calificar con respuestas ingresadas'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Latest AI Grading Result Card */}
          {latestResult && (
            <div className="bg-white rounded-2xl border-2 border-emerald-200 p-5 sm:p-6 space-y-5 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    Calificación completada y guardada en tu historial
                  </p>
                  <h3 className="text-lg font-bold text-[#0B1F3A] mt-0.5">
                    {studentLabel || 'Estudiante'} · {activeEvaluation?.title}
                  </h3>
                  {detectedNameUsed && (
                    <p className="text-xs text-[#0891B2] font-medium mt-0.5">
                      Nombre detectado automáticamente en las hojas del examen.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-[11px] text-slate-500">Puntaje</p>
                    <p className="text-lg font-mono tabular-nums font-bold text-[#0B1F3A]">
                      {latestResult.scoreEarned} / {latestResult.totalPoints} ({latestResult.percentage}%)
                    </p>
                  </div>
                  <div className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-center">
                    <p className="text-[10px] text-blue-200 uppercase">Nota (0–5)</p>
                    <p className="text-2xl font-mono tabular-nums font-bold text-[#06B6D4]">
                      {latestResult.gradeScale5.toFixed(1)}
                    </p>
                  </div>
                </div>
              </div>

              {/* 1-Click Send Grade to "Mis Estudiantes y Notas" */}
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpenCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B1F3A]">
                      Enviar esta nota a «Mis Estudiantes y Notas» con 1 clic
                    </h4>
                  </div>
                  {autoMatchedStudentId && selectedStudentId === autoMatchedStudentId && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <UserCheck className="w-3.5 h-3.5" />
                      Estudiante detectado en tu lista
                    </span>
                  )}
                </div>

                {teacherStudents.length === 0 ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                    <span>
                      Aún no has creado cursos o estudiantes en tu planilla. Cuando los registres, podrás pasar las notas desde aquí en un clic.
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('estudiantes')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold shrink-0 cursor-pointer self-start sm:self-auto"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Ir a Mis Estudiantes
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Curso</label>
                        <select
                          value={selectedCourseId}
                          onChange={(e) => {
                            setSelectedCourseId(e.target.value);
                            setSelectedStudentId('');
                            setGradebookSentInfo(null);
                            setGradebookError(null);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#1D63FF]"
                        >
                          <option value="">Todos los cursos</option>
                          {teacherCourses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.subject})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Estudiante
                        </label>
                        <select
                          value={selectedStudentId}
                          onChange={(e) => {
                            setSelectedStudentId(e.target.value);
                            setGradebookSentInfo(null);
                            setGradebookError(null);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#1D63FF]"
                        >
                          <option value="">Selecciona el estudiante...</option>
                          {studentsInSelectedCourse.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.fullName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Período
                          </label>
                          <select
                            value={selectedPeriod}
                            onChange={(e) => setSelectedPeriod(e.target.value as AcademicPeriod)}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#1D63FF]"
                          >
                            <option value="P1">P1</option>
                            <option value="P2">P2</option>
                            <option value="P3">P3</option>
                            <option value="P4">P4</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Peso %
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={gradeWeight}
                            onChange={(e) => setGradeWeight(Number(e.target.value))}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono focus:outline-none focus:border-[#1D63FF]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={sendingToGradebook || !selectedStudentId}
                        onClick={() => void handleSendGradeToStudentBook()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        {sendingToGradebook ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {sendingToGradebook
                          ? 'Guardando en planilla...'
                          : `Guardar nota (${latestResult.gradeScale5.toFixed(1)}) en planilla`}
                      </button>

                      <button
                        type="button"
                        onClick={handleResetForNextStudent}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#14335D] text-white text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#06B6D4]" />
                        Calificar siguiente estudiante
                      </button>
                    </div>

                    {gradebookSentInfo && (
                      <div className="p-2.5 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{gradebookSentInfo}</span>
                      </div>
                    )}

                    {gradebookError && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                        {gradebookError}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 leading-relaxed">
                <p className="text-xs font-bold text-[#0B1F3A] mb-1">Retroalimentación general</p>
                {latestResult.overallFeedback}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Detalle por pregunta
                </h4>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {latestResult.itemResults.map((item, idx) => (
                    <div key={`${item.section}-${item.number}-${idx}`} className="p-3.5 bg-white text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0B1F3A]">
                          {item.section === 'multipleChoice'
                            ? `Selección múltiple #${item.number}`
                            : item.section === 'trueFalse'
                            ? `Verdadero/Falso #${item.number}`
                            : `Pregunta abierta #${item.number}`}
                        </span>
                        <span
                          className={`font-mono tabular-nums font-bold ${
                            item.isCorrect ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {item.pointsEarned} / {item.maxPoints} pts
                        </span>
                      </div>
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Estudiante:</span>{' '}
                        {item.studentAnswer || 'Sin respuesta'} ·{' '}
                        <span className="font-semibold text-slate-700">Esperada:</span> {item.expectedAnswer}
                      </p>
                      <p className="text-slate-500">{item.feedback}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom Fast Next-Student CTA */}
              <div className="pt-2 flex justify-end border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleResetForNextStudent}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#14335D] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#06B6D4]" />
                  Calificar siguiente estudiante (mismo QR)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MANAGE EVALUATION QR CODES */}
      {activeTab === 'qrs' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  Códigos QR únicos por evaluación
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cada QR queda vinculado únicamente a tu cuenta y a esa evaluación. Nunca contiene respuestas
                  ni datos privados.
                </p>
              </div>
            </div>

            {evaluations.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <p className="text-sm font-semibold text-[#0B1F3A]">
                  Aún no has creado evaluaciones en Mi Biblioteca
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('evaluacion')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Crear primera evaluación
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {evaluations.map((ev) => {
                  const activeQr = evaluationQrs.find(
                    (q) => q.evaluationId === ev.id && q.status === 'active'
                  );
                  const busy = qrBusyId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0B1F3A] truncate">{ev.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {ev.subject} · {ev.level}
                        </p>
                        {activeQr ? (
                          <p className="text-xs font-mono font-semibold text-[#0891B2] mt-1">
                            QR activo: {activeQr.qrToken}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 mt-1">Sin código QR activo</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleGenerateOrShowQr(ev)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#14335D] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                          {activeQr ? 'Ver QR' : 'Generar QR'}
                        </button>

                        {activeQr && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('calificar');
                                void handleResolveQrToken(activeQr.qrToken);
                              }}
                              className="px-3 py-2 rounded-lg bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold cursor-pointer"
                            >
                              Calificar
                            </button>

                            {confirmRevokeToken === activeQr.qrToken ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRotateQr(ev, activeQr.qrToken)}
                                  className="px-2.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Rotar QR
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRevokeOnly(activeQr)}
                                  className="px-2.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Revocar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRevokeToken(null)}
                                  className="px-2 py-2 rounded-lg bg-slate-100 text-slate-600 text-xs cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeToken(activeQr.qrToken)}
                                className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-600 text-xs font-semibold cursor-pointer"
                              >
                                Revocar / Rotar
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* QR Preview Side Panel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 self-start">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Vista previa del código QR</h3>
            {qrPreview ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center">
                  <img
                    src={qrPreview.dataUrl}
                    alt={`Código QR ${qrPreview.qr.qrToken}`}
                    className="w-52 h-52 rounded-lg bg-white p-2 border border-slate-200"
                  />
                  <p className="mt-3 font-mono font-bold text-sm text-[#0B1F3A]">
                    {qrPreview.qr.qrToken}
                  </p>
                  <p className="text-xs text-slate-500 text-center mt-0.5">
                    {qrPreview.qr.evaluationTitle}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 space-y-1">
                  <p className="font-bold">Contenido verificado del QR:</p>
                  <p className="font-mono break-all text-[10px]">
                    {buildEvaluationQrUrl(qrPreview.qr.qrToken)}
                  </p>
                  <p className="pt-1">
                    Sin contraseñas, sin respuestas correctas, sin solucionarios ni datos personales.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadQrPng(qrPreview.qr, qrPreview.dataUrl)}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Descargar imagen PNG del QR
                </button>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 space-y-2">
                <QrCode className="w-8 h-8 mx-auto text-slate-400" />
                <p>Selecciona "Generar QR" o "Ver QR" en cualquiera de tus evaluaciones para previsualizarlo o descargarlo.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRIVATE GRADING RECORDS */}
      {activeTab === 'calificaciones' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Historial privado de calificaciones
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Solo tú puedes consultar y administrar las notas generadas en tus evaluaciones.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={gradeFilterEvalId}
                onChange={(e) => setGradeFilterEvalId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="all">Todas las evaluaciones</option>
                {evaluations.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={gradeSearch}
                onChange={(e) => setGradeSearch(e.target.value)}
                placeholder="Buscar estudiante..."
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#1D63FF]"
              />
            </div>
          </div>

          {filteredRecords.length === 0 ? (
            <div className="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
              No hay calificaciones registradas con los filtros actuales.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {filteredRecords.map((rec) => {
                const expanded = expandedRecordId === rec.id;
                return (
                  <div key={rec.id} className="bg-white">
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0B1F3A]">{rec.studentLabel}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {rec.evaluationTitle} · {rec.subject}
                          {rec.qrToken ? ` · ${rec.qrToken}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <div className="text-right">
                          <p className="text-sm font-mono tabular-nums font-bold text-[#0B1F3A]">
                            {rec.gradeScale5.toFixed(1)} / 5.0
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500">
                            {rec.scoreEarned}/{rec.totalPoints} pts ({rec.percentage}%)
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandedRecordId(expanded ? null : rec.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0B1F3A] cursor-pointer"
                        >
                          {expanded ? 'Ocultar detalle' : 'Ver detalle'}
                        </button>

                        {confirmDeleteRecordId === rec.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteRecord(rec.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRecordId(null)}
                              className="px-2 py-1.5 rounded-lg bg-slate-100 text-xs text-slate-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRecordId(rec.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            aria-label="Eliminar calificación"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {expanded && (
                      <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50 space-y-3 text-xs">
                        <p className="text-slate-700 leading-relaxed">
                          <span className="font-bold text-[#0B1F3A]">Retroalimentación:</span>{' '}
                          {rec.overallFeedback}
                        </p>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {rec.itemResults.map((it, idx) => (
                            <div
                              key={`${rec.id}-${idx}`}
                              className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-0.5"
                            >
                              <div className="flex items-center justify-between font-semibold text-[#0B1F3A]">
                                <span>
                                  {it.section === 'multipleChoice'
                                    ? `SM #${it.number}`
                                    : it.section === 'trueFalse'
                                    ? `V/F #${it.number}`
                                    : `Abierta #${it.number}`}
                                </span>
                                <span className="font-mono tabular-nums">
                                  {it.pointsEarned}/{it.maxPoints} pts
                                </span>
                              </div>
                              <p className="text-slate-600">Resp: {it.studentAnswer || '—'}</p>
                              <p className="text-slate-500">{it.feedback}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: IMMUTABLE SECURITY AUDIT LOG */}
      {activeTab === 'auditoria' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Registro de auditoría de seguridad QR
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bitácora inmutable de accesos al Calificador IA, intentos fallidos, bloqueos temporales,
                cambios de PIN y escaneos QR.
              </p>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
              Aún no se registran eventos de seguridad QR.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3.5 font-semibold">Fecha y hora</th>
                    <th className="py-2.5 px-3.5 font-semibold">Evento</th>
                    <th className="py-2.5 px-3.5 font-semibold">QR</th>
                    <th className="py-2.5 px-3.5 font-semibold">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="bg-white">
                      <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {log.createdAt?.toDate
                          ? log.createdAt.toDate().toLocaleString('es-CO', {
                              year: 'numeric',
                              month: 'short',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Reciente'}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            log.severity === 'alert'
                              ? 'text-red-700'
                              : log.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-[#0B1F3A]'
                          }`}
                        >
                          {AUDIT_LABELS[log.eventType] || log.eventType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                        {log.qrToken || '—'}
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: ONLINE EXAM BY WHATSAPP LINK */}
      {activeTab === 'online' && gradingSession && (
        <OnlineExamsPanel
          profile={profile}
          evaluations={evaluations}
          gradingSession={gradingSession}
          teacherCourses={teacherCourses}
          teacherStudents={teacherStudents}
          onStudentsUpdated={setTeacherStudents}
          onGradingRecordSaved={(record) => {
            setGradingRecords((prev) => [record, ...prev]);
            void listQrAuditLogs(profile.uid).then(setAuditLogs).catch(() => {});
          }}
          onProfileRefresh={onProfileRefresh}
          onSessionExpired={() => onSessionChange(null)}
          onNavigateToCreateEval={() => onNavigate('evaluacion')}
          onOpenGradingRecord={(recordId) => {
            setExpandedRecordId(recordId);
            setActiveTab('calificaciones');
          }}
        />
      )}
    </div>
  );
};
