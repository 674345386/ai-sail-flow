import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const temporary = await mkdtemp(path.join(os.tmpdir(), 'sop-media-templates-'));
process.env.SOP_DATA_DIR = temporary;
try {
  const { withWorkspaceAccount, workspaceUploadPath, workspacePath } = await import('../server/workspace-storage');
  const { collectUploadedAsset, libraryPage, librarySelection, removeLibraryMedia } = await import('../server/media-library');
  const templates = (cursor?: string) => libraryPage({ kind: 'template', limit: 1, cursor }, () => undefined, false);
  await withWorkspaceAccount(randomUUID(), async () => {
    const upload = async (name: string, template: boolean, createdAt: string) => {
      const filename = randomUUID().replaceAll('-', '');
      await writeFile(workspaceUploadPath(filename), name);
      const video = name.endsWith('.mov');
      return collectUploadedAsset({ id: randomUUID(), filename, name, url: '/media/' + filename,
        kind: video ? 'video' : 'product', mime: video ? 'video/quicktime' : 'image/png', size: name.length },
      { reuseCanonical: true, template, createdAt });
    };
    const original = await upload('sky.png', false, '2026-01-01');
    assert.equal(templates().matchingTotal, 0);
    const video = await upload('sea.mov', true, '2026-01-02');
    const image = await upload('sky.png', true, '2026-01-03');
    await upload('sky.png', false, '2026-01-04');
    await upload('other.png', false, '2026-01-05');
    assert.equal(image.filename, original.filename);
    assert.equal(image.createdAt, original.createdAt);
    const page = templates();
    assert.deepEqual(page.counts, { all: 3, image: 2, video: 1, template: 2 });
    assert.equal(page.items[0].id, original.id);
    assert.ok(page.nextCursor);
    assert.equal(templates(page.nextCursor).items[0].id, video.id);
    assert.equal(librarySelection({ kind: 'template' }).total, 2);
    assert.deepEqual(librarySelection({ kind: 'template', query: 'sky' }).items, [{ id: image.id, name: image.name }]);
    const persisted = JSON.parse(await readFile(workspacePath('media-library.json'), 'utf8'));
    assert.equal(persisted.filter((item: { templateAt?: string }) => item.templateAt).length, 2);
    withWorkspaceAccount(randomUUID(), () => assert.equal(templates().matchingTotal, 0));
    removeLibraryMedia([video.id]);
    assert.equal(templates().matchingTotal, 1);
    await upload('sea.mov', false, '2026-01-06');
    assert.equal(templates().matchingTotal, 1);
  });
  console.log('Template collection, deduplication, filtering, paging, persistence, account isolation and deletion passed.');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
