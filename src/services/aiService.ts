import { auth } from '../lib/firebase';
import type { ActivityConfig, MaterialContent, ModuleType } from '../types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión para usar las herramientas de inteligencia artificial.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function checkApiHealth(): Promise<{ status: string; geminiConfigured: boolean }> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('No se pudo verificar el estado del servidor.');
  }
  return res.json();
}

export async function generateEducationalMaterial(
  moduleType: ModuleType,
  config: ActivityConfig
): Promise<MaterialContent> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ moduleType, config }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    content?: MaterialContent;
    error?: string;
  };

  if (!res.ok || !payload.content) {
    throw new Error(payload.error || 'No fue posible generar el material educativo. Intenta nuevamente.');
  }

  return payload.content;
}

export async function askEducationalAssistant(params: {
  message: string;
  subject: string;
  level: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<string> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/assistant', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    reply?: string;
    error?: string;
  };

  if (!res.ok || !payload.reply) {
    throw new Error(payload.error || 'No se pudo obtener respuesta del Asistente Educativo IA.');
  }

  return payload.reply;
}
