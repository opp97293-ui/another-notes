import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createShortUrlWithService,
  getShortenerConfigFromEnv,
  validateExternalHttpUrl,
} from './shortenerServer';

test('validateExternalHttpUrl allows valid https URLs and blocks private/unsafe schemes', () => {
  const valid = validateExternalHttpUrl('https://notes-search.example.com/?pack=z.abc123');
  assert.equal(valid.ok, true);

  assert.equal(validateExternalHttpUrl('javascript:alert(1)').ok, false);
  assert.equal(validateExternalHttpUrl('http://127.0.0.1:3000/test').ok, false);
  assert.equal(validateExternalHttpUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateExternalHttpUrl('http://localhost:8080/').ok, false);
});

test('createShortUrlWithService forwards x-api-key and returns shortUrl cleanly', async () => {
  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody = '';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers as Record<string, string>) || {};
    capturedBody = String(init?.body || '');
    return new Response(
      JSON.stringify({
        shortUrl: 'https://short.example.com/k8x2p9',
        code: 'k8x2p9',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await createShortUrlWithService(
    {
      targetUrl: 'https://student.example.com/?pack=z.longtoken123',
      title: 'MHD 5 Notes',
      baseUrl: 'https://short.example.com/',
      apiKey: 'test_api_key_value',
    },
    mockFetch
  );

  assert.equal(capturedUrl, 'https://short.example.com/api/shorten');
  assert.equal(capturedHeaders['x-api-key'], 'test_api_key_value');
  assert.deepEqual(JSON.parse(capturedBody), {
    url: 'https://student.example.com/?pack=z.longtoken123',
    title: 'MHD 5 Notes',
  });
  assert.equal(result.shortUrl, 'https://short.example.com/k8x2p9');
  assert.equal(result.code, 'k8x2p9');
});

test('createShortUrlWithService falls back to baseUrl + code when shortUrl omitted and reads env cleanly', async () => {
  const mockFetch = (async () =>
    new Response(JSON.stringify({ code: 'abc99' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const res = await createShortUrlWithService(
    {
      targetUrl: 'https://student.example.com/?pack=z.abc',
      baseUrl: 'https://short.example.com',
      apiKey: 'test_key',
    },
    mockFetch
  );

  assert.equal(res.shortUrl, 'https://short.example.com/abc99');

  const prevBase = process.env.SHORTENER_BASE_URL;
  const prevKey = process.env.SHORTENER_API_KEY;
  process.env.SHORTENER_BASE_URL = 'https://short.example.com/';
  process.env.SHORTENER_API_KEY = 'secret_val';
  try {
    const cfg = getShortenerConfigFromEnv();
    assert.equal(cfg.configured, true);
    assert.equal(cfg.baseUrl, 'https://short.example.com');
  } finally {
    if (prevBase !== undefined) process.env.SHORTENER_BASE_URL = prevBase;
    else delete process.env.SHORTENER_BASE_URL;
    if (prevKey !== undefined) process.env.SHORTENER_API_KEY = prevKey;
    else delete process.env.SHORTENER_API_KEY;
  }
});
