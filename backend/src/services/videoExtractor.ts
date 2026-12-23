import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as cheerio from 'cheerio';
import { config } from '../config.js';
import type { ExtractedVideoInfo, VideoPlatform } from '../types.js';
import {
  detectPlatform,
  extractYouTubeVideoId,
  resolveRedirectUrl,
} from './urlUtils.js';

const execFileAsync = promisify(execFile);

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let cachedYtDlpAvailable: boolean | null = null;

export async function isYtDlpAvailable(): Promise<boolean> {
  if (cachedYtDlpAvailable === true) return true;
  try {
    await execFileAsync(config.ytdlpPath, ['--version'], { timeout: 20_000 });
    cachedYtDlpAvailable = true;
    return true;
  } catch {
    // Do not permanently cache false: on free-tier cold starts yt-dlp can briefly time out
    return false;
  }
}

function guessMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.mp3':
      return 'audio/mpeg';
    case '.m4a':
      return 'audio/mp4';
    case '.ogg':
    case '.opus':
      return 'audio/ogg';
    case '.wav':
      return 'audio/wav';
    default:
      return 'video/mp4';
  }
}

function cleanVttText(vtt: string): string {
  const lines = vtt
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      if (line === 'WEBVTT') return false;
      if (line.startsWith('Kind:') || line.startsWith('Language:')) return false;
      if (/^\d+$/.test(line)) return false;
      if (/^\d{2}:\d{2}/.test(line) && line.includes('-->')) return false;
      return true;
    })
    .map((line) => line.replace(/<[^>]+>/g, '').trim())
    .filter(Boolean);

  // Deduplicate adjacent repeated caption lines common in auto-captions
  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped[deduped.length - 1] !== line) {
      deduped.push(line);
    }
  }
  return deduped.join(' ').slice(0, 12_000);
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 10_000,
  headers: Record<string, string> = {}
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
        ...headers,
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 10_000
): Promise<T | null> {
  const text = await fetchTextWithTimeout(url, timeoutMs, {
    Accept: 'application/json',
  });
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function extractSubtitleFromYtDlpJson(meta: Record<string, unknown>): Promise<string | undefined> {
  const subMaps = [
    meta.subtitles as Record<string, Array<{ url?: string; ext?: string }>> | undefined,
    meta.automatic_captions as Record<string, Array<{ url?: string; ext?: string }>> | undefined,
  ];

  // Prefer Ukrainian, then original language, then English, then first available
  const preferredLangs = ['uk', 'uk-UA', 'en', 'en-US', 'en-orig'];

  for (const map of subMaps) {
    if (!map || typeof map !== 'object') continue;
    const keys = Object.keys(map);
    if (keys.length === 0) continue;

    const orderedKeys = [
      ...preferredLangs.filter((k) => keys.includes(k)),
      ...keys.filter((k) => !preferredLangs.includes(k)),
    ];

    for (const lang of orderedKeys.slice(0, 3)) {
      const tracks = map[lang];
      if (!Array.isArray(tracks)) continue;
      const vttTrack = tracks.find((t) => t.ext === 'vtt' && t.url) || tracks.find((t) => t.url);
      if (vttTrack?.url) {
        const raw = await fetchTextWithTimeout(vttTrack.url, 8000);
        if (raw) {
          const cleaned = cleanVttText(raw);
          if (cleaned.length > 20) return cleaned;
        }
      }
    }
  }
  return undefined;
}

async function tryYtDlpExtraction(
  normalizedUrl: string,
  platform: VideoPlatform,
  tmpDir: string,
  warnings: string[]
): Promise<Partial<ExtractedVideoInfo> | null> {
  const available = await isYtDlpAvailable();
  if (!available) {
    warnings.push(
      'yt-dlp не встановлено локально — використано полегшений режим витягування метаданих. Для повного аналізу аудіо та кадрів відео запустіть бекенд через Docker (Render / Hugging Face).'
    );
    return null;
  }

  let title = '';
  let description = '';
  let uploader = '';
  let thumbnailUrl: string | undefined;
  let durationSeconds: number | undefined;
  let transcriptText: string | undefined;

  // Step 1: Dump metadata JSON
  try {
    const { stdout } = await execFileAsync(
      config.ytdlpPath,
      [
        '--dump-single-json',
        '--no-playlist',
        '--skip-download',
        '--no-warnings',
        '--socket-timeout',
        '15',
        normalizedUrl,
      ],
      { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 }
    );
    const meta = JSON.parse(stdout) as Record<string, unknown>;
    title = String(meta.title || meta.fulltitle || '');
    description = String(meta.description || '');
    uploader = String(meta.uploader || meta.channel || meta.creator || '');
    thumbnailUrl = typeof meta.thumbnail === 'string' ? meta.thumbnail : undefined;
    durationSeconds = typeof meta.duration === 'number' ? meta.duration : undefined;
    transcriptText = await extractSubtitleFromYtDlpJson(meta);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(`Не вдалося отримати повні метадані через yt-dlp (${msg.slice(0, 120)}).`);
  }

  // Step 2: Download compact video (or audio fallback) so Gemini sees book covers & hears speech
  const maxMb = config.maxVideoMb;
  const outputTemplate = path.join(tmpDir, 'media.%(ext)s');
  let mediaFilePath: string | undefined;
  let mediaMimeType: string | undefined;
  let frameFilePaths: string[] | undefined;
  let extractionMode: 'video' | 'audio' | 'metadata_only' = 'metadata_only';

  const findDownloadedFile = async (): Promise<string | undefined> => {
    const files = await fs.readdir(tmpDir);
    const media = files.find(
      (f) => f.startsWith('media.') && !f.endsWith('.part') && !f.endsWith('.ytdl')
    );
    if (!media) return undefined;
    const full = path.join(tmpDir, media);
    const stat = await fs.stat(full);
    if (stat.size > 0 && stat.size <= (maxMb + 2) * 1024 * 1024) {
      return full;
    }
    return undefined;
  };

  /**
   * For videos > 4MB, avoids slow libx264 re-encoding on low-CPU cloud servers by:
   * 1. Extracting compact 32kbps mono MP3 audio (~1s, ~600KB for 3 min -> 100% of spoken speech!)
   * 2. Sampling up to 8 keyframe JPEGs (~1-2s, ~350KB total -> catches book covers & text overlays!)
   */
  const optimizeLargeVideo = async (
    filePath: string
  ): Promise<{ mediaPath: string; frames?: string[] }> => {
    try {
      const stat = await fs.stat(filePath);
      if (stat.size <= 4 * 1024 * 1024) return { mediaPath: filePath };
      const mime = guessMimeType(filePath);
      if (!mime.startsWith('video/')) return { mediaPath: filePath };

      const audioPath = path.join(tmpDir, 'audio.mp3');
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          filePath,
          '-vn',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '32k',
          '-ac',
          '1',
          '-ar',
          '16000',
          audioPath,
        ],
        { timeout: 25_000, maxBuffer: 5 * 1024 * 1024 }
      );

      const audioStat = await fs.stat(audioPath);
      if (audioStat.size === 0) {
        return { mediaPath: filePath };
      }

      // Also extract up to 8 evenly spaced keyframes for reading book covers on screen
      const frames: string[] = [];
      try {
        const dur = durationSeconds && durationSeconds > 8 ? durationSeconds : 60;
        const interval = Math.max(2, Math.floor(dur / 8));
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            filePath,
            '-vf',
            `fps=1/${interval},scale=480:-2`,
            '-frames:v',
            '8',
            '-q:v',
            '7',
            path.join(tmpDir, 'frame_%02d.jpg'),
          ],
          { timeout: 20_000, maxBuffer: 5 * 1024 * 1024 }
        );
        const dirFiles = (await fs.readdir(tmpDir))
          .filter((f) => f.startsWith('frame_') && f.endsWith('.jpg'))
          .sort();
        for (const f of dirFiles.slice(0, 8)) {
          frames.push(path.join(tmpDir, f));
        }
      } catch {
        // Keyframes are optional bonus — audio alone already captures all spoken titles
      }

      return {
        mediaPath: audioPath,
        frames: frames.length > 0 ? frames : undefined,
      };
    } catch {
      return { mediaPath: filePath };
    }
  };

  // Try compact video download first (great for reading book covers shown in video!)
  try {
    const formatSelector =
      platform === 'youtube'
        ? `best[height<=480][ext=mp4][filesize<${maxMb}M]/best[height<=360][ext=mp4]/worst[ext=mp4]/best[filesize<${maxMb}M]`
        : `best[height<=480][filesize<${maxMb}M]/best[ext=mp4][filesize<${maxMb}M]/worst[ext=mp4]/best`;

    await execFileAsync(
      config.ytdlpPath,
      [
        '-f',
        formatSelector,
        '--max-filesize',
        `${maxMb}M`,
        '--no-playlist',
        '--no-warnings',
        '--socket-timeout',
        '15',
        '-o',
        outputTemplate,
        normalizedUrl,
      ],
      { timeout: 45_000, maxBuffer: 5 * 1024 * 1024 }
    );

    const file = await findDownloadedFile();
    if (file) {
      const optimized = await optimizeLargeVideo(file);
      mediaFilePath = optimized.mediaPath;
      mediaMimeType = guessMimeType(optimized.mediaPath);
      frameFilePaths = optimized.frames;
      extractionMode =
        optimized.frames && optimized.frames.length > 0
          ? 'video'
          : mediaMimeType.startsWith('audio/')
            ? 'audio'
            : 'video';
    }
  } catch {
    // Try audio-only fallback if compact video failed or exceeded size limit
    try {
      await execFileAsync(
        config.ytdlpPath,
        [
          '-f',
          `bestaudio[filesize<${maxMb}M]/bestaudio/worstaudio`,
          '--max-filesize',
          `${maxMb}M`,
          '--no-playlist',
          '--no-warnings',
          '--socket-timeout',
          '15',
          '-o',
          outputTemplate,
          normalizedUrl,
        ],
        { timeout: 35_000, maxBuffer: 5 * 1024 * 1024 }
      );

      const file = await findDownloadedFile();
      if (file) {
        mediaFilePath = file;
        mediaMimeType = guessMimeType(file);
        extractionMode = 'audio';
      }
    } catch {
      warnings.push(
        'Не вдалося завантажити відео/аудіо потік — аналізуємо доступний опис та субтитри.'
      );
    }
  }

  if (!title && !description && !transcriptText && !mediaFilePath) {
    return null;
  }

  return {
    title,
    description,
    uploader,
    thumbnailUrl,
    durationSeconds,
    transcriptText,
    mediaFilePath,
    mediaMimeType,
    frameFilePaths,
    extractionMode,
  };
}

