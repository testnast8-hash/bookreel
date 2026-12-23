import * as cheerio from 'cheerio';
import type { DetectedBook, GoodreadsMatch } from '../types.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface GoodreadsCandidate {
  bookId: string;
  title: string;
  author: string;
  goodreadsUrl: string;
  coverUrl?: string;
  rating?: number;
  ratingsCount?: number;
  verifiedLanguage?: string;
}

const CYRILLIC_RE = /[\u0400-\u04FF]/;
const UKRAINIAN_SPECIFIC_RE = /[іїєґІЇЄҐ]/;
const RUSSIAN_ONLY_RE = /[ыэъёЫЭЪЁ]/;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ') // drop series info in parentheses like "(The Empyrean, #1)"
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((w) => w.length >= 2);
}

/**
 * Computes overlap score [0..1] between query title and candidate title.
 */
export function titleSimilarity(expected: string, candidate: string): number {
  const normA = normalizeText(expected);
  const normB = normalizeText(candidate);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (
    (normB.startsWith(normA) && normB.length <= normA.length * 1.45) ||
    (normA.startsWith(normB) && normA.length <= normB.length * 1.45)
  ) {
    return 0.9;
  }

  const tokensA = new Set(tokenize(expected));
  const tokensB = new Set(tokenize(candidate));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let matches = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      matches += 1;
    } else {
      // Handle Ukrainian/Slavic inflection suffixes by prefix matching for longer words
      for (const candTok of tokensB) {
        if (
          token.length >= 5 &&
          candTok.length >= 5 &&
          token.slice(0, 4) === candTok.slice(0, 4)
        ) {
          matches += 0.8;
          break;
        }
      }
    }
  }
  return Math.min(1, matches / tokensA.size);
}

/**
 * Checks whether a Goodreads book title matches the requested target language.
 * Especially strict for Ukrainian ('uk'): rejects Russian-only orthography (ы, э, ъ, ё)
 * and rejects pure-English titles when looking for a Ukrainian edition.
 */
export function matchesTargetLanguage(
  candidateTitle: string,
  targetLang: string,
  expectedLocalTitle: string,
  verifiedLanguage?: string
): boolean {
  const lang = targetLang.toLowerCase().slice(0, 2);

  if (verifiedLanguage && verifiedLanguage.toLowerCase().slice(0, 2) === lang) {
    // Still guard against Russian orthography if Ukrainian was requested
    if (lang === 'uk' && RUSSIAN_ONLY_RE.test(candidateTitle)) {
      return false;
    }
    return true;
  }

  if (lang === 'en') {
    return !CYRILLIC_RE.test(candidateTitle);
  }

  if (lang === 'uk') {
    // Must be Cyrillic and MUST NOT contain Russian-only letters
    if (!CYRILLIC_RE.test(candidateTitle)) return false;
    if (RUSSIAN_ONLY_RE.test(candidateTitle)) return false;

    const sim = titleSimilarity(expectedLocalTitle, candidateTitle);
    // If title has uniquely Ukrainian letters, accept with moderate similarity;
    // otherwise require strong similarity with the Ukrainian title so Russian homographs don't sneak through
    if (UKRAINIAN_SPECIFIC_RE.test(candidateTitle)) {
      return sim >= 0.45;
    }
    return sim >= 0.75;
  }

  // Other non-English languages (pl, de, fr, es, etc.)
  const sim = titleSimilarity(expectedLocalTitle, candidateTitle);
  return sim >= 0.6;
}

function upgradeGoodreadsCover(url?: string): string | undefined {
  if (!url) return undefined;
  // Goodreads thumbnails often have ._SY75_ or ._SX50_ — upgrade to crisp medium cover
  return url
    .replace(/\._S[XY]\d+_\./g, '._SY300_.')
    .replace(/\._CR\d+,\d+,\d+,\d+_\./g, '.');
}

