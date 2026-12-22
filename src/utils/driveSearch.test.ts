import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  DRIVE_FOLDER_MIME,
  buildDriveIndex,
  buildHighlightParts,
  extractDriveFolderId,
  filterAndRankDriveItems,
  formatBytes,
  getDownloadConfig,
  getPreviewCapability,
  getSubtreeFolderIds,
  parseSearchQueries,
  type DriveRawItem,
} from './driveSearch';

test('extractDriveFolderId parses standard Drive folder URLs and raw IDs', () => {
  assert.equal(extractDriveFolderId(DEFAULT_DRIVE_FOLDER_URL), DEFAULT_DRIVE_FOLDER_ID);
  assert.equal(
    extractDriveFolderId('https://drive.google.com/drive/u/2/folders/1AbCdefGhIjKlMnOpQrStUvWxYz'),
    '1AbCdefGhIjKlMnOpQrStUvWxYz'
  );
  assert.equal(
    extractDriveFolderId('https://drive.google.com/open?id=1AbCdefGhIjKlMnOpQrStUvWxYz'),
    '1AbCdefGhIjKlMnOpQrStUvWxYz'
  );
  assert.equal(
    extractDriveFolderId('1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH'),
    '1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH'
  );
  assert.equal(extractDriveFolderId('https://example.com/not-a-drive-link'), null);
  assert.equal(extractDriveFolderId('   '), null);
});

const sampleFolders: DriveRawItem[] = [
  { id: 'folder-notes', name: 'Notes', mimeType: DRIVE_FOLDER_MIME, parents: ['root-1'] },
  { id: 'folder-assign', name: 'Assignment', mimeType: DRIVE_FOLDER_MIME, parents: ['root-1'] },
  { id: 'folder-notes-cs', name: 'CS101', mimeType: DRIVE_FOLDER_MIME, parents: ['folder-notes'] },
  { id: 'folder-outside', name: 'OutsideFolder', mimeType: DRIVE_FOLDER_MIME, parents: ['other-root'] },
];

const sampleFiles: DriveRawItem[] = [
  {
    id: 'file-1',
    name: 'CS101_Unit1_Notes.pdf',
    mimeType: 'application/pdf',
    size: '2048000',
    modifiedTime: '2026-10-01T10:00:00Z',
    parents: ['folder-notes-cs'],
  },
  {
    id: 'file-2',
    name: 'CS102_Algorithms.pdf',
    mimeType: 'application/pdf',
    size: '1024000',
    modifiedTime: '2026-10-05T10:00:00Z',
    parents: ['folder-notes'],
  },
  {
    id: 'file-3',
    name: 'CS101_Assignment_1.pdf',
    mimeType: 'application/pdf',
    size: '512000',
    modifiedTime: '2026-10-08T10:00:00Z',
    parents: ['folder-assign'],
  },
  {
    id: 'file-4',
    name: 'DBMS_Lab_Manual',
    mimeType: 'application/vnd.google-apps.document',
    modifiedTime: '2026-10-09T10:00:00Z',
    parents: ['folder-assign'],
  },
  {
    id: 'file-outside',
    name: 'CS101_Secret_Outside.pdf',
    mimeType: 'application/pdf',
    size: '999999',
    parents: ['folder-outside'],
  },
];

test('buildDriveIndex builds subtree scoped strictly to rootFolderId', () => {
  const { tree, files } = buildDriveIndex('root-1', 'Course Drive', sampleFolders, sampleFiles);

  assert.equal(tree.totalFileCount, 4);
  assert.equal(files.length, 4);
  assert.equal(files.some((f) => f.id === 'file-outside'), false);

  const notesFolder = tree.children.find((c) => c.name === 'Notes');
  assert.ok(notesFolder);
  assert.equal(notesFolder.directFileCount, 1);
  assert.equal(notesFolder.totalFileCount, 2);
  assert.equal(notesFolder.children[0].path, 'Notes / CS101');
});

