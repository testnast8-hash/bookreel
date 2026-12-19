import type { VideoPlatform } from '../types.js';

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

/**
 * Extracts the first HTTP(S) URL from arbitrary shared text
 * (TikTok and Instagram share sheets often prepend captions before the URL).
 */
export function extractUrlFromText(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const matches = trimmed.match(URL_REGEX);
  if (matches && matches.length > 0) {
    return matches[0].replace(/[.,!?;:)\]]+$/, '');
  }

  // Handle bare domains without protocol (e.g. vm.tiktok.com/abc)
  if (/^(www\.|m\.|vm\.|vt\.)?(tiktok\.com|youtube\.com|youtu\.be|instagram\.com)\/\S+/i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return null;
}

export function detectPlatform(urlStr: string): VideoPlatform {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return 'tiktok';
    }
    if (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be'
    ) {
      return 'youtube';
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      return 'instagram';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function isSupportedVideoUrl(urlStr: string): boolean {
  return detectPlatform(urlStr) !== 'unknown';
}

export function extractYouTubeVideoId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      return parsed.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host.includes('youtube.com')) {
      if (parsed.pathname.startsWith('/shorts/')) {
        return parsed.pathname.split('/')[2] || null;
      }
      if (parsed.pathname.startsWith('/embed/')) {
        return parsed.pathname.split('/')[2] || null;
      }
      return parsed.searchParams.get('v');
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves shortened redirect URLs like vm.tiktok.com or vt.tiktok.com.
 */
export async function resolveRedirectUrl(urlStr: string): Promise<string> {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    const needsResolve =
      host.startsWith('vm.tiktok.com') ||
      host.startsWith('vt.tiktok.com') ||
      host === 't.co' ||
      (host.includes('tiktok.com') && parsed.pathname.startsWith('/t/'));

    if (!needsResolve) return urlStr;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(urlStr, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      });
      // Drain body immediately so sockets are freed
      await res.body?.cancel();
      return res.url || urlStr;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return urlStr;
  }
}
