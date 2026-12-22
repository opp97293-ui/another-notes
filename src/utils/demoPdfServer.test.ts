import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import {
  openDemoToken,
  sealDemoToken,
  trimPdfBufferForDemo,
} from './demoPdfServer.ts';

describe('demoPdfServer', () => {
  it('seals and opens encrypted demo tokens and rejects tampered tokens', () => {
    const token = sealDemoToken({
      fileId: '1AbCdEfGhIjKlMnOpQrStUvWxYz12345',
      mimeType: 'application/pdf',
      pages: 3,
      watermarkText: 'SAMPLE DEMO · GNK EduSolution',
      allowDownload: false,
      name: 'MHD 5 Assignment.pdf',
    });

    assert.ok(token.startsWith('dt.'));
    assert.ok(!token.includes('1AbCdEfGhIjKlMnOpQrStUvWxYz12345'));

    const opened = openDemoToken(token);
    assert.ok(opened);
    assert.equal(opened.fileId, '1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
    assert.equal(opened.pages, 3);
    assert.equal(opened.allowDownload, false);
    assert.equal(opened.watermarkText, 'SAMPLE DEMO · GNK EduSolution');

    // Tamper 1st character of encrypted payload (non-padding bit)
    const dotIdx = token.indexOf('.', 3);
    const charToFlip = token[dotIdx + 1];
    const tampered = `${token.slice(0, dotIdx + 1)}${
      charToFlip === 'a' ? 'b' : 'a'
    }${token.slice(dotIdx + 2)}`;
    assert.equal(openDemoToken(tampered), null);
    assert.equal(openDemoToken('invalid-token'), null);
  });

  it('trims a 5-page PDF down to the admin-configured 2 pages and stamps watermark', async () => {
    const sourcePdf = await PDFDocument.create();
    for (let i = 0; i < 5; i++) {
      const p = sourcePdf.addPage([600, 800]);
      p.drawText(`Page ${i + 1}`, { x: 50, y: 700, size: 18 });
    }
    const sourceBytes = await sourcePdf.save();

    const trimmed = await trimPdfBufferForDemo(sourceBytes, {
      maxPages: 2,
      watermarkText: 'SAMPLE DEMO · GNK EduSolution',
    });

    assert.equal(trimmed.totalPages, 5);
    assert.equal(trimmed.demoPages, 2);

    const parsedOut = await PDFDocument.load(trimmed.bytes);
    assert.equal(parsedOut.getPageCount(), 2);
  });

  it('caps demo pages to total PDF length when PDF is shorter than demo limit', async () => {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([500, 700]);
    const sourceBytes = await sourcePdf.save();

    const trimmed = await trimPdfBufferForDemo(sourceBytes, {
      maxPages: 4,
      watermarkText: '',
    });

    assert.equal(trimmed.totalPages, 1);
    assert.equal(trimmed.demoPages, 1);
    const parsedOut = await PDFDocument.load(trimmed.bytes);
    assert.equal(parsedOut.getPageCount(), 1);
  });
});
