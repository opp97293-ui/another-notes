import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSharePackUrl,
  decodeSharePack,
  encodeSharePack,
  readSharePackTokenFromSearch,
  shareEntryToIndexedFile,
  type SharePackPayload,
} from './sharePack';
import { classifyDriveFile } from './driveSearch';

test('encodeSharePack and decodeSharePack round-trip exact file bundles including unicode titles', async () => {
  const payload: SharePackPayload = {
    kind: 'files',
    title: 'IGNOU Notes — MHD5 & MEG04 (हिंदी)',
    rootFolderId: '1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH',
    createdAt: 1700000000000,
    files: [
      {
        id: '1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2',
        name: 'BANS-183 2026-27 EM.pdf',
        mimeType: 'application/pdf',
        folderPath: 'Assigemnt',
      },
      {
        id: '1LK5-DTRw8DiApFriiQkmg8D-23799eqf',
        name: 'MHD-5 HM SP.pdf',
        mimeType: 'application/pdf',
        folderPath: 'Notes',
      },
    ],
  };

  const token = await encodeSharePack(payload);
  assert.ok(token.startsWith('z.') || token.startsWith('u.'));

  const decoded = await decodeSharePack(token);
  assert.ok(decoded);
  assert.equal(decoded.kind, 'files');
  if (decoded.kind === 'files') {
    assert.equal(decoded.title, payload.title);
    assert.equal(decoded.files.length, 2);
    assert.equal(decoded.files[0].id, '1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2');
    assert.equal(decoded.files[0].mimeType, 'application/pdf');
    assert.equal(decoded.files[1].folderPath, 'Notes');
  }
});

test('encodeSharePack and decodeSharePack round-trip code-query packs compactly', async () => {
  const payload: SharePackPayload = {
    kind: 'query',
    title: 'Batch Codes — MHD5 MEG4',
    rootFolderId: '1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH',
    selectedFolderId: '1bJj9zMTgTEgkc7FXrVQMtd_Hfv6d1_yl',
    query: 'mhd5 meg4 bans183',
    mode: 'multi',
    splitBySpaces: false,
    createdAt: 1700000000000,
  };

  const token = await encodeSharePack(payload);
  assert.ok(token.length < 250);

  const url = buildSharePackUrl('https://notes-search-theta.vercel.app', '/', token);
  const parsedToken = readSharePackTokenFromSearch(new URL(url).search);
  assert.equal(parsedToken, token);

  const decoded = await decodeSharePack(parsedToken!);
  assert.ok(decoded);
  assert.equal(decoded.kind, 'query');
  if (decoded.kind === 'query') {
    assert.equal(decoded.query, 'mhd5 meg4 bans183');
    assert.equal(decoded.mode, 'multi');
    assert.equal(decoded.selectedFolderId, '1bJj9zMTgTEgkc7FXrVQMtd_Hfv6d1_yl');
  }
});

test('decodeSharePack rejects malformed tokens safely and converts entries to IndexedDriveFile', async () => {
  assert.equal(await decodeSharePack(''), null);
  assert.equal(await decodeSharePack('invalid_token'), null);
  assert.equal(await decodeSharePack('z.notvalidbase64!!!'), null);

  const indexed = shareEntryToIndexedFile(
    {
      id: '1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2',
      name: 'MHD-5 HM SP.pdf',
      mimeType: 'application/pdf',
      folderPath: 'Notes',
    },
    classifyDriveFile
  );
  assert.equal(indexed.category, 'pdf');
  assert.equal(indexed.extensionLabel, 'PDF');
});

test('demo mode SharePack strips raw Drive webViewLink and roundtrips demoToken and demoPages', async () => {
  const demoPayload: SharePackPayload = {
    kind: 'files',
    title: 'MHD 5 Free Demo',
    rootFolderId: '',
    createdAt: 0,
    packMode: 'demo',
    demoPages: 3,
    files: [
      {
        id: 'demo_0',
        name: 'MHD-5 Assignment.pdf',
        mimeType: 'application/pdf',
        folderPath: 'Assigemnt',
        demoToken: 'dt.iv.cipher.tag',
        demoAllowDownload: false,
      },
    ],
  };

  const token = await encodeSharePack(demoPayload);
  const decoded = await decodeSharePack(token);
  assert.ok(decoded && decoded.kind === 'files');
  assert.equal(decoded.packMode, 'demo');
  assert.equal(decoded.demoPages, 3);
  assert.equal(decoded.files[0].id, 'demo_0');
  assert.equal(decoded.files[0].webViewLink, undefined);
  assert.equal(decoded.files[0].demoToken, 'dt.iv.cipher.tag');
  assert.equal(decoded.files[0].demoAllowDownload, false);
});
