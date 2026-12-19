import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/theme';
import { checkServerHealth } from '../../services/api';
import { loadSettings, saveSettings } from '../../services/storage';
import type { HealthStatus } from '../../types';

export default function SettingsScreen() {
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    loadSettings().then((s) => {
      setApiBaseUrl(s.apiBaseUrl);
      setGeminiApiKey(s.geminiApiKey);
    });
  }, []);

  const handleSave = async () => {
    const saved = await saveSettings({ apiBaseUrl, geminiApiKey });
    setApiBaseUrl(saved.apiBaseUrl);
    setGeminiApiKey(saved.geminiApiKey);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleCheckConnection = async () => {
    setChecking(true);
    setHealth(null);
    setHealthError(null);
    try {
      const saved = await saveSettings({ apiBaseUrl, geminiApiKey });
      const status = await checkServerHealth(saved.apiBaseUrl);
      setHealth(status);
    } catch (err) {
      setHealthError(
        err instanceof Error ? err.message : 'Не вдалося підключитися.'
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Налаштування</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Підключення до сервера</Text>
          <Text style={styles.hint}>
            Вкажіть адресу вашого безкоштовного сервера на Render або Hugging
            Face Spaces (наприклад, https://bookreel-api.onrender.com) або
            локальний IP комп'ютера.
          </Text>

          <Text style={styles.label}>URL сервера</Text>
          <TextInput
            style={styles.input}
            placeholder="https://bookreel-api.onrender.com"
            placeholderTextColor={Colors.textMuted}
            value={apiBaseUrl}
            onChangeText={setApiBaseUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />

          <Text style={styles.label}>
            Google Gemini API ключ (безкоштовний, опціонально)
          </Text>
          <Text style={styles.hint}>
            Якщо ключ уже додано в налаштуваннях сервера (GEMINI_API_KEY), це
            поле можна залишити порожнім.
          </Text>
          <TextInput
            style={styles.input}
            placeholder="AIza..."
            placeholderTextColor={Colors.textMuted}
            value={geminiApiKey}
            onChangeText={setGeminiApiKey}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />

          <Pressable
            style={styles.linkRow}
            onPress={() =>
              Linking.openURL('https://aistudio.google.com/apikey').catch(
                () => {}
              )
            }
          >
            <Ionicons name="key-outline" size={15} color={Colors.accent} />
            <Text style={styles.linkText}>
              Отримати безкоштовний Gemini ключ у Google AI Studio ↗
            </Text>
          </Pressable>

          <View style={styles.btnRow}>
            <Pressable style={styles.primaryBtn} onPress={handleSave}>
              <Text style={styles.primaryBtnText}>
                {savedNotice ? 'Збережено ✓' : 'Зберегти'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={handleCheckConnection}
              disabled={checking}
            >
              {checking ? (
                <ActivityIndicator size="small" color={Colors.text} />
              ) : (
                <Text style={styles.secondaryBtnText}>Перевірити зв'язок</Text>
              )}
            </Pressable>
          </View>

          {health && (
            <View style={styles.statusOk}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={Colors.success}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.statusOkTitle}>Сервер працює</Text>
                <Text style={styles.statusOkSub}>
                  Модель: {health.geminiModel} · yt-dlp:{' '}
                  {health.ytdlpAvailable ? 'увімкнено' : 'полегшений режим'} ·
                  Ключ на сервері:{' '}
                  {health.hasServerGeminiKey ? 'є' : 'потрібно вказати вище'}
                </Text>
              </View>
            </View>
          )}

          {healthError && (
            <View style={styles.statusErr}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={Colors.danger}
              />
              <Text style={styles.statusErrText}>{healthError}</Text>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Меню «Поділитися» з TikTok / Shorts / Reels
          </Text>

          <View style={styles.guideBlock}>
            <Text style={styles.guideHeading}>📱 Android (APK)</Text>
            <Text style={styles.guideText}>
              Після встановлення APK-файлу BookReel автоматично з'явиться в
              системному меню «Поділитися» в TikTok, YouTube та Instagram.
              Просто оберіть BookReel — посилання відкриється і проаналізується
              автоматично.
            </Text>
          </View>

          <View style={styles.guideBlock}>
            <Text style={styles.guideHeading}>🍎 iOS (безкоштовно через Команди / Shortcut)</Text>
            <Text style={styles.guideText}>
              1. Відкрийте стандартний додаток «Команди» (Shortcuts) на iPhone.
              {'\n'}2. Створіть нову команду з увімкненою опцією «Показувати в
              меню Поділитися» (приймати URL / Текст).{'\n'}3. Додайте дію
              «Відкрити URL» з адресою:{'\n'}
              bookreel://analyze?url=[Вхідні дані команди]{'\n'}
              4. Тепер у TikTok / Reels / Shorts тисніть «Поділитися» → ваша
              команда — і BookReel одразу знайде книги!
            </Text>
          </View>
        </View>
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
    paddingBottom: 36,
    gap: 16,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    marginTop: 4,
  },
  hint: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 17,
  },
  input: {
    backgroundColor: Colors.background,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: Colors.text,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.accent,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: Colors.accent,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: Colors.surfaceWarm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: Colors.text,
    fontWeight: '700',
    fontSize: 14,
  },
  statusOk: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Colors.successLight,
    padding: 10,
    borderRadius: 10,
    alignItems: 'flex-start',
  },
  statusOkTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.success,
  },
  statusOkSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  statusErr: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Colors.dangerLight,
    padding: 10,
    borderRadius: 10,
    alignItems: 'flex-start',
  },
  statusErrText: {
    flex: 1,
    fontSize: 12,
    color: Colors.danger,
  },
  guideBlock: {
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 12,
    gap: 5,
  },
  guideHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  guideText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
});
