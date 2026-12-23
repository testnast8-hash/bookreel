import { promises as fs } from 'node:fs';
import { GoogleGenAI, Type } from '@google/genai';
import { config } from '../config.js';
import type { ExtractedVideoInfo, GeminiAnalysisResult } from '../types.js';

const SYSTEM_INSTRUCTION = `Ти — експертний книжковий асистент для додатку BookReel.
Твоє завдання — проаналізувати коротке відео (TikTok, YouTube Shorts або Instagram Reels) разом з його описом, субтитрами та візуальними кадрами (обкладинками книг і текстом на екрані), і точно визначити:
1. Основну мову відео (ISO 639-1 код: "uk" для української, "en" для англійської, "pl" для польської, "de" для німецької тощо).
2. Усі книги, про які йдеться у відео (названі голосом, показані на обкладинках, згадані в тексті на екрані або в описі/хештегах).

Критично важливі правила:
- Уважно розрізняй українську ("uk") та інші слов'янські мови. Якщо відео українською мовою, поле titleInVideoLanguage та authorInVideoLanguage ОБОВ'ЯЗКОВО мають бути офіційною українською назвою/перекладом книги та ім'ям автора українською (НІКОЛИ не використовуй російські назви для українського відео!).
- Завжди вказуй правильну оригінальну англійську назву книги в полі englishTitle (наприклад, для "Четверте крило" -> "Fourth Wing", для "Двір шипів і троянд" -> "A Court of Thorns and Roses").
- Якщо книга написана українським автором і не має англійського видання (наприклад, "Колонія" Макса Кідрука або "Я бачу, вас цікавить пітьма" Ілларіона Павлюка), постав isOriginallyInVideoLanguage = true, а в englishTitle вкажи англійську назву якщо вона існує, або оригінальну українську назву.
- В полі author завжди вказуй канонічне ім'я автора (латиницею для іноземних авторів, наприклад "Rebecca Yarros", або українською/латиницею для українських авторів).
- Не вигадуй книги, яких немає у відео. Якщо у відео взагалі не згадуються жодні книги, поверни порожній масив books: [].
- Прибирай дублікати, якщо одну книгу згадали і показали кілька разів.
- Поле summary та contextNote пиши українською мовою, коротко і по суті.`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detectedLanguage: {
      type: Type.STRING,
      description: 'ISO 639-1 language code of the video (e.g. uk, en, pl, de, es, fr).',
    },
    detectedLanguageName: {
      type: Type.STRING,
      description: 'Language name in Ukrainian (e.g. Українська, Англійська, Польська).',
    },
    summary: {
      type: Type.STRING,
      description: 'Short 1-2 sentence Ukrainian summary of the video book recommendations.',
    },
    books: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          titleInVideoLanguage: {
            type: Type.STRING,
            description: 'Book title in the language of the video (e.g. Ukrainian official title if video is in Ukrainian).',
          },
          englishTitle: {
            type: Type.STRING,
            description: 'Canonical English title of the book (for Goodreads lookup fallback).',
          },
          author: {
            type: Type.STRING,
            description: 'Canonical author name (Latin script for international authors).',
          },
          authorInVideoLanguage: {
            type: Type.STRING,
            description: 'Author name in the language of the video.',
          },
          isOriginallyInVideoLanguage: {
            type: Type.BOOLEAN,
            description: 'True if the book was originally written in the video language.',
          },
          contextNote: {
            type: Type.STRING,
            description: 'Brief Ukrainian note on what the video says about this book.',
          },
          confidence: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
            description: 'Confidence level of the identification.',
          },
        },
        required: [
          'titleInVideoLanguage',
          'englishTitle',
          'author',
          'authorInVideoLanguage',
          'contextNote',
          'confidence',
        ],
      },
    },
  },
  required: ['detectedLanguage', 'detectedLanguageName', 'summary', 'books'],
};

async function waitForFileActive(
  ai: GoogleGenAI,
  fileName: string,
  timeoutMs = 60_000
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const file = await ai.files.get({ name: fileName });
    if (file.state === 'ACTIVE') return;
    if (file.state === 'FAILED') {
      throw new Error('Gemini не зміг обробити завантажене відео.');
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('Перевищено час очікування обробки відео в Gemini.');
}

function buildMetadataPrompt(video: ExtractedVideoInfo, extraText?: string): string {
  const parts: string[] = [
    `Платформа: ${video.platform}`,
    `Автор відео: ${video.uploader || 'невідомо'}`,
    `Заголовок відео: ${video.title || 'немає'}`,
  ];

  if (video.description) {
    parts.push(`Опис та хештеги:\n${video.description.slice(0, 4000)}`);
  }
  if (video.transcriptText) {
    parts.push(`Субтитри / транскрипт:\n${video.transcriptText.slice(0, 8000)}`);
  }
  if (extraText) {
    parts.push(`Додатковий текст від користувача:\n${extraText.slice(0, 4000)}`);
  }

  parts.push(
    video.imageUrls?.length
      ? `Уважно переглянь усі прикріплені слайди фото-каруселі (${video.imageUrls.length} зображень): прочитай усі назви книг на обкладинках, текст на слайдах, опис та хештеги, й визнач мову публікації та всі книги.`
      : video.mediaFilePath
        ? 'Уважно переглянь прикріплений медіафайл (слухай мовлення, читай текст на екрані та обкладинки книг у кадрі) разом з метаданими вище та визнач усі книги й мову відео.'
        : 'Проаналізуй наведені метадані, опис та субтитри відео й визнач усі згадані книги та мову відео.'
  );

  return parts.join('\n\n');
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('fetch failed') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('socket')
  );
}

