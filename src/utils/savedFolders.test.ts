import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSavedDriveLink,
  getDefaultSavedLink,
  loadCachedDriveIndex,
  loadSavedDriveLinks,
  persistSavedDriveLinks,
  removeSavedDriveLink,
  saveCachedDriveIndex,
  updateSavedDriveLinkMeta,
  normalizeStudentBaseUrl,
} from './savedFolders';
import { DEFAULT_DRIVE_FOLDER_ID } from './driveSearch';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

test('addSavedDriveLink validates URL, adds new folder link, and prevents duplicates', () => {
  const initial = [getDefaultSavedLink()];

  const bad = addSavedDriveLink(initial, 'https://example.com/nope');
  assert.ok(bad.error);
  assert.equal(bad.links.length, 1);

  const added = addSavedDriveLink(
    initial,
    'https://drive.google.com/drive/folders/1bJj9zMTgTEgkc7FXrVQMtd_Hfv6d1_yl?usp=drive_link',
    'IGNOU Notes'
  );
  assert.equal(added.error, null);
  assert.equal(added.alreadyExists, false);
  assert.equal(added.links.length, 2);
  assert.equal(added.targetLink?.label, 'IGNOU Notes');

  // Re-adding same folder updates label instead of duplicating
  const duplicate = addSavedDriveLink(
    added.links,
    '1bJj9zMTgTEgkc7FXrVQMtd_Hfv6d1_yl',
    'Updated Notes'
  );
  assert.equal(duplicate.alreadyExists, true);
  assert.equal(duplicate.links.length, 2);
  assert.equal(duplicate.targetLink?.label, 'Updated Notes');
});

test('persistSavedDriveLinks and removeSavedDriveLink preserve at least default link', () => {
  const storage = createMemoryStorage();
  const initial = loadSavedDriveLinks(storage);
  assert.equal(initial[0].folderId, DEFAULT_DRIVE_FOLDER_ID);

  const updated = updateSavedDriveLinkMeta(initial, DEFAULT_DRIVE_FOLDER_ID, {
    fileCount: 42,
    lastSyncedAt: 123456,
  });
  persistSavedDriveLinks(updated, storage);
  assert.equal(loadSavedDriveLinks(storage)[0].fileCount, 42);

  // Removing the last remaining link restores default fallback
  const afterRemove = removeSavedDriveLink(updated, DEFAULT_DRIVE_FOLDER_ID);
  assert.equal(afterRemove[0].folderId, DEFAULT_DRIVE_FOLDER_ID);
});

test('saveCachedDriveIndex and loadCachedDriveIndex restore tree, files, and folderMap', () => {
  const storage = createMemoryStorage();
  saveCachedDriveIndex(
    'root-1',
    {
      rootFolderId: 'root-1',
      rootFolderName: 'My Folder',
      indexedAt: 1000,
      tree: {
        id: 'root-1',
        name: 'My Folder',
        parentId: null,
        path: 'My Folder',
        depth: 0,
        directFileCount: 0,
        totalFileCount: 1,
        children: [
          {
            id: 'sub-1',
            name: 'Notes',
            parentId: 'root-1',
            path: 'Notes',
            depth: 1,
            directFileCount: 1,
            totalFileCount: 1,
            children: [],
          },
        ],
      },
      files: [
        {
          id: 'f-1',
          name: 'CS101.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
          modifiedTime: '2026-01-01T00:00:00Z',
          parentId: 'sub-1',
          folderPath: 'Notes',
          isGoogleWorkspaceDoc: false,
          extensionLabel: 'PDF',
          category: 'pdf',
        },
      ],
    },
    storage
  );

  const restored = loadCachedDriveIndex('root-1', storage);
  assert.ok(restored);
  assert.equal(restored.files.length, 1);
  assert.equal(restored.folderMap.get('sub-1')?.name, 'Notes');
});

test('normalizeStudentBaseUrl normalizes valid domains and rejects unsafe schemes', () => {
  assert.equal(normalizeStudentBaseUrl('student.vercel.app/'), 'https://student.vercel.app');
  assert.equal(
    normalizeStudentBaseUrl('https://ig-files.vercel.app///'),
    'https://ig-files.vercel.app'
  );
  assert.equal(normalizeStudentBaseUrl('javascript:alert(1)'), '');
});
