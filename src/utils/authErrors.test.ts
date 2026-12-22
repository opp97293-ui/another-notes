import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAuthError } from './authErrors';

test('formatAuthError maps popup-blocked to helpful popup/new-tab message', () => {
  const res = formatAuthError({ code: 'auth/popup-blocked' }, 'ais-dev.run.app');
  assert.equal(res.code, 'auth/popup-blocked');
  assert.equal(res.showOpenInNewTabHint, true);
  assert.ok(res.message.includes('blocked the Google sign-in pop-up'));
});

test('formatAuthError maps unauthorized-domain with hostname context', () => {
  const res = formatAuthError({ code: 'auth/unauthorized-domain' }, 'localhost');
  assert.equal(res.code, 'auth/unauthorized-domain');
  assert.equal(res.showOpenInNewTabHint, false);
  assert.ok(res.message.includes('localhost'));
});

test('formatAuthError falls back to real message for unknown errors', () => {
  const res = formatAuthError({ code: 'auth/internal-error', message: 'Internal failure' });
  assert.ok(res.message.includes('auth/internal-error'));
  assert.ok(res.message.includes('Internal failure'));
});
