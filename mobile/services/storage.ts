import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type {
  AnalyzedBook,
  AnalyzeResponse,
  AppSettings,
  HistoryItem,
  SavedBook,
} from '../types';

const KEYS = {
  SAVED_BOOKS: 'bookreel:saved_books:v1',
  HISTORY: 'bookreel:history:v1',
  SETTINGS: 'bookreel:settings:v1',
};

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android'
    ? 'http://10.0.2.2:3001'
    : 'http://localhost:3001');

export const DEFAULT_SETTINGS: AppSettings = {
  apiBaseUrl: DEFAULT_API_URL,
  geminiApiKey: '',
};

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      apiBaseUrl: (parsed.apiBaseUrl || DEFAULT_SETTINGS.apiBaseUrl).replace(/\/+$/, ''),
      geminiApiKey: parsed.geminiApiKey || '',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  const normalized: AppSettings = {
    apiBaseUrl: settings.apiBaseUrl.trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.apiBaseUrl,
    geminiApiKey: settings.geminiApiKey.trim(),
  };
  await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(normalized));
  return normalized;
}

export async function loadSavedBooks(): Promise<SavedBook[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.SAVED_BOOKS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function upsertSavedBook(
  book: AnalyzedBook,
  meta: { videoUrl?: string; videoTitle?: string; videoLanguage: string }
): Promise<SavedBook[]> {
  const existing = await loadSavedBooks();
  const idx = existing.findIndex((item) => item.id === book.id);
  let next: SavedBook[];

  if (idx >= 0) {
    next = existing.map((item, i) =>
      i === idx
        ? {
            ...item,
            ...book,
            sourceVideoUrl: meta.videoUrl || item.sourceVideoUrl,
            sourceVideoTitle: meta.videoTitle || item.sourceVideoTitle,
            videoLanguage: meta.videoLanguage || item.videoLanguage,
          }
        : item
    );
  } else {
    const entry: SavedBook = {
      ...book,
      savedAt: new Date().toISOString(),
      addedToGoodreads: false,
      sourceVideoUrl: meta.videoUrl,
      sourceVideoTitle: meta.videoTitle,
      videoLanguage: meta.videoLanguage,
    };
    next = [entry, ...existing];
  }

  await AsyncStorage.setItem(KEYS.SAVED_BOOKS, JSON.stringify(next));
  return next;
}

export async function removeSavedBook(bookId: string): Promise<SavedBook[]> {
  const existing = await loadSavedBooks();
  const next = existing.filter((b) => b.id !== bookId);
  await AsyncStorage.setItem(KEYS.SAVED_BOOKS, JSON.stringify(next));
  return next;
}

export async function toggleBookAddedToGoodreads(
  bookId: string,
  fallbackBook?: {
    book: AnalyzedBook;
    videoUrl?: string;
    videoTitle?: string;
    videoLanguage: string;
  }
): Promise<SavedBook[]> {
  let existing = await loadSavedBooks();
  const found = existing.find((b) => b.id === bookId);

  if (!found && fallbackBook) {
    existing = await upsertSavedBook(fallbackBook.book, {
      videoUrl: fallbackBook.videoUrl,
      videoTitle: fallbackBook.videoTitle,
      videoLanguage: fallbackBook.videoLanguage,
    });
  }

  const next = existing.map((b) =>
    b.id === bookId ? { ...b, addedToGoodreads: !b.addedToGoodreads } : b
  );
  await AsyncStorage.setItem(KEYS.SAVED_BOOKS, JSON.stringify(next));
  return next;
}

export async function loadHistory(): Promise<HistoryItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addHistoryEntry(
  result: AnalyzeResponse
): Promise<HistoryItem[]> {
  const existing = await loadHistory();
  const historyId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  // Deduplicate if same video URL is re-analyzed
  const filtered = existing.filter((h) => h.video.url !== result.video.url);
  const next: HistoryItem[] = [
    { ...result, historyId },
    ...filtered,
  ].slice(0, 50);

  await AsyncStorage.setItem(KEYS.HISTORY, JSON.stringify(next));
  return next;
}

export async function clearHistory(): Promise<void> {
  await AsyncStorage.removeItem(KEYS.HISTORY);
}
