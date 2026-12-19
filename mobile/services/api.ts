import type { AnalyzeResponse, AppSettings, HealthStatus } from '../types';

const SUPPORTED_URL_REGEX =
  /https?:\/\/[^\s<>"{}|\\^`[\]]*(tiktok\.com|youtube\.com|youtu\.be|instagram\.com)[^\s<>"{}|\\^`[\]]*/i;

export function extractSupportedUrl(text: string): string | null {
  const match = text.match(SUPPORTED_URL_REGEX);
  if (!match) return null;
  return match[0].replace(/[.,!?;:)\]]+$/, '');
}

export async function checkServerHealth(
  apiBaseUrl: string
): Promise<HealthStatus> {
  const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch(`${cleanBase}/health`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Сервер відповів зі статусом ${res.status}`);
    }
    return (await res.json()) as HealthStatus;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Сервер не відповів вчасно. Якщо це безкоштовний Render/Hugging Face, спробуйте ще раз за 10 секунд.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzeVideoUrl(
  url: string,
  settings: AppSettings,
  extraText?: string
): Promise<AnalyzeResponse> {
  const cleanBase = settings.apiBaseUrl.trim().replace(/\/+$/, '');
  const controller = new AbortController();
  // Free cloud cold start + video download + Gemini + Goodreads can take up to 90s
  const timer = setTimeout(() => controller.abort(), 110_000);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.geminiApiKey.trim()) {
    headers['X-Gemini-Api-Key'] = settings.geminiApiKey.trim();
  }

  try {
    const res = await fetch(`${cleanBase}/api/analyze`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        url: url.trim(),
        extraText: extraText?.trim() || undefined,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        typeof data?.error === 'string'
          ? data.error
          : `Помилка сервера (${res.status})`
      );
    }

    return data as AnalyzeResponse;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Час очікування вичерпано. Спробуйте ще раз (безкоштовний сервер міг прокидатися після паузи).'
      );
    }
    if (err instanceof TypeError) {
      throw new Error(
        `Не вдалося підключитися до сервера (${cleanBase}). Перевірте адресу сервера у вкладці «Налаштування».`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