test('getSubtreeFolderIds returns target folder and descendants only', () => {
  const { tree } = buildDriveIndex('root-1', 'Course Drive', sampleFolders, sampleFiles);
  const notesSubtree = getSubtreeFolderIds(tree, 'folder-notes');
  assert.deepEqual([...notesSubtree].sort(), ['folder-notes', 'folder-notes-cs']);
});

test('parseSearchQueries handles single and multi-code queries cleanly', () => {
  assert.deepEqual(parseSearchQueries('CS101 unit 1', 'single'), ['CS101 unit 1']);
  assert.deepEqual(parseSearchQueries('CS101, CS102, CS101', 'single'), ['CS101', 'CS102']);
  assert.deepEqual(
    parseSearchQueries('CS101\nCS102; DBMS_Lab', 'multi', false),
    ['CS101', 'CS102', 'DBMS_Lab']
  );
  assert.deepEqual(
    parseSearchQueries('CS101 CS102 DBMS', 'multi', true),
    ['CS101', 'CS102', 'DBMS']
  );
});

test('filterAndRankDriveItems scopes search by selected folder and matches multiple codes', () => {
  const { tree, files } = buildDriveIndex('root-1', 'Course Drive', sampleFolders, sampleFiles);

  // Search "CS101" across entire linked root folder -> matches Notes/CS101 and Assignment
  const allScope = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-1',
    query: 'CS101',
    mode: 'single',
  });
  assert.equal(allScope.matchedFiles.length, 2);
  assert.equal(allScope.matchedFolders.length, 1);
  assert.equal(allScope.matchedFolders[0].name, 'CS101');

  // Search "CS101" strictly inside "Assignment" folder -> matches only Assignment file
  const assignScope = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'folder-assign',
    query: 'CS101',
    mode: 'single',
  });
  assert.equal(assignScope.matchedFiles.length, 1);
  assert.equal(assignScope.matchedFiles[0].file.id, 'file-3');

  // Multi-code batch search inside entire linked folder: CS102 + DBMS + MISSING99
  const multiResult = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-1',
    query: 'CS102\nDBMS\nMISSING99',
    mode: 'multi',
  });
  assert.equal(multiResult.matchedFiles.length, 2);
  assert.deepEqual(multiResult.termStats, [
    { term: 'CS102', matchCount: 1 },
    { term: 'DBMS', matchCount: 1 },
    { term: 'MISSING99', matchCount: 0 },
  ]);
});

test('getDownloadConfig builds media URL for PDFs and PDF export URL for Google Docs', () => {
  const { files } = buildDriveIndex('root-1', 'Course Drive', sampleFolders, sampleFiles);
  const pdf = files.find((f) => f.id === 'file-1')!;
  const gdoc = files.find((f) => f.id === 'file-4')!;

  const pdfCfg = getDownloadConfig(pdf);
  assert.equal(pdfCfg.isExport, false);
  assert.equal(pdfCfg.filename, 'CS101_Unit1_Notes.pdf');
  assert.ok(pdfCfg.url.includes('alt=media'));

  const gdocCfg = getDownloadConfig(gdoc);
  assert.equal(gdocCfg.isExport, true);
  assert.equal(gdocCfg.filename, 'DBMS_Lab_Manual.pdf');
  assert.ok(gdocCfg.url.includes('/export?mimeType=application/pdf'));
});

test('formatBytes formats sizes predictably', () => {
  assert.equal(formatBytes(0), '—');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1048576), '1.0 MB');
});

test('getPreviewCapability classifies PDF, Google Docs, images, and other files', () => {
  const { files } = buildDriveIndex('root-1', 'Course Drive', sampleFolders, [
    ...sampleFiles,
    {
      id: 'img-1',
      name: 'diagram.png',
      mimeType: 'image/png',
      parents: ['folder-notes'],
    },
    {
      id: 'zip-1',
      name: 'bundle.zip',
      mimeType: 'application/zip',
      parents: ['folder-notes'],
    },
  ]);

  assert.equal(getPreviewCapability(files.find((f) => f.id === 'file-1')!), 'pdf');
  assert.equal(getPreviewCapability(files.find((f) => f.id === 'file-4')!), 'pdf');
  assert.equal(getPreviewCapability(files.find((f) => f.id === 'img-1')!), 'image');
  assert.equal(getPreviewCapability(files.find((f) => f.id === 'zip-1')!), 'other');
});

