import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeHtmlEntities,
  getPublicUpstreamDownloadUrl,
  isValidDriveId,
  parseEmbeddedFolderHtml,
} from './publicDriveParser';

test('isValidDriveId accepts valid Drive IDs and rejects invalid/SSRF paths', () => {
  assert.equal(isValidDriveId('1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH'), true);
  assert.equal(isValidDriveId('15hZxa4Jn7ycm8wTO9Qh97WpxdxKwYU4b'), true);
  assert.equal(isValidDriveId('../etc/passwd'), false);
  assert.equal(isValidDriveId('https://evil.com/foo'), false);
  assert.equal(isValidDriveId('short'), false);
});

test('decodeHtmlEntities decodes standard and numeric HTML entities', () => {
  assert.equal(
    decodeHtmlEntities('Notes &amp; Assignments &#39;2026&#39; &quot;CS&quot;'),
    'Notes & Assignments \'2026\' "CS"'
  );
});

test('parseEmbeddedFolderHtml extracts folder title, subfolders, PDFs, and Google Docs', () => {
  const sampleHtml = `<!DOCTYPE html><html><head><title>Assignment July 2026</title></head><body>
    <div class="flip-entries">
      <div class="flip-entry" id="entry-15hZxa4Jn7ycm8wTO9Qh97WpxdxKwYU4b" tabindex="0" role="link">
        <div class="flip-entry-info">
          <a href="https://drive.google.com/drive/folders/15hZxa4Jn7ycm8wTO9Qh97WpxdxKwYU4b" target="_blank">
            <div class="flip-entry-icon"><div aria-label="Folder" class="drive-sprite-folder-grid-shared-icon"></div></div>
            <div class="flip-entry-title">Assigemnt</div>
          </a>
        </div>
        <div class="flip-entry-last-modified"><div>Dec 16</div></div>
      </div>
      <div class="flip-entry" id="entry-1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2" tabindex="0" role="link">
        <div class="flip-entry-info">
          <a href="https://drive.google.com/file/d/1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2/view?usp=drive_web" target="_blank">
            <div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf" alt=""/></div>
            <div class="flip-entry-title">BANS-183 &amp; Notes 2026-27.pdf</div>
          </a>
        </div>
        <div class="flip-entry-last-modified"><div>Dec 17</div></div>
      </div>
      <div class="flip-entry" id="entry-1DocExampleId1234567890" tabindex="0" role="link">
        <div class="flip-entry-info">
          <a href="https://docs.google.com/document/d/1DocExampleId1234567890/edit" target="_blank">
            <div class="flip-entry-title">Syllabus Guide</div>
          </a>
        </div>
        <div class="flip-entry-last-modified"><div>Dec 18</div></div>
      </div>
    </div>
  </body></html>`;

  const result = parseEmbeddedFolderHtml(sampleHtml, '1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH');
  assert.equal(result.folderName, 'Assignment July 2026');
  assert.equal(result.items.length, 3);

  assert.equal(result.items[0].name, 'Assigemnt');
  assert.equal(result.items[0].mimeType, 'application/vnd.google-apps.folder');
  assert.equal(result.items[0].modifiedTime, 'Dec 16');

  assert.equal(result.items[1].name, 'BANS-183 & Notes 2026-27.pdf');
  assert.equal(result.items[1].mimeType, 'application/pdf');

  assert.equal(result.items[2].name, 'Syllabus Guide');
  assert.equal(result.items[2].mimeType, 'application/vnd.google-apps.document');
});

test('getPublicUpstreamDownloadUrl returns usercontent download for binaries and export URLs for Google Workspace files', () => {
  const pdf = getPublicUpstreamDownloadUrl('1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2', 'application/pdf');
  assert.match(pdf.url, /drive\.usercontent\.google\.com\/download\?id=1uCnIcLhtHNlN-RqzinVrbbq4-YY3yMx2/);

  const doc = getPublicUpstreamDownloadUrl('1DocExampleId1234567890', 'application/vnd.google-apps.document');
  assert.equal(
    doc.url,
    'https://docs.google.com/document/d/1DocExampleId1234567890/export?format=pdf'
  );
  assert.equal(doc.defaultContentType, 'application/pdf');
});
