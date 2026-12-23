export type VideoPlatform = 'tiktok' | 'youtube' | 'instagram' | 'unknown';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ExtractedVideoInfo {
  originalInput: string;
  normalizedUrl: string;
  platform: VideoPlatform;
  title: string;
  description: string;
  uploader: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  transcriptText?: string;
  mediaFilePath?: string;
  mediaMimeType?: string;
  imageUrls?: string[];
  frameFilePaths?: string[];
  extractionMode: 'video' | 'audio' | 'photos' | 'metadata_only';
  warnings: string[];
  cleanup: () => Promise<void>;
}

export interface DetectedBook {
  titleInVideoLanguage: string;
  englishTitle: string;
  author: string;
  authorInVideoLanguage: string;
  isOriginallyInVideoLanguage?: boolean;
  contextNote: string;
  confidence: ConfidenceLevel;
}

export interface GeminiAnalysisResult {
  detectedLanguage: string;
  detectedLanguageName: string;
  summary: string;
  books: DetectedBook[];
}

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

export interface AnalyzedBook extends DetectedBook {
  id: string;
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
