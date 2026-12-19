import React, { useState } from 'react';
import {
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Colors,
  getLanguageFlag,
  getLanguageLabel,
} from '../constants/theme';
import type { AnalyzedBook } from '../types';

interface BookCardProps {
  book: AnalyzedBook;
  isSaved: boolean;
  isAddedToGoodreads: boolean;
  onToggleSave: () => void;
  onToggleAdded: () => void;
}

export function BookCard({
  book,
  isSaved,
  isAddedToGoodreads,
  onToggleSave,
  onToggleAdded,
}: BookCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const { goodreads } = book;

  const displayTitle =
    book.titleInVideoLanguage || goodreads.matchedTitle || book.englishTitle;
  const showEnglishSubtitle =
    book.englishTitle &&
    book.englishTitle.toLowerCase() !== displayTitle.toLowerCase();

  const flag = getLanguageFlag(goodreads.matchedLanguage);
  const editionBadgeText = goodreads.isSearchFallback
    ? `${flag} Пошук на Goodreads`
    : goodreads.isFallbackToEnglish
      ? '🇬🇧 Англ. версія (укр. не знайдено)'
      : `${flag} ${getLanguageLabel(goodreads.matchedLanguage)}`;

  const editionBg = goodreads.isFallbackToEnglish
    ? Colors.fallbackBg
    : goodreads.matchedLanguage === 'uk'
      ? Colors.ukBg
      : Colors.surfaceWarm;

  const editionColor = goodreads.isFallbackToEnglish
    ? Colors.fallbackText
    : goodreads.matchedLanguage === 'uk'
      ? Colors.ukBlue
      : Colors.textSecondary;

  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        {goodreads.coverUrl && !imageFailed ? (
          <Image
            source={{ uri: goodreads.coverUrl }}
            style={styles.cover}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={styles.coverPlaceholder}>
            <Ionicons name="book-outline" size={28} color={Colors.accent} />
            <Text style={styles.coverPlaceholderText} numberOfLines={2}>
              {displayTitle.slice(0, 18)}
            </Text>
          </View>
        )}

        <View style={styles.info}>
          <View style={styles.badgesRow}>
            <View style={[styles.langPill, { backgroundColor: editionBg }]}>
              <Text style={[styles.langPillText, { color: editionColor }]}>
                {editionBadgeText}
              </Text>
            </View>
            {isAddedToGoodreads && (
              <View style={styles.addedPill}>
                <Ionicons
                  name="checkmark-circle"
                  size={13}
                  color={Colors.success}
                />
                <Text style={styles.addedPillText}>На Goodreads</Text>
              </View>
            )}
          </View>

          <Text style={styles.title} numberOfLines={3}>
            {displayTitle}
          </Text>

          {showEnglishSubtitle && (
            <Text style={styles.englishTitle} numberOfLines={2}>
              {book.englishTitle}
            </Text>
          )}

          <Text style={styles.author} numberOfLines={1}>
            {book.authorInVideoLanguage || book.author || goodreads.matchedAuthor}
          </Text>

          {typeof goodreads.rating === 'number' && goodreads.rating > 0 && (
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={14} color="#D97706" />
              <Text style={styles.ratingText}>
                {goodreads.rating.toFixed(2)}
              </Text>
              {typeof goodreads.ratingsCount === 'number' &&
                goodreads.ratingsCount > 0 && (
                  <Text style={styles.ratingCount}>
                    ({goodreads.ratingsCount.toLocaleString()} оцінок)
                  </Text>
                )}
            </View>
          )}
        </View>
      </View>

      {Boolean(book.contextNote) && (
        <View style={styles.contextBox}>
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={14}
            color={Colors.textSecondary}
            style={{ marginTop: 2 }}
          />
          <Text style={styles.contextText}>{book.contextNote}</Text>
        </View>
      )}

      <View style={styles.actionsRow}>
        <Pressable
          style={({ pressed }) => [
            styles.goodreadsBtn,
            pressed && styles.pressed,
          ]}
          onPress={() => openUrl(goodreads.goodreadsUrl)}
        >
          <Ionicons name="open-outline" size={17} color="#FFFFFF" />
          <Text style={styles.goodreadsBtnText}>
            {goodreads.isSearchFallback
              ? 'Знайти на Goodreads'
              : 'Додати на Goodreads'}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.iconBtn,
            isAddedToGoodreads && styles.iconBtnActiveSuccess,
            pressed && styles.pressed,
          ]}
          onPress={onToggleAdded}
          accessibilityLabel="Позначити як додано на Goodreads"
        >
          <Ionicons
            name={
              isAddedToGoodreads
                ? 'checkmark-circle'
                : 'checkmark-circle-outline'
            }
            size={20}
            color={isAddedToGoodreads ? Colors.success : Colors.textSecondary}
          />
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.iconBtn,
            isSaved && styles.iconBtnActiveSave,
            pressed && styles.pressed,
          ]}
          onPress={onToggleSave}
          accessibilityLabel="Зберегти книгу в список"
        >
          <Ionicons
            name={isSaved ? 'bookmark' : 'bookmark-outline'}
            size={20}
            color={isSaved ? Colors.accent : Colors.textSecondary}
          />
        </Pressable>
      </View>

      {Boolean(goodreads.alternateEnglishUrl) && (
        <Pressable
          style={styles.altLinkRow}
          onPress={() => openUrl(goodreads.alternateEnglishUrl!)}
        >
          <Text style={styles.altLinkText}>
            Також відкрити англійську версію на Goodreads ↗
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: '#1C1917',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    gap: 12,
  },
  cover: {
    width: 78,
    height: 118,
    borderRadius: 10,
    backgroundColor: Colors.surfaceWarm,
  },
  coverPlaceholder: {
    width: 78,
    height: 118,
    borderRadius: 10,
    backgroundColor: Colors.surfaceWarm,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    gap: 6,
  },
  coverPlaceholderText: {
    fontSize: 10,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  info: {
    flex: 1,
    gap: 4,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 2,
  },
  langPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  langPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  addedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: Colors.successLight,
  },
  addedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.success,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
    lineHeight: 21,
  },
  englishTitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontStyle: 'italic',
  },
  author: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  ratingText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
  ratingCount: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  contextBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Colors.background,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  contextText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  goodreadsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: Colors.goodreads,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 11,
  },
  goodreadsBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActiveSave: {
    backgroundColor: Colors.accentLight,
    borderColor: Colors.accent,
  },
  iconBtnActiveSuccess: {
    backgroundColor: Colors.successLight,
    borderColor: Colors.success,
  },
  altLinkRow: {
    paddingTop: 2,
  },
  altLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.accent,
  },
  pressed: {
    opacity: 0.78,
  },
});
