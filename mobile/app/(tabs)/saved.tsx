import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BookCard } from '../../components/BookCard';
import { Colors } from '../../constants/theme';
import {
  loadSavedBooks,
  removeSavedBook,
  toggleBookAddedToGoodreads,
} from '../../services/storage';
import type { SavedBook } from '../../types';

type FilterMode = 'all' | 'todo' | 'added';

export default function SavedBooksScreen() {
  const [books, setBooks] = useState<SavedBook[]>([]);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [query, setQuery] = useState('');

  const refresh = useCallback(async () => {
    const list = await loadSavedBooks();
    setBooks(list);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books.filter((b) => {
      if (filter === 'todo' && b.addedToGoodreads) return false;
      if (filter === 'added' && !b.addedToGoodreads) return false;
      if (!q) return true;
      return (
        b.titleInVideoLanguage.toLowerCase().includes(q) ||
        b.englishTitle.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.authorInVideoLanguage.toLowerCase().includes(q)
      );
    });
  }, [books, filter, query]);

  const todoCount = books.filter((b) => !b.addedToGoodreads).length;
  const addedCount = books.filter((b) => b.addedToGoodreads).length;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Збережені книги</Text>
          <Text style={styles.subtitle}>
            Усього: {books.length} · На Goodreads: {addedCount}
          </Text>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Пошук за назвою чи автором..."
            placeholderTextColor={Colors.textMuted}
            value={query}
            onChangeText={setQuery}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </Pressable>
          )}
        </View>

        <View style={styles.filterRow}>
          {[
            { key: 'all' as const, label: `Усі (${books.length})` },
            { key: 'todo' as const, label: `Додати (${todoCount})` },
            { key: 'added' as const, label: `Додано ✓ (${addedCount})` },
          ].map((tab) => {
            const active = filter === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setFilter(tab.key)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="bookmark-outline" size={38} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>
              {books.length === 0
                ? 'Список книг поки порожній'
                : 'Нічого не знайдено за фільтром'}
            </Text>
            <Text style={styles.emptySub}>
              {books.length === 0
                ? 'Проаналізуйте відео у вкладці «Пошук» та натисніть іконку закладки на книгах, які хочете зберегти.'
                : 'Спробуйте змінити пошуковий запит або фільтр.'}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {filtered.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                isSaved
                isAddedToGoodreads={book.addedToGoodreads}
                onToggleSave={async () => {
                  const next = await removeSavedBook(book.id);
                  setBooks(next);
                }}
                onToggleAdded={async () => {
                  const next = await toggleBookAddedToGoodreads(book.id);
                  setBooks(next);
                }}
              />
            ))}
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
  header: {
    gap: 3,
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
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.goodreads,
    borderColor: Colors.goodreads,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  list: {
    gap: 12,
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