async function fetchWithTimeout(
  url: string,
  timeoutMs = 10_000,
  accept = '*/*'
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: accept,
        'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });
    if (!res.ok) return null;
    return res;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries Goodreads public JSON autocomplete endpoint.
 */
async function searchGoodreadsAutoComplete(
  query: string
): Promise<GoodreadsCandidate[]> {
  const url = `https://www.goodreads.com/book/auto_complete?format=json&q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, 8000, 'application/json');
  if (!res) return [];

  try {
    const items = (await res.json()) as Array<{
      bookId?: string | number;
      title?: string;
      bookTitleBare?: string;
      author?: { name?: string };
      imageUrl?: string;
      bookUrl?: string;
      avgRating?: string | number;
      ratingsCount?: number;
    }>;

    if (!Array.isArray(items)) return [];

    return items
      .filter((item) => item.bookUrl && (item.title || item.bookTitleBare))
      .map((item) => {
        const rawUrl = item.bookUrl!.startsWith('http')
          ? item.bookUrl!
          : `https://www.goodreads.com${item.bookUrl}`;
        const ratingNum =
          item.avgRating !== undefined ? Number(item.avgRating) : undefined;
        return {
          bookId: String(item.bookId || ''),
          title: item.bookTitleBare || item.title || '',
          author: item.author?.name || '',
          goodreadsUrl: rawUrl,
          coverUrl: upgradeGoodreadsCover(item.imageUrl),
          rating: Number.isFinite(ratingNum) ? ratingNum : undefined,
          ratingsCount:
            typeof item.ratingsCount === 'number' ? item.ratingsCount : undefined,
        };
      });
  } catch {
    return [];
  }
}

/**
 * Scrapes Goodreads public HTML search page (better at surfacing localized/translated editions).
 */
async function searchGoodreadsHtml(query: string): Promise<GoodreadsCandidate[]> {
  const url = `https://www.goodreads.com/search?q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, 10_000, 'text/html');
  if (!res) return [];

  try {
    const html = await res.text();
    const $ = cheerio.load(html);
    const results: GoodreadsCandidate[] = [];

    $('tr[itemtype="http://schema.org/Book"]').each((_, row) => {
      const $row = $(row);
      const titleLink = $row.find('a.bookTitle').first();
      const href = titleLink.attr('href');
      const title = titleLink.text().replace(/\s+/g, ' ').trim();
      const author = $row.find('a.authorName').first().text().replace(/\s+/g, ' ').trim();
      const img = $row.find('img.bookCover').first().attr('src');
      const ratingText = $row.find('span.minirating').text();
      const ratingMatch = ratingText.match(/(\d\.\d{2})\s+avg rating/);
      const countMatch = ratingText.match(/([\d,]+)\s+ratings?/);

      if (href && title) {
        const cleanHref = href.split('?')[0];
        const idMatch = cleanHref.match(/\/book\/show\/(\d+)/);
        results.push({
          bookId: idMatch?.[1] || '',
          title,
          author,
          goodreadsUrl: cleanHref.startsWith('http')
            ? cleanHref
            : `https://www.goodreads.com${cleanHref}`,
          coverUrl: upgradeGoodreadsCover(img),
          rating: ratingMatch ? Number(ratingMatch[1]) : undefined,
          ratingsCount: countMatch
            ? Number(countMatch[1].replace(/,/g, ''))
            : undefined,
        });
      }
    });

    return results;
  } catch {
    return [];
  }
}

/**
 * Uses free Google Books API to find ISBN-13 identifiers for a localized edition
 * (e.g., Ukrainian edition ISBN), which can then resolve directly to the exact
 * localized Goodreads edition!
 */
