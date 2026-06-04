import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ObsidianService } from './dist/services/obsidian.service.js';

const vaultPath = mkdtempSync(join(tmpdir(), 'obsidian-mcp-test-'));
const service = new ObsidianService({
  vaultPath,
  vaultName: 'Test Vault',
  allowDelete: true
});

try {
  const writeResult = service.writeNote({
    notePath: 'Daily/Today',
    content: '---\ntags: [mcp, test]\n---\n# Today\n\nHello #mcp\n\n[[Other Note]]',
    createIfNotExists: true,
    overwrite: true
  });
  assert.equal(writeResult.success, true);
  assert.equal(writeResult.data?.path, 'Daily/Today.md');

  const readResult = service.readNote({
    notePath: 'Daily/Today',
    includeMetadata: true
  });
  assert.equal(readResult.success, true);
  assert.match(JSON.stringify(readResult.data), /Other Note/);

  const appendResult = service.appendNote({
    notePath: 'Daily/Today',
    content: 'Follow up line',
    heading: 'Later',
    createIfNotExists: true
  });
  assert.equal(appendResult.success, true);
  assert.match(readFileSync(join(vaultPath, 'Daily', 'Today.md'), 'utf8'), /## Later/);

  const searchResult = service.searchNotes({
    query: 'follow up',
    caseSensitive: false,
    limit: 10,
    contextLines: 1
  });
  assert.equal(searchResult.success, true);
  assert.equal(searchResult.data?.length, 1);

  const foldersResult = service.listFolders({
    recursive: true,
    limit: 20
  });
  assert.equal(foldersResult.success, true);
  assert.equal(foldersResult.data?.[0]?.path, 'Daily');

  const moveResult = service.moveNote({
    fromPath: 'Daily/Today',
    toPath: 'Archive/Today',
    overwrite: false
  });
  assert.equal(moveResult.success, true);
  assert.equal(existsSync(join(vaultPath, 'Archive', 'Today.md')), true);

  const openResult = service.openNote({
    notePath: 'Archive/Today',
    openInObsidian: false
  });
  assert.equal(openResult.success, true);
  assert.match(JSON.stringify(openResult.data), /^.*obsidian:\/\/open/);

  const deleteResult = service.deleteNote('Archive/Today');
  assert.equal(deleteResult.success, true);
  assert.equal(existsSync(join(vaultPath, 'Archive', 'Today.md')), false);

  console.log('Obsidian MCP Tool test passed');
} finally {
  rmSync(vaultPath, { recursive: true, force: true });
}
