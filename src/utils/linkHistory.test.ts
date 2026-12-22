import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPackKeys,
  filterHistoryLinks,
  findExistingHistoryLink,
  getTopSubjectLinks,
  mergeLinkHistories,
  recordLinkCopy,
  togglePinHistoryLink,
  upsertHistoryLink,
} from './linkHistory';

test('buildPackKeys produces order-independent deterministic keys for deduplication', () => {
  const k1 = buildPackKeys({
    fileIds: ['id-b', 'id-a', 'id-b'],
    targetBaseUrl: 'https://student.example.com/',
    title: 'MHD 5  Notes',
  });
  const k2 = buildPackKeys({
    fileIds: ['id-a', 'id-b'],
    targetBaseUrl: 'https://student.example.com',
    title: 'mhd 5 notes',
  });
  const k3 = buildPackKeys({
    fileIds: ['id-a', 'id-b'],
    targetBaseUrl: 'https://student.example.com',
    title: 'Different Custom Title',
  });

  assert.equal(k1.packKey, k2.packKey);
  assert.equal(k1.contentKey, k2.contentKey);
  assert.equal(k1.contentKey, k3.contentKey);
  assert.notEqual(k1.packKey, k3.packKey);
});

test('findExistingHistoryLink reuses exact and same-file short links instead of regenerating', () => {
  const keys = buildPackKeys({
    fileIds: ['f1', 'f2'],
    targetBaseUrl: 'https://student.example.com',
    title: 'MHD 5',
  });

  const { items } = upsertHistoryLink([], {
    ...keys,
    title: 'MHD 5',
    codes: ['mhd5'],
    fileIds: ['f1', 'f2'],
    fileNames: ['MHD 5 HM.pdf', 'MHD-5 SP.pdf'],
    fileCount: 2,
    longUrl: 'https://student.example.com/?pack=z.123',
    shortUrl: 'https://gnkedu.online/mhd5ab',
  });

  const exact = findExistingHistoryLink(items, {
    ...keys,
    longUrl: 'https://student.example.com/?pack=z.123',
  });
  assert.ok(exact);
  assert.equal(exact.matchType, 'exact');
  assert.equal(exact.item.shortUrl, 'https://gnkedu.online/mhd5ab');

  // Same files with altered title still detects same-files match
  const diffTitleKeys = buildPackKeys({
    fileIds: ['f2', 'f1'],
    targetBaseUrl: 'https://student.example.com',
    title: 'MHD-05 Batch 2',
  });
  const sameFiles = findExistingHistoryLink(items, diffTitleKeys);
  assert.ok(sameFiles);
  assert.equal(sameFiles.matchType, 'same-files');
  assert.equal(sameFiles.item.shortUrl, 'https://gnkedu.online/mhd5ab');
});

test('top subject links rank pinned first, then copyCount, and merge preserves highest counts', () => {
  const kA = buildPackKeys({ fileIds: ['a'], targetBaseUrl: 'https://s.app', title: 'BANS 183' });
  const kB = buildPackKeys({ fileIds: ['b'], targetBaseUrl: 'https://s.app', title: 'MHD 5' });
  const kC = buildPackKeys({ fileIds: ['c'], targetBaseUrl: 'https://s.app', title: 'MEG 4' });

  let list = upsertHistoryLink([], {
    ...kA,
    title: 'BANS 183',
    codes: ['bans183'],
    fileIds: ['a'],
    fileNames: ['BANS-183.pdf'],
    fileCount: 1,
    longUrl: 'https://s.app/?pack=z.a',
    shortUrl: 'https://gnkedu.online/a',
    copyCount: 2,
  }).items;

  list = upsertHistoryLink(list, {
    ...kB,
    title: 'MHD 5',
    codes: ['mhd5'],
    fileIds: ['b'],
    fileNames: ['MHD-5.pdf'],
    fileCount: 1,
    longUrl: 'https://s.app/?pack=z.b',
    shortUrl: 'https://gnkedu.online/b',
    copyCount: 7,
  }).items;

  const third = upsertHistoryLink(list, {
    ...kC,
    title: 'MEG 4',
    codes: ['meg4'],
    fileIds: ['c'],
    fileNames: ['MEG-4.pdf'],
    fileCount: 1,
    longUrl: 'https://s.app/?pack=z.c',
    shortUrl: 'https://gnkedu.online/c',
    copyCount: 1,
  });
  list = togglePinHistoryLink(third.items, third.activeItem.id);
  list = recordLinkCopy(list, third.activeItem.id);

  const top = getTopSubjectLinks(list, 3);
  assert.equal(top[0].title, 'MEG 4'); // pinned
  assert.equal(top[1].title, 'MHD 5'); // copyCount 7
  assert.equal(top[2].title, 'BANS 183'); // copyCount 2

  const filtered = filterHistoryLinks(list, 'mhd', 'top');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].title, 'MHD 5');

  const merged = mergeLinkHistories(list, [
    { ...top[1], copyCount: 12, pinned: true },
  ]);
  const mergedMhd = merged.find((i) => i.title === 'MHD 5');
  assert.equal(mergedMhd?.copyCount, 12);
  assert.equal(mergedMhd?.pinned, true);
});
