import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { extractSupportedUrl } from './api';

/**
 * Listens for incoming video URLs from:
 * 1. Deep links: bookreel://analyze?url=https://... (ideal for iOS Shortcuts & Android links)
 * 2. Web query parameter: https://your-app/?url=https://...
 * 3. Native OS Share Sheet via expo-share-intent (when running in a native APK / dev build)
 *
 * Safely no-ops native share intent inside Expo Go so the app never crashes.
 */
export function useIncomingSharedUrl(onUrlReceived: (url: string) => void) {
  const callbackRef = useRef(onUrlReceived);
  callbackRef.current = onUrlReceived;
  const lastHandledRef = useRef<string>('');

  const dispatchIfNew = (candidate: string | null | undefined) => {
    if (!candidate) return;
    const extracted = extractSupportedUrl(candidate) || candidate.trim();
    if (!extracted || extracted === lastHandledRef.current) return;
    if (!/^https?:\/\//i.test(extracted)) return;
    lastHandledRef.current = extracted;
    callbackRef.current(extracted);
  };

  // 1. Handle Expo Linking deep links (bookreel://analyze?url=...) and Web ?url=...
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

  // 2. Native Share Sheet support (Android APK / custom iOS build)
  useEffect(() => {
    const isExpoGo = Constants.appOwnership === 'expo';
    if (Platform.OS === 'web' || isExpoGo) {
      return;
    }

    let cleanup: (() => void) | undefined;
    try {
      // Dynamic require keeps Expo Go & Web completely crash-free
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ShareIntentModule = require('expo-share-intent');
      const getShareIntent = ShareIntentModule?.getShareIntent;
      const addChangeListener = ShareIntentModule?.addChangeListener;

      if (typeof getShareIntent === 'function') {
        const current = getShareIntent();
        const sharedText = current?.webUrl || current?.text;
        if (sharedText) {
          dispatchIfNew(sharedText);
        }
      }

      if (typeof addChangeListener === 'function') {
        const sub = addChangeListener((event: { value?: { webUrl?: string; text?: string } }) => {
          const sharedText = event?.value?.webUrl || event?.value?.text;
          if (sharedText) {
            dispatchIfNew(sharedText);
          }
        });
        cleanup = () => sub?.remove?.();
      }
    } catch {
      // Native share module not linked in this build — deep link & clipboard still work
    }

    return () => {
      cleanup?.();
    };
  }, []);
}
