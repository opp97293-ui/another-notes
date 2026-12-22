import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MARKETING_CONFIG,
  buildWhatsAppInquiryUrl,
  detectPackContentFocus,
  mergeMarketingConfigs,
  resolveSmartCrossSell,
  sanitizeExternalHttpUrl,
  sanitizeMarketingConfig,
  sanitizeWhatsAppDigits,
} from './marketingConfig';

test('sanitizeExternalHttpUrl and sanitizeWhatsAppDigits block unsafe protocols and clean phone numbers', () => {
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalHttpUrl('data:text/html,xss'), '');
  assert.equal(
    sanitizeExternalHttpUrl('t.me/gnkedusolution'),
    'https://t.me/gnkedusolution'
  );
  assert.equal(
    sanitizeExternalHttpUrl('https://whatsapp.com/channel/0029Va123'),
    'https://whatsapp.com/channel/0029Va123'
  );
  assert.equal(sanitizeWhatsAppDigits('+91 98765-43210'), '919876543210');
  assert.equal(sanitizeWhatsAppDigits('123'), '');
});

test('detectPackContentFocus distinguishes assignments vs notes/sample papers', () => {
  assert.equal(
    detectPackContentFocus('MHD 5 — Assigemnt', ['MHD-5 Solved Assignment.pdf']),
    'assignment'
  );
  assert.equal(
    detectPackContentFocus('MEG 4 — Notes', ['MEG 4 EM SP.pdf', 'MEG-4 Notes.pdf']),
    'notes'
  );
  assert.equal(
    detectPackContentFocus('MHD 5 Pack', ['MHD 5 Assignment.pdf', 'MHD 5 Notes.pdf']),
    'mixed'
  );
});

test('resolveSmartCrossSell adapts offer copy from Assignments to Sample Papers & Notes', () => {
  const config = sanitizeMarketingConfig({
    ...DEFAULT_MARKETING_CONFIG,
    supportWhatsAppNumber: '919811112222',
    crossSellAutoAdapt: true,
    crossSellEnabled: true,
  });

  const assignmentOffer = resolveSmartCrossSell(config, {
    packTitle: 'MHD 5 — Solved Assignments',
    fileNames: ['MHD 5 Solved Assignment.pdf'],
  });
  assert.ok(assignmentOffer);
  assert.match(assignmentOffer.headline, /Guess Papers|Sample Papers/i);
  assert.match(assignmentOffer.targetUrl, /^https:\/\/wa\.me\/919811112222\?text=/);

  const notesOffer = resolveSmartCrossSell(config, {
    packTitle: 'MEG 4 — Notes',
    fileNames: ['MEG 4 EM SP.pdf'],
  });
  assert.ok(notesOffer);
  assert.match(notesOffer.headline, /Solved Assignments|Project Report/i);
});

test('mergeMarketingConfigs respects latest updatedAt while keeping GNK EduSolution default', () => {
  const merged = mergeMarketingConfigs(
    DEFAULT_MARKETING_CONFIG,
    { brandName: 'GNK EduSolution', telegramUrl: 'https://t.me/old', updatedAt: 100 },
    { telegramUrl: 'https://t.me/gnkedusolution', updatedAt: 200 }
  );
  assert.equal(merged.brandName, 'GNK EduSolution');
  assert.equal(merged.telegramUrl, 'https://t.me/gnkedusolution');

  const waUrl = buildWhatsAppInquiryUrl('919811112222', 'Hello');
  assert.equal(waUrl, 'https://wa.me/919811112222?text=Hello');
});

test('sanitizeMarketingConfig clamps demoDefaultPages between 1 and 15 and keeps demo rule defaults', () => {
  const clampedLow = sanitizeMarketingConfig({ demoDefaultPages: 0 });
  assert.equal(clampedLow.demoDefaultPages, 1);

  const clampedHigh = sanitizeMarketingConfig({ demoDefaultPages: 99 });
  assert.equal(clampedHigh.demoDefaultPages, 15);

  const custom = sanitizeMarketingConfig({
    demoEnabled: true,
    demoDefaultPages: 3,
    demoAllowDownload: true,
    demoWatermarkText: 'DEMO · GNK EduSolution',
    demoBuyCtaText: 'Unlock Complete PDF',
  });
  assert.equal(custom.demoDefaultPages, 3);
  assert.equal(custom.demoAllowDownload, true);
  assert.equal(custom.demoWatermarkText, 'DEMO · GNK EduSolution');
  assert.equal(custom.demoBuyCtaText, 'Unlock Complete PDF');
});
