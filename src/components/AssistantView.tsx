import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { AlertCircle, Loader2, Send, Trash2 } from 'lucide-react';
import {
  DEFAULT_SUBJECTS,
  getNextRenewalDateLabel,
  OTHER_SUBJECT_OPTION,
} from '../constants/education';
import { askEducationalAssistant } from '../services/aiService';
import {
  checkAndRenewMonthlyQuota,
  clearChatHistory,
  fetchAuthoritativeServerTime,
  incrementUserUsageAndLog,
  listChatMessages,
  saveChatMessage,
  updateUserPreferences,
} from '../services/firestoreService';
import type { AssistantMessage, ServerTimeInfo, UserProfile } from '../types';

interface AssistantViewProps {
  profile: UserProfile;
  serverTime?: ServerTimeInfo | null;
  onProfileRefresh: () => Promise<void>;
}

const QUICK_PROMPTS = [
  'Explícame cómo enseñar fracciones a niños de primaria usando situaciones cotidianas.',
  'Propón 3 dinámicas participativas de 15 minutos para iniciar una clase de historia.',
  'Dame estrategias para evaluar pensamiento crítico sin usar solo pruebas memorísticas.',
  'Ayúdame a adaptar una clase de ciencias para un grupo con diferentes ritmos de aprendizaje.',
];

export const AssistantView: React.FC<AssistantViewProps> = ({
  profile,
  serverTime,
  onProfileRefresh,
}) => {
  const savedCustomSubjects = (profile.customSubjects || []).filter(
    (s) => s && s !== OTHER_SUBJECT_OPTION && !DEFAULT_SUBJECTS.includes(s)
  );
  const allSubjects = Array.from(
    new Set(['Todas las materias', ...DEFAULT_SUBJECTS, ...savedCustomSubjects])
  );
  const [selectedSubject, setSelectedSubject] = useState(allSubjects[0]);
  const [customSubject, setCustomSubject] = useState('');
  const isOtherSelected = selectedSubject === OTHER_SUBJECT_OPTION;
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - profile.aiUsedCount);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingHistory(true);
      try {
        const list = await listChatMessages(profile.uid);
        if (active) setMessages(list);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar el historial.');
        }
      } finally {
        if (active) setLoadingHistory(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride?: string) => {
    const cleanText = (textOverride ?? input).trim();
    if (!cleanText || sending) return;
    setError(null);

    if (profile.licenseStatus === 'revoked') {
      setError('Tu licencia está suspendida. Comunícate con soporte al 310 570 5568.');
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
          ? `Has utilizado tus ${activeTotal} créditos de este mes. Tu cupo se renovará automáticamente el ${nextRenewalLabel}.`
          : 'Has agotado tus consultas de prueba gratuita. Activa tu Licencia Vitalicia Personal en Mi Perfil.'
      );
      return;
    }

    const effectiveSubject = (
      isOtherSelected ? customSubject.trim() : selectedSubject.trim()
    ).slice(0, 100);
    if (isOtherSelected && !effectiveSubject) {
      setError('Escribe el nombre de la asignatura, oficio o especialidad antes de enviar tu consulta.');
      return;
    }

    setSending(true);
    setInput('');
    try {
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
          // Never block assistant conversation if profile preference update fails
        }
      }

      const savedUserMsg = await saveChatMessage(activeProfile.uid, 'user', cleanText, effectiveSubject);
      const nextHistory = [...messages, savedUserMsg];
      setMessages(nextHistory);

      const reply = await askEducationalAssistant({
        message: cleanText,
        subject: effectiveSubject,
        level: activeProfile.defaultLevel,
        history: nextHistory.slice(-10).map((m) => ({ role: m.role, text: m.text })),
      });

      const savedAssistantMsg = await saveChatMessage(activeProfile.uid, 'assistant', reply, effectiveSubject);
      setMessages((prev) => [...prev, savedAssistantMsg]);

      await incrementUserUsageAndLog(activeProfile, 'asistente', effectiveSubject, activeProfile.defaultLevel);
      await onProfileRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible consultar al Asistente.');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    if (messages.length === 0) return;
    try {
      await clearChatHistory(messages);
      setMessages([]);
      setConfirmClear(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo limpiar la conversación.');
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] md:h-[calc(100vh-6rem)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-[#0891B2]">Conversación pedagógica con Gemini</p>
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Asistente Educativo IA</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Asignatura o especialidad de enfoque"
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-medium text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
          >
            {allSubjects.map((s) => (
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
              value={customSubject}
              onChange={(e) => setCustomSubject(e.target.value)}
              aria-label="Escribe tu especialidad personalizada"
              placeholder="Especialidad * (ej: Mecánica Diesel)"
              className="px-3 py-2 rounded-xl bg-white border border-[#1D63FF] text-xs text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#1D63FF] w-56"
            />
          )}

          {messages.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-medium text-slate-600 hover:text-red-600 hover:border-red-200 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Chat Transcript */}
      <div className="flex-1 overflow-y-auto py-5 space-y-4">
        {loadingHistory ? (
          <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Cargando tus conversaciones previas...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-6 text-center space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                ¿Qué deseas preparar o consultar hoy, {profile.displayName.split(' ')[0]}?
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Pide explicaciones didácticas, ideas de actividades, adaptaciones curriculares o ejemplos reales para cualquier asignatura.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-[#1D63FF] text-xs sm:text-sm text-slate-700 leading-relaxed transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-3xl rounded-2xl px-5 py-4 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-white border border-slate-200 text-slate-800'
                }`}
              >
                <p
                  className={`text-[11px] font-medium mb-1.5 ${
                    msg.role === 'user' ? 'text-blue-200' : 'text-[#0891B2]'
                  }`}
                >
                  {msg.role === 'user' ? `Tú · ${msg.subject}` : 'Asistente Educativo AULALISTA'}
                </p>
                {msg.role === 'assistant' ? (
                  <div className="prose prose-sm prose-slate max-w-none space-y-2 [&>ul]:list-disc [&>ul]:pl-5 [&>ol]:list-decimal [&>ol]:pl-5 [&>h1]:font-display [&>h2]:font-display [&>h3]:font-display [&>h3]:font-bold [&>h3]:text-[#0B1F3A]">
                    <ReactMarkdown>{msg.text}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 text-sm text-slate-600 flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-[#1D63FF]" />
              <span>Elaborando recomendación pedagógica...</span>
            </div>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {error && (
        <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Message Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="pt-3 border-t border-slate-200 flex items-end gap-3"
      >
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
          placeholder="Escribe tu pregunta pedagógica, tema o actividad a planear..."
          className="flex-1 px-4 py-3 rounded-2xl bg-white border border-slate-300 text-sm text-[#0F172A] resize-none focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim() || remainingQuota <= 0}
          className="h-12 px-5 rounded-2xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Enviar</span>
        </button>
      </form>
    </div>
  );
};
