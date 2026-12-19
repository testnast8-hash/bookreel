import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { analyzeVideoWithGemini } from '../services/geminiAnalyzer.js';
import { findGoodreadsForBook } from '../services/goodreadsSearch.js';
import { extractUrlFromText, isSupportedVideoUrl } from '../services/urlUtils.js';
import { extractVideoInfo, isYtDlpAvailable } from '../services/videoExtractor.js';
import type { AnalyzedBook, AnalyzeResponse } from '../types.js';

export const apiRouter = Router();

const analyzeSchema = z.object({
  url: z.string().min(4, 'Вставте посилання на відео'),
  extraText: z.string().max(4000).optional(),
});

const searchBookSchema = z.object({
  title: z.string().min(1),
  englishTitle: z.string().optional(),
  author: z.string().optional(),
  language: z.string().default('uk'),
});

apiRouter.get('/health', async (_req, res) => {
  const ytdlp = await isYtDlpAvailable();
  res.json({
    status: 'ok',
    service: 'BookReel API',
    ytdlpAvailable: ytdlp,
    hasServerGeminiKey: Boolean(config.geminiApiKey),
    geminiModel: config.geminiModel,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.post('/api/analyze', async (req, res) => {
  const parsed = analyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Некоректний запит',
    });
    return;
  }

  const rawInput = parsed.data.url;
  const extractedUrl = extractUrlFromText(rawInput);

  if (!extractedUrl || !isSupportedVideoUrl(extractedUrl)) {
    res.status(400).json({
      error:
        'Підтримуються лише посилання з TikTok, YouTube Shorts / YouTube та Instagram Reels.',
    });
    return;
  }

  const headerKey = req.header('x-gemini-api-key')?.trim();
  const effectiveKey = headerKey || config.geminiApiKey;
  if (!effectiveKey) {
    res.status(400).json({
      error:
        'Не налаштовано Gemini API ключ. Додайте безкоштовний ключ у Налаштуваннях додатку або в GEMINI_API_KEY на сервері (aistudio.google.com/apikey).',
    });
    return;
  }

  let videoInfo: Awaited<ReturnType<typeof extractVideoInfo>> | null = null;

  try {
    videoInfo = await extractVideoInfo(extractedUrl);

    if (
      !videoInfo.mediaFilePath &&
      !videoInfo.imageUrls?.length &&
      !videoInfo.description &&
      !videoInfo.transcriptText &&
      videoInfo.title === 'Відео без назви' &&
      !parsed.data.extraText
    ) {
      res.status(422).json({
        error:
          'Не вдалося завантажити дані з цього відео (можливо, акаунт приватний або платформа тимчасово обмежила доступ). Спробуйте додати текст/опис відео у додатковому полі.',
        warnings: videoInfo.warnings,
      });
      return;
    }

    const analysis = await analyzeVideoWithGemini(videoInfo, {
      apiKey: effectiveKey,
      extraText: parsed.data.extraText,
    });

    // Resolve Goodreads links in parallel while keeping request load gentle
    const books: AnalyzedBook[] = await Promise.all(
      analysis.books.map(async (detected) => {
        const goodreads = await findGoodreadsForBook(
          detected,
          analysis.detectedLanguage
        );
        const hash = crypto
          .createHash('sha1')
          .update(`${detected.englishTitle}|${detected.author}|${goodreads.goodreadsUrl}`)
          .digest('hex')
          .slice(0, 12);

        return {
          ...detected,
          id: hash,
          goodreads,
        };
      })
    );

    const payload: AnalyzeResponse = {
      video: {
        url: videoInfo.normalizedUrl,
        platform: videoInfo.platform,
        title: videoInfo.title,
        uploader: videoInfo.uploader,
        thumbnailUrl: videoInfo.thumbnailUrl,
        durationSeconds: videoInfo.durationSeconds,
        extractionMode: videoInfo.extractionMode,
      },
      detectedLanguage: analysis.detectedLanguage,
      detectedLanguageName: analysis.detectedLanguageName,
      summary: analysis.summary,
      books,
      warnings: videoInfo.warnings,
      analyzedAt: new Date().toISOString(),
    };

    res.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Сталася невідома помилка аналізу відео.';
    const status = message.includes('API_KEY') || message.includes('429') ? 429 : 500;
    res.status(status).json({
      error: message,
      warnings: videoInfo?.warnings || [],
    });
  } finally {
    if (videoInfo) {
      await videoInfo.cleanup();
    }
  }
});

apiRouter.post('/api/search-book', async (req, res) => {
  const parsed = searchBookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Вкажіть назву книги для пошуку.' });
    return;
  }

  try {
    const { title, englishTitle, author, language } = parsed.data;
    const match = await findGoodreadsForBook(
      {
        titleInVideoLanguage: title,
        englishTitle: englishTitle || title,
        author: author || '',
        authorInVideoLanguage: author || '',
        contextNote: '',
        confidence: 'high',
      },
      language
    );
    res.json(match);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Помилка пошуку на Goodreads.',
    });
  }
});