async function findLocalizedIsbnsViaGoogleBooks(
  title: string,
  author: string,
  langCode: string
): Promise<{ isbns: string[]; fallbackCover?: string }> {
  const lang = langCode.toLowerCase().slice(0, 2);
  const query = author ? `${title} ${author}` : title;
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    query
  )}&langRestrict=${encodeURIComponent(lang)}&maxResults=5`;

  const res = await fetchWithTimeout(url, 7000, 'application/json');
  if (!res) return { isbns: [] };

  try {
    const data = (await res.json()) as {
      items?: Array<{
        volumeInfo?: {
          title?: string;
          language?: string;
          industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
          imageLinks?: { thumbnail?: string; smallThumbnail?: string };
        };
      }>;
    };

    const isbns: string[] = [];
    let fallbackCover: string | undefined;

    for (const item of data.items || []) {
      const info = item.volumeInfo;
      if (!info) continue;
      if (info.language && info.language.toLowerCase().slice(0, 2) !== lang) {
        continue;
      }
      if (info.title && titleSimilarity(title, info.title) < 0.4) {
        continue;
      }
      if (!fallbackCover) {
        const thumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail;
        if (thumb) fallbackCover = thumb.replace(/^http:/, 'https:');
      }
      for (const idObj of info.industryIdentifiers || []) {
        if (idObj.identifier && (idObj.type === 'ISBN_13' || idObj.type === 'ISBN_10')) {
          if (!isbns.includes(idObj.identifier)) {
            isbns.push(idObj.identifier);
          }
        }
      }
    }

    return { isbns: isbns.slice(0, 3), fallbackCover };
  } catch {
    return { isbns: [] };
  }
}

const DERIVATIVE_TITLE_RE =
  /^(summary(\s+of)?|study\s+guide|workbook(\s+for)?|analysis(\s+of)?|review\s+of|trivia\s+on|quicklet|instaread|blinkist)\b|(books?\s+collection|collection\s+set|box(ed)?\s+set|\d+\s+books?\s+set)/i;

function scoreCandidate(
  candidate: GoodreadsCandidate,
  expectedTitle: string,
  expectedAuthors: string[]
): number {
  const tScore = titleSimilarity(expectedTitle, candidate.title);
  const validAuthors = expectedAuthors.filter((a) => a && a.trim().length > 0);
  const aScore =
    validAuthors.length > 0
      ? Math.max(...validAuthors.map((a) => titleSimilarity(a, candidate.author)))
      : 0.5;

  // Smooth logarithmic popularity boost so real editions (100k+ ratings) beat 50-rating knockoffs
  const popularityBoost =
    candidate.ratingsCount && candidate.ratingsCount > 0
      ? Math.min(0.16, Math.log10(candidate.ratingsCount + 1) * 0.025)
      : 0;

  // Strongly penalize "Summary of ..." / "Workbook for ..." knockoffs unless explicitly requested
  const isDerivative =
    DERIVATIVE_TITLE_RE.test(candidate.title.trim()) &&
    !DERIVATIVE_TITLE_RE.test(expectedTitle.trim());
  const derivativePenalty = isDerivative ? -0.45 : 0;

  // If title is a near-exact match, don't let Cyrillic/Latin author script mismatch sink the score
  const effectiveAuthorScore =
    tScore >= 0.85 && !isDerivative ? Math.max(aScore, 0.5) : aScore;

  return tScore * 0.68 + effectiveAuthorScore * 0.24 + popularityBoost + derivativePenalty;
}

function pickBestCandidate(
  candidates: GoodreadsCandidate[],
  expectedTitle: string,
  expectedAuthors: string[],
  minScore = 0.42
): GoodreadsCandidate | null {
  if (candidates.length === 0) return null;
  let best: GoodreadsCandidate | null = null;
  let bestScore = -1;

  for (const cand of candidates) {
    const s = scoreCandidate(cand, expectedTitle, expectedAuthors);
    if (s > bestScore) {
      bestScore = s;
      best = cand;
    }
  }

  return best && bestScore >= minScore ? best : null;
}

/**
 * Finds the best Goodreads link for a detected book, strictly respecting the video language:
 * 1. If the video is in a non-English language (e.g. Ukrainian 'uk'), search Goodreads for
 *    the edition in that language first (via Goodreads search, autocomplete, and localized ISBN).
 * 2. If a matching edition in the video language exists -> return it (plus English URL as alternate).
 * 3. If NOT found in the video language -> automatically fall back to the English Goodreads edition.
 * 4. If Goodreads cannot be reached directly -> return a clean Goodreads search URL so the button always works.
 */
export async function findGoodreadsForBook(
  book: DetectedBook,
  videoLanguage: string
): Promise<GoodreadsMatch> {
  const lang = (videoLanguage || 'en').toLowerCase().slice(0, 2);
  const isEnglishVideo = lang === 'en';

  // Helper to find the English edition
  const searchEnglishEdition = async (): Promise<GoodreadsCandidate | null> => {
    const engTitle = book.englishTitle || book.titleInVideoLanguage;
    const engAuthors = [book.author, book.authorInVideoLanguage].filter(Boolean);
    const engQuery = [engTitle, book.author].filter(Boolean).join(' ').trim();
    if (!engQuery) return null;

    const [withAuthorAuto, titleOnlyAuto] = await Promise.all([
      searchGoodreadsAutoComplete(engQuery),
      engTitle && engTitle !== engQuery
        ? searchGoodreadsAutoComplete(engTitle)
        : Promise.resolve([]),
    ]);

    const nonCyrillicAuto = [...withAuthorAuto, ...titleOnlyAuto].filter(
      (c) => !CYRILLIC_RE.test(c.title)
    );
    const bestAuto = pickBestCandidate(nonCyrillicAuto, engTitle, engAuthors, 0.4);
    if (bestAuto) return bestAuto;

    const htmlResults = await searchGoodreadsHtml(engQuery);
    const nonCyrillicHtml = htmlResults.filter((c) => !CYRILLIC_RE.test(c.title));
    return pickBestCandidate(nonCyrillicHtml, engTitle, engAuthors, 0.38);
  };

  // Case 1: Video is already in English
  if (isEnglishVideo) {
    const englishMatch = await searchEnglishEdition();
    if (englishMatch) {
      return {
        goodreadsUrl: englishMatch.goodreadsUrl,
        matchedTitle: englishMatch.title,
        matchedAuthor: englishMatch.author || book.author,
        coverUrl: englishMatch.coverUrl,
        rating: englishMatch.rating,
        ratingsCount: englishMatch.ratingsCount,
        matchedLanguage: 'en',
        isFallbackToEnglish: false,
        isSearchFallback: false,
      };
    }

    const fallbackQuery = [book.englishTitle || book.titleInVideoLanguage, book.author]
      .filter(Boolean)
      .join(' ');
    return {
      goodreadsUrl: `https://www.goodreads.com/search?q=${encodeURIComponent(fallbackQuery)}`,
      matchedTitle: book.englishTitle || book.titleInVideoLanguage,
      matchedAuthor: book.author,
      matchedLanguage: 'en',
      isFallbackToEnglish: false,
      isSearchFallback: true,
    };
  }

  // Case 2: Non-English video (e.g., Ukrainian 'uk') -> search localized edition first!
  const localTitle = book.titleInVideoLanguage || book.englishTitle;
  const localAuthor = book.authorInVideoLanguage || book.author;
  const allAuthors = [localAuthor, book.author].filter(Boolean);

  // Run localized Goodreads queries (both title+author AND title-only!) + Google Books ISBN + English fallback in parallel
  const [
    localAutoWithAuthor,
    localAutoTitleOnly,
    localHtml1,
    googleBooksLocal,
    englishEdition,
  ] = await Promise.all([
    localAuthor
      ? searchGoodreadsAutoComplete(`${localTitle} ${localAuthor}`.trim())
      : Promise.resolve([]),
    localTitle ? searchGoodreadsAutoComplete(localTitle) : Promise.resolve([]),
    searchGoodreadsHtml(`${localTitle} ${localAuthor}`.trim()),
    findLocalizedIsbnsViaGoogleBooks(localTitle, localAuthor, lang),
    searchEnglishEdition(),
  ]);

  const localizedCandidates: GoodreadsCandidate[] = [];

  // Strategy A: Direct ISBN lookup on Goodreads (highest precision for Ukrainian editions!)
  if (googleBooksLocal.isbns.length > 0) {
    const isbnLookups = await Promise.all(
      googleBooksLocal.isbns.map((isbn) => searchGoodreadsAutoComplete(isbn))
    );
    for (const list of isbnLookups) {
      for (const item of list) {
        if (matchesTargetLanguage(item.title, lang, localTitle, lang)) {
          localizedCandidates.push({
            ...item,
            coverUrl: item.coverUrl || googleBooksLocal.fallbackCover,
            verifiedLanguage: lang,
          });
        }
      }
    }
  }

  // Strategy B: Goodreads autocomplete (title+author and title-only) + HTML search filtered for target language
  for (const cand of [...localAutoWithAuthor, ...localAutoTitleOnly, ...localHtml1]) {
    if (matchesTargetLanguage(cand.title, lang, localTitle)) {
      localizedCandidates.push(cand);
    }
  }

  // Strategy C: Try title-only HTML search if still nothing in target language
  if (localizedCandidates.length === 0 && localTitle) {
    const titleOnlyHtml = await searchGoodreadsHtml(localTitle);
    for (const cand of titleOnlyHtml) {
      if (matchesTargetLanguage(cand.title, lang, localTitle)) {
        localizedCandidates.push(cand);
      }
    }
  }

  const bestLocal = pickBestCandidate(
    localizedCandidates,
    localTitle,
    allAuthors,
    0.42
  );

  if (bestLocal) {
    return {
      goodreadsUrl: bestLocal.goodreadsUrl,
      matchedTitle: bestLocal.title,
      matchedAuthor: bestLocal.author || localAuthor,
      coverUrl:
        bestLocal.coverUrl ||
        googleBooksLocal.fallbackCover ||
        englishEdition?.coverUrl,
      rating: bestLocal.rating ?? englishEdition?.rating,
      ratingsCount: bestLocal.ratingsCount ?? englishEdition?.ratingsCount,
      matchedLanguage: lang,
      isFallbackToEnglish: false,
      isSearchFallback: false,
      alternateEnglishUrl:
        englishEdition && englishEdition.goodreadsUrl !== bestLocal.goodreadsUrl
          ? englishEdition.goodreadsUrl
          : undefined,
    };
  }

  // No edition in the video's language was found on Goodreads -> fallback to English version!
  if (englishEdition) {
    return {
      goodreadsUrl: englishEdition.goodreadsUrl,
      matchedTitle: englishEdition.title,
      matchedAuthor: englishEdition.author || book.author,
      coverUrl: englishEdition.coverUrl || googleBooksLocal.fallbackCover,
      rating: englishEdition.rating,
      ratingsCount: englishEdition.ratingsCount,
      matchedLanguage: 'en',
      isFallbackToEnglish: true,
      isSearchFallback: false,
    };
  }

  // Last-resort fallback: clean Goodreads search URL
  const query = book.isOriginallyInVideoLanguage
    ? `${localTitle} ${localAuthor}`.trim()
    : `${book.englishTitle || localTitle} ${book.author}`.trim();

  return {
    goodreadsUrl: `https://www.goodreads.com/search?q=${encodeURIComponent(query)}`,
    matchedTitle: book.isOriginallyInVideoLanguage
      ? localTitle
      : book.englishTitle || localTitle,
    matchedAuthor: book.author || localAuthor,
    coverUrl: googleBooksLocal.fallbackCover,
    matchedLanguage: book.isOriginallyInVideoLanguage ? lang : 'en',
    isFallbackToEnglish: !book.isOriginallyInVideoLanguage,
    isSearchFallback: true,
  };
}
