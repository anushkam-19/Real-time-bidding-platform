import test from 'node:test';
import assert from 'node:assert/strict';
import { moneyToCents, closingDate, imageUrl } from '../src/validation.js';

test('USD values use exact integer cents and reject unsafe amounts', () => {
  assert.equal(moneyToCents('0.01'), 1);
  assert.equal(moneyToCents('10.05'), 1005);
  assert.throws(() => moneyToCents('10.005'));
  assert.throws(() => moneyToCents('0'));
  assert.throws(() => moneyToCents('90000000000.01'));
});

test('auction fields reject unsafe URLs and past closing times', () => {
  assert.throws(() => imageUrl('javascript:alert(1)'));
  assert.throws(() => imageUrl('https://example.com/tracker.jpg'));
  assert.equal(imageUrl('/demo-camera.svg'), '/demo-camera.svg');
  assert.throws(() => closingDate(new Date(Date.now() - 1000).toISOString()));
});