test('smart course code matching matches mhd5/mhd 5/MHD-05 cleanly without false positives like MHD 15', () => {
  const ignouFolders: DriveRawItem[] = [
    { id: 'f-notes', name: 'Notes', mimeType: DRIVE_FOLDER_MIME, parents: ['root-ignou'] },
  ];
  const ignouFiles: DriveRawItem[] = [
    { id: 'mhd-5-space', name: 'MHD 5 HM SP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'mhd-5-dash', name: 'MHD-5 HM SP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'mhd-5-gp', name: 'MHD 5 GP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'mhd-15', name: 'MHD 15 HM SP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'mhd-50', name: 'MHD 50 HM SP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'meg-4', name: 'MEG 4 EM SP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'meg-04', name: 'MEG-04 2026-27 EM.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'meg-14', name: 'MEG 14 EM SP.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
    { id: 'bans-183', name: 'BANS-183 2026-27 EM.pdf', mimeType: 'application/pdf', parents: ['f-notes'] },
  ];

  const { tree, files } = buildDriveIndex('root-ignou', 'Assignment July 2026', ignouFolders, ignouFiles);

  // "mhd5" matches MHD 5 variants ONLY, never MHD 15 or MHD 50
  const mhd5 = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-ignou',
    query: 'mhd5',
    mode: 'single',
  });
  assert.deepEqual(
    mhd5.matchedFiles.map((m) => m.file.id).sort(),
    ['mhd-5-dash', 'mhd-5-gp', 'mhd-5-space']
  );

  // "mhd 5" matches MHD-5 as well as MHD 5
  const mhdSpace5 = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-ignou',
    query: 'mhd 5',
    mode: 'single',
  });
  assert.deepEqual(
    mhdSpace5.matchedFiles.map((m) => m.file.id).sort(),
    ['mhd-5-dash', 'mhd-5-gp', 'mhd-5-space']
  );

  // "mhd5 hm" filters out "MHD 5 GP.pdf"
  const mhd5Hm = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-ignou',
    query: 'mhd5 hm',
    mode: 'single',
  });
  assert.deepEqual(
    mhd5Hm.matchedFiles.map((m) => m.file.id).sort(),
    ['mhd-5-dash', 'mhd-5-space']
  );

  // "meg4" and "meg04" both match MEG 4 and MEG-04, never MEG 14
  const meg4 = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-ignou',
    query: 'meg4',
    mode: 'single',
  });
  assert.deepEqual(
    meg4.matchedFiles.map((m) => m.file.id).sort(),
    ['meg-04', 'meg-4']
  );

  // Bulk search with mixed formats on one line (space-separated codes + qualifier phrases)
  assert.deepEqual(parseSearchQueries('mhd5 mhd 15 bans183', 'multi', false), [
    'mhd5',
    'mhd 15',
    'bans183',
  ]);
  assert.deepEqual(parseSearchQueries('mhd 5 hm, meg04', 'multi', false), [
    'mhd 5 hm',
    'meg04',
  ]);

  const bulkMixed = filterAndRankDriveItems(files, tree, {
    selectedFolderId: 'root-ignou',
    query: 'mhd5 meg04 bans183',
    mode: 'multi',
  });
  assert.equal(bulkMixed.termStats.length, 3);
  assert.equal(bulkMixed.matchedFiles.length, 6);
});

test('buildHighlightParts highlights MHD-5 when searching mhd5', () => {
  const parts = buildHighlightParts('MHD-5 HM SP.pdf', ['mhd5']);
  assert.deepEqual(parts, [
    { text: 'MHD-5', matched: true },
    { text: ' HM SP.pdf', matched: false },
  ]);
});
