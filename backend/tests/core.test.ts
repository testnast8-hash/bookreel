import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  matchesTargetLanguage,
  titleSimilarity,
} from '../src/services/goodreadsSearch.js';
import {
  detectPlatform,
  extractUrlFromText,
  extractYouTubeVideoId,
  isSupportedVideoUrl,
} from '../src/services/urlUtils.js';

describe('urlUtils', () => {
  it('extracts URL from messy TikTok share text', () => {
    const shared =
      'Топ-5 фентезі книг на осінь! https://vm.tiktok.com/ZM6abc123/ #booktok';
    assert.equal(extractUrlFromText(shared), 'https://vm.tiktok.com/ZM6abc123/');
  });

  it('handles bare domain links without protocol', () => {
    assert.equal(
      extractUrlFromText('vm.tiktok.com/ZM6xyz/'),
      'https://vm.tiktok.com/ZM6xyz/'
    );
  });

  it('detects TikTok, YouTube Shorts, and Instagram Reels correctly', () => {
    assert.equal(
      detectPlatform('https://www.tiktok.com/@user/video/731234567890'),
      'tiktok'
    );
    assert.equal(
      detectPlatform('https://youtube.com/shorts/abcDEF12345?feature=share'),
      'youtube'
    );
    assert.equal(
      detectPlatform('https://www.instagram.com/reel/C1234567890/'),
      'instagram'
    );
    assert.equal(detectPlatform('https://example.com/video'), 'unknown');
    assert.equal(isSupportedVideoUrl('https://youtu.be/dQw4w9WgXcQ'), true);
    assert.equal(isSupportedVideoUrl('https://google.com'), false);
  });

  it('extracts YouTube video ID from Shorts, watch, and youtu.be URLs', () => {
    assert.equal(
      extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
      'dQw4w9WgXcQ'
    );
    assert.equal(
      extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=123'),
      'dQw4w9WgXcQ'
    );
    assert.equal(
      extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      'dQw4w9WgXcQ'
    );
  });
});

describe('goodreadsSearch language matching', () => {
  it('accepts genuine Ukrainian titles when video language is uk', () => {
    assert.equal(
      matchesTargetLanguage('Четверте крило', 'uk', 'Четверте крило'),
      true
    );
    assert.equal(
      matchesTargetLanguage(
        'Я бачу, вас цікавить пітьма',
        'uk',
        'Я бачу, вас цікавить пітьма'
      ),
      true
    );
  });

  it('rejects Russian titles (with ы/э/ъ/ё) when video language is uk', () => {
    assert.equal(
      matchesTargetLanguage('Четвёртое крыло', 'uk', 'Четверте крило'),
      false
    );
    assert.equal(
      matchesTargetLanguage('Эффект бабочки', 'uk', 'Ефект метелика'),
      false
    );
  });

  it('rejects English titles as Ukrainian matches so fallback logic triggers explicitly', () => {
    assert.equal(
      matchesTargetLanguage('Fourth Wing', 'uk', 'Четверте крило'),
      false
    );
  });

  it('computes high title similarity even with Goodreads series suffixes', () => {
    const score = titleSimilarity(
      'Fourth Wing',
      'Fourth Wing (The Empyrean, #1)'
    );
    assert.ok(score >= 0.85, `Expected >= 0.85, got ${score}`);
  });
});