function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('no longer available');
}

function formatGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('fetch failed') || msg.includes('ECONNRESET') || msg.includes('ETIMEDOUT')) {
    return new Error(
      'Тимчасовий обрив з’єднання з Google Gemini (можливо, відео завелике). Спробуйте ще раз за кілька секунд.'
    );
  }
  if (isRetryableGeminiError(err)) {
    return new Error(
      'Сервери Google Gemini зараз тимчасово перевантажені (503). Спробуйте ще раз через 10–15 секунд.'
    );
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('401') || msg.includes('403')) {
    return new Error(
      'Недійсний Gemini API ключ. Перевірте GEMINI_API_KEY у налаштуваннях Render або додатку.'
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

async function generateWithFallback(
  ai: GoogleGenAI,
  contents: Array<Record<string, unknown> | string>
) {
  const candidateModels = Array.from(
    new Set([
      config.geminiModel,
      'gemini-3.5-flash-lite',
      'gemini-2.5-flash-lite',
      'gemini-3.5-flash',
    ])
  ).filter(Boolean);

  let lastError: unknown;

  for (const model of candidateModels) {
    // Up to 2 attempts per model with short backoff on 503 high-demand spikes
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0.2,
          },
        });
      } catch (err) {
        lastError = err;
        if (isModelNotFoundError(err)) {
          // Skip immediately to next model in fallback chain
          break;
        }
        if (isRetryableGeminiError(err) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        if (isRetryableGeminiError(err)) {
          // Try next fallback model
          break;
        }
        throw formatGeminiError(err);
      }
    }
  }

  throw formatGeminiError(lastError);
}

async function fetchImageAsInlineData(
  imageUrl: string
): Promise<{ inlineData: { mimeType: string; data: string } } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(imageUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg';
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 5 * 1024 * 1024) {
      return null;
    }
    return {
      inlineData: {
        mimeType: contentType.startsWith('image/') ? contentType : 'image/jpeg',
        data: Buffer.from(arrayBuf).toString('base64'),
      },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzeVideoWithGemini(
  video: ExtractedVideoInfo,
  options: { apiKey?: string; extraText?: string } = {}
): Promise<GeminiAnalysisResult> {
  const apiKey = (options.apiKey || config.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error(
      'Відсутній GEMINI_API_KEY. Отримайте безкоштовний ключ у Google AI Studio (aistudio.google.com/apikey) і додайте його в налаштуваннях додатку або змінних сервера.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const promptText = buildMetadataPrompt(video, options.extraText);
  let uploadedFileName: string | undefined;

  try {
    const contents: Array<Record<string, unknown> | string> = [];

    if (video.imageUrls && video.imageUrls.length > 0) {
      const fetchedImages = await Promise.all(
        video.imageUrls.slice(0, 12).map((u) => fetchImageAsInlineData(u))
      );
      for (const imgPart of fetchedImages) {
        if (imgPart) {
          contents.push(imgPart);
        }
      }
    } else if (video.mediaFilePath && video.mediaMimeType) {
      const stat = await fs.stat(video.mediaFilePath);

      // Use inlineData for compact audio/video (<= 6MB), Files API for larger videos
      if (stat.size <= 6 * 1024 * 1024) {
        const buffer = await fs.readFile(video.mediaFilePath);
        contents.push({
          inlineData: {
            mimeType: video.mediaMimeType,
            data: buffer.toString('base64'),
          },
        });
      } else {
        try {
          const uploaded = await ai.files.upload({
            file: video.mediaFilePath,
            config: { mimeType: video.mediaMimeType },
          });
          if (uploaded.name && uploaded.uri) {
            uploadedFileName = uploaded.name;
            await waitForFileActive(ai, uploaded.name);
            contents.push({
              fileData: {
                fileUri: uploaded.uri,
                mimeType: uploaded.mimeType || video.mediaMimeType,
              },
            });
          }
        } catch {
          // If Files API upload drops (fetch failed), fall back to metadata/transcript analysis
          video.warnings.push(
            'Відео було завелике для прямого завантаження в ШІ — проаналізовано опис та субтитри.'
          );
        }
      }

      // Attach sampled keyframes alongside audio so Gemini also sees book covers & on-screen text
      if (video.frameFilePaths && video.frameFilePaths.length > 0) {
        for (const framePath of video.frameFilePaths.slice(0, 8)) {
          try {
            const frameBuf = await fs.readFile(framePath);
            if (frameBuf.byteLength > 0 && frameBuf.byteLength <= 1024 * 1024) {
              contents.push({
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: frameBuf.toString('base64'),
                },
              });
            }
          } catch {
            // ignore unreadable frame
          }
        }
      }
    }

    contents.push(promptText);

    const response = await generateWithFallback(ai, contents);

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Gemini повернув порожню відповідь.');
    }

    const parsed = JSON.parse(rawText) as GeminiAnalysisResult;
    return {
      detectedLanguage: (parsed.detectedLanguage || 'en').toLowerCase().slice(0, 5),
      detectedLanguageName: parsed.detectedLanguageName || 'Невідома',
      summary: parsed.summary || '',
      books: Array.isArray(parsed.books) ? parsed.books : [],
    };
  } finally {
    if (uploadedFileName) {
      try {
        await ai.files.delete({ name: uploadedFileName });
      } catch {
        // ignore file cleanup errors on Gemini side
      }
    }
  }
}
