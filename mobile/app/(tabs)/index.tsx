import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { BookCard } from '../../components/BookCard';
import { LoadingPipeline } from '../../components/LoadingPipeline';
import { PlatformBadge } from '../../components/PlatformBadge';
import { Colors, getLanguageFlag } from '../../constants/theme';
import { analyzeVideoUrl, extractSupportedUrl } from '../../services/api';
import { useIncomingSharedUrl } from '../../services/shareHandler';
import {
  addHistoryEntry,
  loadSavedBooks,
  loadSettings,
  removeSavedBook,
  toggleBookAddedToGoodreads,
  upsertSavedBook,
} from '../../services/storage';
import type { AnalyzedBook, AnalyzeResponse, SavedBook } from '../../types';

export default function AnalyzeScreen() {
  const [urlInput, setUrlInput] = useState('');
  const [extraText, setExtraText] = useState('');
  const [showExtraText, setShowExtraText] = useState(false);
  const [clipboardSuggestion, setClipboardSuggestion] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [savedBooks, setSavedBooks] = useState<SavedBook[]>([]);

  const refreshSaved = useCallback(async () => {
    const list = await loadSavedBooks();
    setSavedBooks(list);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshSaved();
    }, [refreshSaved])
  );

  // Detect supported video links copied to clipboard when returning to the app
  const checkClipboard = useCallback(async () => {
    try {
      const text = await Clipboard.getStringAsync();
      const found = extractSupportedUrl(text || '');
      if (found && found !== urlInput.trim()) {
        setClipboardSuggestion(found);
      } else {
        setClipboardSuggestion(null);
      }
    } catch {
      // Clipboard access may be restricted on some browsers until user gesture
    }
  }, [urlInput]);

  useEffect(() => {
    checkClipboard();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkClipboard();
      }
    });
    return () => sub.remove();
  }, [checkClipboard]);

  const handleAnalyze = useCallback(
    async (overrideUrl?: string) => {
      const targetUrl = (overrideUrl ?? urlInput).trim();
      if (!targetUrl) {
        setError('Вставте посилання з TikTok, YouTube Shorts або Instagram Reels.');
        return;
      }

      Keyboard.dismiss();
      setError(null);
      setLoading(true);
      setResult(null);

      try {
        const settings = await loadSettings();
        const data = await analyzeVideoUrl(targetUrl, settings, extraText);
        setResult(data);
        await addHistoryEntry(data);
        await refreshSaved();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Не вдалося проаналізувати відео. Спробуйте ще раз.'
        );
      } finally {
        setLoading(false);
      }
    },
    [urlInput, extraText, refreshSaved]
  );

  // Receive URLs shared from TikTok / Shorts / Reels (Share Sheet or iOS Shortcut deep link)
  useIncomingSharedUrl(
    useCallback(
      (sharedUrl: string) => {
        setUrlInput(sharedUrl);
        setClipboardSuggestion(null);
        handleAnalyze(sharedUrl);
      },
      [handleAnalyze]
    )
  );

  const handlePaste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text) {
        const extracted = extractSupportedUrl(text) || text.trim();
        setUrlInput(extracted);
        setClipboardSuggestion(null);
        setError(null);
      }
    } catch {
      setError('Не вдалося прочитати буфер обміну — вставте посилання вручну.');
    }
  };

  const savedMap = new Map(savedBooks.map((b) => [b.id, b]));

  const onToggleSave = async (book: AnalyzedBook) => {
    if (!result) return;
    const exists = savedMap.has(book.id);
    const next = exists
      ? await removeSavedBook(book.id)
      : await upsertSavedBook(book, {
          videoUrl: result.video.url,
          videoTitle: result.video.title,
          videoLanguage: result.detectedLanguage,
        });
    setSavedBooks(next);
  };

  const onToggleAdded = async (book: AnalyzedBook) => {
    if (!result) return;
    const next = await toggleBookAddedToGoodreads(book.id, {
      book,
      videoUrl: result.video.url,
      videoTitle: result.video.title,
      videoLanguage: result.detectedLanguage,
    });
    setSavedBooks(next);
  };

  const handleSaveAll = async () => {
    if (!result) return;
    let latest = savedBooks;
    for (const book of result.books) {
      latest = await upsertSavedBook(book, {
        videoUrl: result.video.url,
        videoTitle: result.video.title,
        videoLanguage: result.detectedLanguage,
      });
    }
    setSavedBooks(latest);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.logoBadge}>
              <Ionicons name="book" size={20} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.brandTitle}>BookReel</Text>
              <Text style={styles.brandSubtitle}>
                TikTok · Shorts · Reels → Goodreads
              </Text>
            </View>
          </View>
        </View>

        {clipboardSuggestion && !loading && (
          <Pressable
            style={styles.clipboardBanner}
            onPress={() => {
              setUrlInput(clipboardSuggestion);
              setClipboardSuggestion(null);
              handleAnalyze(clipboardSuggestion);
            }}
          >
            <Ionicons name="clipboard-outline" size={18} color={Colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.clipboardTitle}>
                Знайдено посилання в буфері обміну
              </Text>
              <Text style={styles.clipboardUrl} numberOfLines={1}>
                {clipboardSuggestion}
              </Text>
            </View>
            <Text style={styles.clipboardAction}>Знайти</Text>
          </Pressable>
        )}

        <View style={styles.inputCard}>
          <Text style={styles.inputLabel}>Посилання на відео</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="https://vm.tiktok.com/... або YouTube Shorts / Reels"
              placeholderTextColor={Colors.textMuted}
              value={urlInput}
              onChangeText={(t) => {
                setUrlInput(t);
                if (error) setError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="search"
              onSubmitEditing={() => handleAnalyze()}
            />
            {urlInput.length > 0 ? (
              <Pressable
                style={styles.inlineBtn}
                onPress={() => {
                  setUrlInput('');
                  setError(null);
                }}
              >
                <Ionicons
                  name="close-circle"
                  size={20}
                  color={Colors.textMuted}
                />
              </Pressable>
            ) : (
              <Pressable style={styles.pastePill} onPress={handlePaste}>
                <Ionicons
                  name="clipboard-outline"
                  size={15}
                  color={Colors.accent}
                />
                <Text style={styles.pastePillText}>Вставити</Text>
              </Pressable>
            )}
          </View>

          <Pressable
            style={styles.extraToggle}
            onPress={() => setShowExtraText((prev) => !prev)}
          >
            <Ionicons
              name={showExtraText ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={Colors.textSecondary}
            />
            <Text style={styles.extraToggleText}>
              {showExtraText
                ? 'Сховати додатковий опис'
                : 'Додати опис/текст відео (якщо Instagram обмежив доступ)'}
            </Text>
          </Pressable>

          {showExtraText && (
            <TextInput
              style={styles.extraInput}
              placeholder="Скопіюйте сюди підпис до відео або коментар автора..."
              placeholderTextColor={Colors.textMuted}
              value={extraText}
              onChangeText={setExtraText}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          )}

          <Pressable
            style={({ pressed }) => [
              styles.analyzeBtn,
              loading && styles.analyzeBtnDisabled,
              pressed && !loading && { opacity: 0.85 },
            ]}
            disabled={loading}
            onPress={() => handleAnalyze()}
          >
            <Ionicons name="sparkles" size={18} color="#FFFFFF" />
            <Text style={styles.analyzeBtnText}>
              {loading ? 'Аналізуємо відео...' : 'Знайти книги на Goodreads'}
            </Text>
          </Pressable>
        </View>

        {error && (
          <View style={styles.errorBox}>
            <Ionicons
              name="alert-circle-outline"
              size={20}
              color={Colors.danger}
            />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {loading && <LoadingPipeline />}

        {result && !loading && (
          <View style={styles.resultsSection}>
            <View style={styles.videoCard}>
              <View style={styles.videoCardTop}>
                {result.video.thumbnailUrl && (
                  <Image
                    source={{ uri: result.video.thumbnailUrl }}
                    style={styles.thumb}
                    resizeMode="cover"
                  />
                )}
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={styles.metaBadges}>
                    <PlatformBadge platform={result.video.platform} />
                    <View style={styles.videoLangBadge}>
                      <Text style={styles.videoLangText}>
                        {getLanguageFlag(result.detectedLanguage)}{' '}
                        {result.detectedLanguageName}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.videoTitle} numberOfLines={2}>
                    {result.video.title}
                  </Text>
                  {Boolean(result.video.uploader) && (
                    <Text style={styles.uploader}>@{result.video.uploader}</Text>
                  )}
                </View>
              </View>

              {Boolean(result.summary) && (
                <Text style={styles.summary}>{result.summary}</Text>
              )}

              {result.warnings.length > 0 && (
                <View style={styles.warningBanner}>
                  <Ionicons
                    name="information-circle-outline"
                    size={16}
                    color={Colors.fallbackText}
                  />
                  <Text style={styles.warningText}>{result.warnings[0]}</Text>
                </View>
              )}
            </View>

            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>
                Знайдені книги ({result.books.length})
              </Text>
              {result.books.length > 0 && (
                <Pressable onPress={handleSaveAll}>
                  <Text style={styles.saveAllText}>Зберегти всі</Text>
                </Pressable>
              )}
            </View>

            {result.books.length === 0 ? (
              <View style={styles.emptyResult}>
                <Ionicons
                  name="search-outline"
                  size={34}
                  color={Colors.textMuted}
                />
                <Text style={styles.emptyResultTitle}>
                  Книг у цьому відео не знайдено
                </Text>
                <Text style={styles.emptyResultSub}>
                  Якщо назви книг вказані лише в описі або коментарях, додайте
                  текст у поле «Додати опис/текст відео» вище.
                </Text>
              </View>
            ) : (
              <View style={styles.booksList}>
                {result.books.map((book) => {
                  const saved = savedMap.get(book.id);
                  return (
                    <BookCard
                      key={book.id}
                      book={book}
                      isSaved={Boolean(saved)}
                      isAddedToGoodreads={Boolean(saved?.addedToGoodreads)}
                      onToggleSave={() => onToggleSave(book)}
                      onToggleAdded={() => onToggleAdded(book)}
                    />
                  );
                })}
              </View>
            )}
          </View>
        )}

        {!result && !loading && (
          <View style={styles.howItWorks}>
            <Text style={styles.howTitle}>Як це працює</Text>
            <View style={styles.howStep}>
              <Text style={styles.howNum}>1</Text>
              <Text style={styles.howText}>
                Скопіюйте посилання або натисніть «Поділитися» у TikTok, YouTube
                Shorts чи Instagram Reels.
              </Text>
            </View>
            <View style={styles.howStep}>
              <Text style={styles.howNum}>2</Text>
              <Text style={styles.howText}>
                ШІ визначає мову відео та всі згадані чи показані на обкладинках
                книги.
              </Text>
            </View>
            <View style={styles.howStep}>
              <Text style={styles.howNum}>3</Text>
              <Text style={styles.howText}>
                Якщо відео українською — шукаємо 🇺🇦 українське видання на
                Goodreads, а якщо його немає — даємо 🇬🇧 англійську версію.
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    padding: 16,
    paddingBottom: 32,
    gap: 16,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    paddingTop: 4,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.goodreads,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  clipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.accentLight,
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  clipboardTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.text,
  },
  clipboardUrl: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  clipboardAction: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.accent,
    paddingHorizontal: 6,
  },
  inputCard: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: '#1C1917',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    minHeight: 48,
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
    paddingVertical: 10,
  },
  inlineBtn: {
    padding: 4,
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accentLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  pastePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
  },
  extraToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  extraToggleText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  extraInput: {
    backgroundColor: Colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
    fontSize: 13,
    color: Colors.text,
    minHeight: 74,
  },
  analyzeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent,
    paddingVertical: 14,
    borderRadius: 13,
  },
  analyzeBtnDisabled: {
    opacity: 0.6,
  },
  analyzeBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.dangerLight,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: Colors.danger,
    lineHeight: 19,
  },
  resultsSection: {
    gap: 14,
  },
  videoCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
  },
  videoCardTop: {
    flexDirection: 'row',
    gap: 12,
  },
  thumb: {
    width: 66,
    height: 88,
    borderRadius: 10,
    backgroundColor: Colors.surfaceWarm,
  },
  metaBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  videoLangBadge: {
    backgroundColor: Colors.surfaceWarm,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  videoLangText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
  },
  videoTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  uploader: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  summary: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  warningBanner: {
    flexDirection: 'row',
    gap: 7,
    backgroundColor: Colors.fallbackBg,
    borderRadius: 10,
    padding: 9,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: Colors.fallbackText,
    lineHeight: 17,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.text,
  },
  saveAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.accent,
  },
  booksList: {
    gap: 12,
  },
  emptyResult: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 8,
  },
  emptyResultTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  emptyResultSub: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  howItWorks: {
    backgroundColor: Colors.surfaceWarm,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  howTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.text,
  },
  howStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  howNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.goodreads,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 22,
    overflow: 'hidden',
  },
  howText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
