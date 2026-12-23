import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useShareIntent } from 'expo-share-intent';
import { extractSupportedUrl } from './api';

/**
 * Listens for incoming video URLs from:
 * 1. Native Android/iOS Share Sheet via expo-share-intent (when installed as APK / native build)
 * 2. Deep links: bookreel://analyze?url=https://... (ideal for iOS Shortcuts & Android links)
 * 3. Web query parameter: https://your-app/?url=https://...
 *
 * Automatically disables native share intent in Expo Go & Web so it never crashes.
 */
export function useIncomingSharedUrl(onUrlReceived: (url: string) => void) {
  const callbackRef = useRef(onUrlReceived);
  callbackRef.current = onUrlReceived;
  const lastHandledRef = useRef<string>('');

  const isNativeShareAvailable =
    Platform.OS !== 'web' && Constants.appOwnership !== 'expo';

  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({
    disabled: !isNativeShareAvailable,
    resetOnBackground: true,
  });

  const dispatchIfNew = (candidate: string | null | undefined) => {
    if (!candidate) return;
    const extracted = extractSupportedUrl(candidate) || candidate.trim();
    if (!extracted || extracted === lastHandledRef.current) return;
    if (!/^https?:\/\//i.test(extracted)) return;
    lastHandledRef.current = extracted;
    callbackRef.current(extracted);
  };

  // 1. Native OS Share Sheet (Samsung / Android APK)
  useEffect(() => {
    if (!hasShareIntent) return;
    const sharedText = shareIntent?.webUrl || shareIntent?.text;
    if (sharedText) {
      dispatchIfNew(sharedText);
    }
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent]);

  // 2. Deep links (bookreel://analyze?url=...) and Web ?url=...
  useEffect(() => {
    const parseDeepLink = (rawUrl: string | null) => {
      if (!rawUrl) return;
      try {
        const parsed = Linking.parse(rawUrl);
        const paramUrl =
          typeof parsed.queryParams?.url === 'string'
            ? parsed.queryParams.url
            : typeof parsed.queryParams?.text === 'string'
              ? parsed.queryParams.text
              : null;
        if (paramUrl) {
          dispatchIfNew(decodeURIComponent(paramUrl));
        }
      } catch {
        // ignore invalid deep links
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const webUrl = params.get('url') || params.get('text');
      if (webUrl) {
        dispatchIfNew(webUrl);
      }
      return;
    }

    Linking.getInitialURL().then(parseDeepLink).catch(() => {});
    const sub = Linking.addEventListener('url', (event) => {
      parseDeepLink(event.url);
    });

    return () => {
      sub.remove();
    };
  }, []);
}
