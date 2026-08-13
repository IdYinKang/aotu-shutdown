import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampMinutes,
  formatRemaining,
  formatScheduledAt,
  secondsUntil,
  toLocalInputValue
} from '../src/lib/time.ts';

test('formatRemaining formats hours, minutes and seconds', () => {
  assert.equal(formatRemaining(0), '00:00:00');
  assert.equal(formatRemaining(3661000), '01:01:01');
  assert.equal(formatRemaining(-500), '00:00:00');
});

test('clampMinutes keeps values inside the supported range', () => {
  assert.equal(clampMinutes(30), 30);
  assert.equal(clampMinutes(0), 1);
  assert.equal(clampMinutes(999999), 43200);
  assert.equal(clampMinutes('not-a-number'), 1);
});

test('secondsUntil never returns negative values', () => {
  assert.ok(secondsUntil(Date.now() + 5000) >= 4);
  assert.equal(secondsUntil(Date.now() - 5000), 0);
});

test('formatScheduledAt returns a padded local timestamp', () => {
  const date = new Date(2026, 0, 5, 9, 7);
  const result = formatScheduledAt(date.getTime());
  assert.match(result, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(result.endsWith('09:07'), true);
});

test('toLocalInputValue matches datetime-local input format', () => {
  const date = new Date(2026, 6, 14, 8, 5);
  const result = toLocalInputValue(date);
  assert.match(result, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(result.includes('T'), true);
});
