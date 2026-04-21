import { describe, test, expect } from '@jest/globals';
import {
  nextVoiceFilename,
  nextTttFilename,
  getFileExtension,
  validateAudioFile,
  validateImageFile,
} from '../server/src/utils/fileVersioning.js';

describe('nextVoiceFilename', () => {
  test('returns path with audio/ prefix', () => {
    expect(nextVoiceFilename(1, 1, 'mp3')).toMatch(/^audio\//);
  });

  test('includes voice_id and version in the filename', () => {
    expect(nextVoiceFilename(7, 3, 'mp3')).toMatch(/voice_7_v3_/);
  });

  test('includes the file extension', () => {
    expect(nextVoiceFilename(1, 1, 'wav')).toMatch(/\.wav$/);
  });

  test('generates a unique filename on each call (UUID cache-busting)', () => {
    const a = nextVoiceFilename(1, 1, 'mp3');
    const b = nextVoiceFilename(1, 1, 'mp3');
    expect(a).not.toBe(b);
  });
});

describe('nextTttFilename', () => {
  test('returns path with images/ prefix', () => {
    expect(nextTttFilename(1, 1, 'png')).toMatch(/^images\//);
  });

  test('includes item_id and version in the filename', () => {
    expect(nextTttFilename(4, 2, 'jpg')).toMatch(/ttt_4_v2_/);
  });

  test('includes the file extension', () => {
    expect(nextTttFilename(1, 1, 'jpeg')).toMatch(/\.jpeg$/);
  });

  test('generates a unique filename on each call', () => {
    const a = nextTttFilename(1, 1, 'png');
    const b = nextTttFilename(1, 1, 'png');
    expect(a).not.toBe(b);
  });
});

describe('getFileExtension', () => {
  test('extracts extension from a simple filename', () => {
    expect(getFileExtension('audio.mp3')).toBe('mp3');
  });

  test('lowercases the extension', () => {
    expect(getFileExtension('photo.PNG')).toBe('png');
    expect(getFileExtension('track.MP3')).toBe('mp3');
  });

  test('handles filenames with a path prefix', () => {
    expect(getFileExtension('uploads/voices/file.wav')).toBe('wav');
  });

  test('returns empty string when there is no extension', () => {
    expect(getFileExtension('Makefile')).toBe('');
  });

  test('returns the last extension when the filename has multiple dots', () => {
    expect(getFileExtension('backup.2024.mp3')).toBe('mp3');
  });
});

// Config defaults: MAX_AUDIO_MB=30, MAX_IMAGE_MB=10 (set in setup.js)
const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

describe('validateAudioFile', () => {
  test('accepts audio/mpeg within size limit', () => {
    expect(validateAudioFile({ mimetype: 'audio/mpeg', size: 1024 })).toBe(true);
  });

  test('accepts audio/wav within size limit', () => {
    expect(validateAudioFile({ mimetype: 'audio/wav', size: 1024 })).toBe(true);
  });

  test('accepts audio/mp3 within size limit', () => {
    expect(validateAudioFile({ mimetype: 'audio/mp3', size: 1024 })).toBe(true);
  });

  test('accepts a file exactly at the size limit (boundary)', () => {
    expect(validateAudioFile({ mimetype: 'audio/mpeg', size: MAX_AUDIO_BYTES })).toBe(true);
  });

  test('rejects an unsupported MIME type (video/mp4)', () => {
    expect(() => validateAudioFile({ mimetype: 'video/mp4', size: 1024 }))
      .toThrow('Invalid audio file type');
  });

  test('rejects an image masquerading as audio', () => {
    expect(() => validateAudioFile({ mimetype: 'image/png', size: 1024 })).toThrow();
  });

  test('rejects a file one byte over the size limit', () => {
    expect(() => validateAudioFile({ mimetype: 'audio/mpeg', size: MAX_AUDIO_BYTES + 1 }))
      .toThrow('Audio file too large');
  });
});

describe('validateImageFile', () => {
  test('accepts image/png within size limit', () => {
    expect(validateImageFile({ mimetype: 'image/png', size: 1024 })).toBe(true);
  });

  test('accepts image/jpeg within size limit', () => {
    expect(validateImageFile({ mimetype: 'image/jpeg', size: 1024 })).toBe(true);
  });

  test('accepts image/jpg within size limit', () => {
    expect(validateImageFile({ mimetype: 'image/jpg', size: 1024 })).toBe(true);
  });

  test('accepts a file exactly at the size limit (boundary)', () => {
    expect(validateImageFile({ mimetype: 'image/png', size: MAX_IMAGE_BYTES })).toBe(true);
  });

  test('rejects an unsupported MIME type (audio/mpeg)', () => {
    expect(() => validateImageFile({ mimetype: 'audio/mpeg', size: 1024 }))
      .toThrow('Invalid image file type');
  });

  test('rejects a file one byte over the size limit', () => {
    expect(() => validateImageFile({ mimetype: 'image/png', size: MAX_IMAGE_BYTES + 1 }))
      .toThrow('Image file too large');
  });
});
