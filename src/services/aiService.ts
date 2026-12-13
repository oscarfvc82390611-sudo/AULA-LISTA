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

async function parseApiJsonResponse<T extends { error?: string }>(
  res: Response,
  fallbackMessage: string
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status === 504) {
      throw new Error(
        'La generación tardó más de lo esperado en el servidor. Intenta nuevamente en unos segundos o usa Plantilla Inteligente (0 créditos).'
      );
    }
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        'El servicio de IA (/api/ai) no está activo en este dominio. Verifica el despliegue completo en Vercel y la variable GEMINI_API_KEY.'
      );
    }
    throw new Error(fallbackMessage);
  }
  const payload = (await res.json().catch(() => ({}))) as T;
  if (!res.ok) {
    throw new Error(payload.error || fallbackMessage);
  }
  return payload;
}

export async function generateEducationalMaterial(
  moduleType: ModuleType,
  config: ActivityConfig
): Promise<MaterialContent> {
  const headers = await getAuthHeaders();
  let res: Response;
  try {
    res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ moduleType, config }),
    });
  } catch {
    throw new Error(
      'No se pudo conectar con el servidor de IA. Revisa tu conexión a internet e intenta nuevamente.'
    );
  }

  const payload = await parseApiJsonResponse<{ content?: MaterialContent; error?: string }>(
    res,
    'No fue posible generar el material educativo. Intenta nuevamente.'
  );

  if (!payload.content) {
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
  let res: Response;
  try {
    res = await fetch('/api/ai/assistant', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error(
      'No se pudo conectar con el Asistente Educativo IA. Revisa tu conexión e intenta nuevamente.'
    );
  }

  const payload = await parseApiJsonResponse<{ reply?: string; error?: string }>(
    res,
    'No se pudo obtener respuesta del Asistente Educativo IA.'
  );

  if (!payload.reply) {
    throw new Error(payload.error || 'No se pudo obtener respuesta del Asistente Educativo IA.');
  }

  return payload.reply;
}
