import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlatformMeta } from '../constants/theme';
import type { VideoPlatform } from '../types';

interface Props {
  platform: VideoPlatform;
}

export function PlatformBadge({ platform }: Props) {
  const meta = PlatformMeta[platform] || PlatformMeta.unknown;
  const iconName: keyof typeof Ionicons.glyphMap =
    platform === 'tiktok'
      ? 'musical-notes'
      : platform === 'youtube'
        ? 'logo-youtube'
        : platform === 'instagram'
          ? 'logo-instagram'
          : 'videocam-outline';

  return (
    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
      <Ionicons name={iconName} size={13} color={meta.color} />
      <Text style={[styles.text, { color: meta.color }]}>{meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
