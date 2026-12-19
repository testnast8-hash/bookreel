import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../constants/theme';

const STEPS = [
  'Отримуємо відео, аудіо та опис...',
  'Gemini розпізнає мову та книги у відео...',
  'Шукаємо видання потрібною мовою на Goodreads...',
];

export function LoadingPipeline() {
  const [stepIdx, setStepIdx] = useState(0);
  const [showColdStartHint, setShowColdStartHint] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setStepIdx(1), 5000);
    const t2 = setTimeout(() => setStepIdx(2), 13000);
    const t3 = setTimeout(() => setShowColdStartHint(true), 8000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  return (
    <View style={styles.box}>
      <ActivityIndicator size="large" color={Colors.accent} />
      <Text style={styles.title}>{STEPS[stepIdx]}</Text>
      <View style={styles.dots}>
        {STEPS.map((label, i) => (
          <View
            key={label}
            style={[
              styles.stepBar,
              i <= stepIdx ? styles.stepBarActive : styles.stepBarIdle,
            ]}
          />
        ))}
      </View>
      {showColdStartHint && (
        <Text style={styles.hint}>
          Якщо сервер розміщено на безкоштовному тарифі (Render / Hugging Face),
          перший запит після паузи може тривати 20–35 секунд.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    maxWidth: 240,
  },
  stepBar: {
    flex: 1,
    height: 5,
    borderRadius: 999,
  },
  stepBarActive: {
    backgroundColor: Colors.accent,
  },
  stepBarIdle: {
    backgroundColor: Colors.surfaceWarm,
  },
  hint: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 17,
  },
});
