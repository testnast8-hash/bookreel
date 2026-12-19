export type VideoPlatform = 'tiktok' | 'youtube' | 'instagram' | 'unknown';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface GoodreadsMatch {
  goodreadsUrl: string;
  matchedTitle: string;
  matchedAuthor: string;
  coverUrl?: string;
  rating?: number;
  ratingsCount?: number;
  matchedLanguage: string;
  isFallbackToEnglish: boolean;
  isSearchFallback: boolean;
  alternateEnglishUrl?: string;
}

export interface AnalyzedBook {
  id: string;
  titleInVideoLanguage: string;
  englishTitle: string;
  author: string;
  authorInVideoLanguage: string;
  isOriginallyInVideoLanguage?: boolean;
  contextNote: string;
  confidence: ConfidenceLevel;
  goodreads: GoodreadsMatch;
}

export interface VideoSummary {
  url: string;
  platform: VideoPlatform;
  title: string;
  uploader: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  extractionMode: 'video' | 'audio' | 'photos' | 'metadata_only';
}

export interface AnalyzeResponse {
  video: VideoSummary;
  detectedLanguage: string;
  detectedLanguageName: string;
  summary: string;
  books: AnalyzedBook[];
  warnings: string[];
  analyzedAt: string;
}

export interface SavedBook extends AnalyzedBook {
  savedAt: string;
  addedToGoodreads: boolean;
  sourceVideoUrl?: string;
  sourceVideoTitle?: string;
  videoLanguage: string;
}

export interface HistoryItem extends AnalyzeResponse {
  historyId: string;
}

export interface AppSettings {
  apiBaseUrl: string;
  geminiApiKey: string;
}

export interface HealthStatus {
  status: string;
  service: string;
  ytdlpAvailable: boolean;
  hasServerGeminiKey: boolean;
  geminiModel: string;
  timestamp: string;
}
