import React, { useEffect } from 'react';
import { router } from 'expo-router';

/**
 * Handles deep links like `bookreel://analyze?url=...` (e.g. from iOS Shortcuts)
 * by immediately returning to the main Analyze tab where `useIncomingSharedUrl`
 * automatically triggers the analysis.
 */
export default function AnalyzeDeepLinkRedirect() {
  useEffect(() => {
    router.replace('/(tabs)');
  }, []);

  return null;
}
