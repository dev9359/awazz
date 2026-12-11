import { describe, expect, it } from 'vitest';
import { describeMicError, pickRecordingMime } from './media';

describe('recording format choice', () => {
  it('prefers webm/opus on Android Chrome', () => {
    expect(pickRecordingMime(() => true)).toBe('audio/webm;codecs=opus');
  });
  it('falls back to mp4 on iPhone Safari', () => {
    expect(pickRecordingMime((m) => m === 'audio/mp4')).toBe('audio/mp4');
  });
  it('returns undefined when nothing is supported so the browser default is used', () => {
    expect(pickRecordingMime(() => false)).toBeUndefined();
  });
});

describe('microphone errors', () => {
  it('explains a blocked microphone', () => {
    expect(describeMicError({ name: 'NotAllowedError' })).toMatch(/blocked/);
  });
  it('explains missing hardware and unknown failures', () => {
    expect(describeMicError({ name: 'NotFoundError' })).toMatch(/No microphone/);
    expect(describeMicError(new Error('x'))).toMatch(/Could not start/);
  });
});