async function extractOpenGraphFallback(
  normalizedUrl: string,
  platform: VideoPlatform
): Promise<Partial<ExtractedVideoInfo>> {
  let title = '';
  let description = '';
  let uploader = '';
  let thumbnailUrl: string | undefined;
  let transcriptText: string | undefined;

  // Platform-specific public oEmbed endpoints (very reliable, free, no API key)
  if (platform === 'tiktok') {
    const oembed = await fetchJsonWithTimeout<{
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    }>(`https://www.tiktok.com/oembed?url=${encodeURIComponent(normalizedUrl)}`);
    if (oembed) {
      title = oembed.title || '';
      description = oembed.title || '';
      uploader = oembed.author_name || '';
      thumbnailUrl = oembed.thumbnail_url;
    }
  } else if (platform === 'youtube') {
    const videoId = extractYouTubeVideoId(normalizedUrl);
    const watchUrl = videoId
      ? `https://www.youtube.com/watch?v=${videoId}`
      : normalizedUrl;

    const oembed = await fetchJsonWithTimeout<{
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    }>(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`);
    if (oembed) {
      title = oembed.title || '';
      uploader = oembed.author_name || '';
      thumbnailUrl = oembed.thumbnail_url;
    }

    // Also inspect YouTube watch page for full description & caption tracks
    const html = await fetchTextWithTimeout(watchUrl, 10_000);
    if (html) {
      const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/s);
      if (playerMatch?.[1]) {
        try {
          const player = JSON.parse(playerMatch[1]) as {
            videoDetails?: {
              title?: string;
              shortDescription?: string;
              author?: string;
            };
            captions?: {
              playerCaptionsTracklistRenderer?: {
                captionTracks?: Array<{ baseUrl?: string; languageCode?: string }>;
              };
            };
          };
          if (player.videoDetails?.title && !title) {
            title = player.videoDetails.title;
          }
          if (player.videoDetails?.shortDescription) {
            description = player.videoDetails.shortDescription;
          }
          if (player.videoDetails?.author && !uploader) {
            uploader = player.videoDetails.author;
          }
          const tracks =
            player.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
          const preferred =
            tracks.find((t) => t.languageCode?.startsWith('uk')) ||
            tracks.find((t) => t.languageCode?.startsWith('en')) ||
            tracks[0];
          if (preferred?.baseUrl) {
            const xml = await fetchTextWithTimeout(preferred.baseUrl, 8000);
            if (xml) {
              const $xml = cheerio.load(xml, { xmlMode: true });
              const chunks: string[] = [];
              $xml('text').each((_, el) => {
                const txt = $xml(el).text().replace(/\s+/g, ' ').trim();
                if (txt) chunks.push(txt);
              });
              if (chunks.length > 0) {
                transcriptText = chunks.join(' ').slice(0, 12_000);
              }
            }
          }
        } catch {
          // Ignore malformed inline JSON
        }
      }
    }
  }

  // Generic OpenGraph scrape fallback (covers Instagram Reels & missing fields)
  if (!title || !description) {
    const html = await fetchTextWithTimeout(normalizedUrl, 10_000);
    if (html) {
      const $ = cheerio.load(html);
      const ogTitle =
        $('meta[property="og:title"]').attr('content') ||
        $('title').text() ||
        '';
      const ogDesc =
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        '';
      const ogImage = $('meta[property="og:image"]').attr('content');

      if (!title && ogTitle) title = ogTitle.trim();
      if (!description && ogDesc) description = ogDesc.trim();
      if (!thumbnailUrl && ogImage) thumbnailUrl = ogImage.trim();
    }
  }

  return {
    title,
    description,
    uploader,
    thumbnailUrl,
    transcriptText,
    extractionMode: 'metadata_only',
  };
}

async function extractTikTokViaTikWm(
  normalizedUrl: string
): Promise<Partial<ExtractedVideoInfo> | null> {
  const data = await fetchJsonWithTimeout<{
    code?: number;
    data?: {
      title?: string;
      cover?: string;
      duration?: number;
      author?: { unique_id?: string; nickname?: string };
      images?: string[];
    };
  }>(`https://www.tikwm.com/api/?url=${encodeURIComponent(normalizedUrl)}`, 12_000);

  if (!data || data.code !== 0 || !data.data) return null;

  const item = data.data;
  const images = Array.isArray(item.images)
    ? item.images.filter((u): u is string => typeof u === 'string' && u.startsWith('http')).slice(0, 12)
    : [];

  return {
    title: item.title || '',
    description: item.title || '',
    uploader: item.author?.unique_id || item.author?.nickname || '',
    thumbnailUrl: item.cover || images[0],
    durationSeconds: typeof item.duration === 'number' ? item.duration : undefined,
    imageUrls: images.length > 0 ? images : undefined,
    extractionMode: images.length > 0 ? 'photos' : 'metadata_only',
  };
}

export async function extractVideoInfo(rawInput: string): Promise<ExtractedVideoInfo> {
  const warnings: string[] = [];
  const normalizedUrl = await resolveRedirectUrl(rawInput);
  const platform = detectPlatform(normalizedUrl);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bookreel-'));

  const cleanup = async () => {
    try {
      await fs.rm(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  };

  let extracted: Partial<ExtractedVideoInfo> | null = null;
  const isTikTokPhoto =
    platform === 'tiktok' && /\/photo\/\d+/i.test(normalizedUrl);

  // TikTok photo carousels (/photo/...) are image slideshows unsupported by yt-dlp
  if (isTikTokPhoto) {
    extracted = await extractTikTokViaTikWm(normalizedUrl);
  }

  if (!extracted) {
    try {
      extracted = await tryYtDlpExtraction(normalizedUrl, platform, tmpDir, warnings);
    } catch {
      extracted = null;
    }
  }

  // If yt-dlp failed on a TikTok link (e.g., short link redirected to photo mode), try TikWM
  if (platform === 'tiktok' && (!extracted || (!extracted.mediaFilePath && !extracted.imageUrls))) {
    const tikwm = await extractTikTokViaTikWm(normalizedUrl);
    if (tikwm && (tikwm.imageUrls?.length || tikwm.title)) {
      if (tikwm.imageUrls?.length) {
        // Clear yt-dlp warnings when photo carousel extraction succeeds cleanly
        warnings.length = 0;
      }
      extracted = {
        ...extracted,
        ...tikwm,
        title: tikwm.title || extracted?.title || '',
        description: tikwm.description || extracted?.description || '',
        uploader: tikwm.uploader || extracted?.uploader || '',
        thumbnailUrl: tikwm.thumbnailUrl || extracted?.thumbnailUrl,
        imageUrls: tikwm.imageUrls || extracted?.imageUrls,
        extractionMode: tikwm.imageUrls?.length
          ? 'photos'
          : extracted?.extractionMode || 'metadata_only',
      };
    }
  }

  // Fill in any gaps using oEmbed / OpenGraph fallback
  if (
    !extracted ||
    (!extracted.title && !extracted.description && !extracted.mediaFilePath && !extracted.imageUrls?.length)
  ) {
    const fallback = await extractOpenGraphFallback(normalizedUrl, platform);
    extracted = {
      ...fallback,
      ...extracted,
      title: extracted?.title || fallback.title || '',
      description: extracted?.description || fallback.description || '',
      uploader: extracted?.uploader || fallback.uploader || '',
      thumbnailUrl: extracted?.thumbnailUrl || fallback.thumbnailUrl,
      transcriptText: extracted?.transcriptText || fallback.transcriptText,
      imageUrls: extracted?.imageUrls,
      extractionMode: extracted?.extractionMode || 'metadata_only',
    };
  }

  return {
    originalInput: rawInput,
    normalizedUrl,
    platform,
    title: extracted.title || 'Відео без назви',
    description: extracted.description || '',
    uploader: extracted.uploader || '',
    thumbnailUrl: extracted.thumbnailUrl,
    durationSeconds: extracted.durationSeconds,
    transcriptText: extracted.transcriptText,
    mediaFilePath: extracted.mediaFilePath,
    mediaMimeType: extracted.mediaMimeType,
    imageUrls: extracted.imageUrls,
    frameFilePaths: extracted.frameFilePaths,
    extractionMode: extracted.extractionMode || 'metadata_only',
    warnings,
    cleanup,
  };
}
