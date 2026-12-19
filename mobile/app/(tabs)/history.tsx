import React, { useCallback, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BookCard } from '../../components/BookCard';
import { PlatformBadge } from '../../components/PlatformBadge';
import { Colors, getLanguageFlag } from '../../constants/theme';
import {
  clearHistory,
  loadHistory,
  loadSavedBooks,
  removeSavedBook,
  toggleBookAddedToGoodreads,
  upsertSavedBook,
} from '../../services/storage';
import type { AnalyzedBook, HistoryItem, SavedBook } from '../../types';

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('uk-UA', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function HistoryScreen() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [savedBooks, setSavedBooks] = useState<SavedBook[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [h, s] = await Promise.all([loadHistory(), loadSavedBooks()]);
    setHistory(h);
    setSavedBooks(s);
    if (h.length > 0 && !expandedId) {
      setExpandedId(h[0].historyId);
    }
  }, [expandedId]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const savedMap = new Map(savedBooks.map((b) => [b.id, b]));

  const onToggleSave = async (item: HistoryItem, book: AnalyzedBook) => {
    const exists = savedMap.has(book.id);
    const next = exists
      ? await removeSavedBook(book.id)
      : await upsertSavedBook(book, {
          videoUrl: item.video.url,
          videoTitle: item.video.title,
          videoLanguage: item.detectedLanguage,
        });
    setSavedBooks(next);
  };

  const onToggleAdded = async (item: HistoryItem, book: AnalyzedBook) => {
    const next = await toggleBookAddedToGoodreads(book.id, {
      book,
      videoUrl: item.video.url,
      videoTitle: item.video.title,
      videoLanguage: item.detectedLanguage,
    });
    setSavedBooks(next);
  };

  const handleClear = async () => {
    await clearHistory();
    setHistory([]);
    setExpandedId(null);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Історія перевірок</Text>
            <Text style={styles.subtitle}>
              Останні {history.length} проаналізованих відео
            </Text>
          </View>
          {history.length > 0 && (
            <Pressable style={styles.clearBtn} onPress={handleClear}>
              <Ionicons name="trash-outline" size={16} color={Colors.danger} />
              <Text style={styles.clearBtnText}>Очистити</Text>
            </Pressable>
          )}
        </View>

        {history.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="time-outline" size={38} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>Історія порожня</Text>
            <Text style={styles.emptySub}>
              Усі перевірені TikTok, YouTube Shorts та Instagram Reels будуть
              автоматично зберігатися тут.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {history.map((item) => {
              const isOpen = expandedId === item.historyId;
              return (
                <View key={item.historyId} style={styles.historyCard}>
                  <Pressable
                    style={styles.historyHeader}
                    onPress={() =>
                      setExpandedId(isOpen ? null : item.historyId)
                    }
                  >
                    <View style={{ flex: 1, gap: 6 }}>
                      <View style={styles.badges}>
                        <PlatformBadge platform={item.video.platform} />
                        <Text style={styles.langText}>
                          {getLanguageFlag(item.detectedLanguage)}{' '}
                          {item.detectedLanguageName}
                        </Text>
                        <Text style={styles.dateText}>
                          {formatDate(item.analyzedAt)}
                        </Text>
                      </View>
                      <Text style={styles.videoTitle} numberOfLines={2}>
                        {item.video.title}
                      </Text>
                      <Text style={styles.countText}>
                        Знайдено книг: {item.books.length}
                      </Text>
                    </View>
                    <Ionicons
                      name={isOpen ? 'chevron-up' : 'chevron-down'}
                      size={20}
                      color={Colors.textSecondary}
                    />
                  </Pressable>

                  {isOpen && (
                    <View style={styles.expandedBody}>
                      <Pressable
                        style={styles.openVideoLink}
                        onPress={() =>
                          Linking.openURL(item.video.url).catch(() => {})
                        }
                      >
                        <Ionicons
                          name="play-circle-outline"
                          size={16}
                          color={Colors.accent}
                        />
                        <Text style={styles.openVideoText}>
                          Відкрити оригінальне відео ↗
                        </Text>
                      </Pressable>

                      {item.books.length === 0 ? (
                        <Text style={styles.noBooksText}>
                          У цьому відео книг не виявлено.
                        </Text>
                      ) : (
                        <View style={styles.booksWrap}>
                          {item.books.map((book) => {
                            const saved = savedMap.get(book.id);
                            return (
                              <BookCard
                                key={book.id}
                                book={book}
                                isSaved={Boolean(saved)}
                                isAddedToGoodreads={Boolean(
                                  saved?.addedToGoodreads
                                )}
                                onToggleSave={() => onToggleSave(item, book)}
                                onToggleAdded={() => onToggleAdded(item, book)}
                              />
                            );
                          })}
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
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
    gap: 14,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: Colors.dangerLight,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.danger,
  },
  list: {
    gap: 12,
  },
  historyCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
  },
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  langText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  dateText: {
    fontSize: 11,
    color: Colors.textMuted,
  },
  videoTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.accent,
  },
  expandedBody: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    padding: 12,
    backgroundColor: Colors.background,
    gap: 10,
  },
  openVideoLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  openVideoText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.accent,
  },
  noBooksText: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  booksWrap: {
    gap: 10,
  },
  emptyBox: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 28,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  emptySub: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
});
