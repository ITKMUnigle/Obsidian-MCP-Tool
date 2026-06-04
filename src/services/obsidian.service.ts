import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';

import type {
  AppendNoteParams,
  CreateFolderParams,
  FolderInfo,
  ListFoldersParams,
  ListNotesParams,
  MoveNoteParams,
  NoteInfo,
  ObsidianResult,
  OpenNoteParams,
  ReadNoteParams,
  SearchMatch,
  SearchNotesParams,
  WriteNoteParams
} from '../types/index.js';
import type { ObsidianConfig } from '../utils/config.js';

interface VaultPath {
  absolutePath: string;
  relativePath: string;
}

type FrontmatterValue = string | boolean | number | string[];

export class ObsidianService {
  constructor(private readonly config: ObsidianConfig) {}

  getVaultInfo(): ObsidianResult {
    const notes = this.collectNotes(this.config.vaultPath, true, Number.MAX_SAFE_INTEGER);
    const folders = this.collectFolders(this.config.vaultPath, true, Number.MAX_SAFE_INTEGER);

    return {
      success: true,
      data: {
        vaultPath: this.config.vaultPath,
        vaultName: this.getVaultName(),
        allowDelete: this.config.allowDelete,
        noteCount: notes.length,
        folderCount: folders.length
      }
    };
  }

  listNotes(params: ListNotesParams): ObsidianResult<NoteInfo[]> {
    const folder = params.folder
      ? this.resolveFolderPath(params.folder).absolutePath
      : this.config.vaultPath;
    const notes = this.collectNotes(folder, params.recursive, params.limit).map((notePath) =>
      this.getNoteInfo(notePath, params.includeFrontmatter)
    );

    return {
      success: true,
      data: notes
    };
  }

  listFolders(params: ListFoldersParams): ObsidianResult<FolderInfo[]> {
    const folder = params.folder
      ? this.resolveFolderPath(params.folder).absolutePath
      : this.config.vaultPath;
    const folders = this.collectFolders(folder, params.recursive, params.limit).map((folderPath) =>
      this.getFolderInfo(folderPath)
    );

    return {
      success: true,
      data: folders
    };
  }

  createFolder(params: CreateFolderParams): ObsidianResult<FolderInfo> {
    const folder = this.resolveFolderPath(params.folderPath);
    mkdirSync(folder.absolutePath, { recursive: true });

    return {
      success: true,
      data: this.getFolderInfo(folder.absolutePath),
      message: `Folder created: ${folder.relativePath}`
    };
  }

  readNote(params: ReadNoteParams): ObsidianResult {
    const note = this.resolveNotePath(params.notePath);
    this.assertFileExists(note.absolutePath);

    const content = readFileSync(note.absolutePath, 'utf8');

    return {
      success: true,
      data: params.includeMetadata
        ? {
            note: this.getNoteInfo(note.absolutePath, true),
            content,
            links: this.extractLinks(content),
            tags: this.extractTags(content)
          }
        : {
            path: note.relativePath,
            content
          }
    };
  }

  writeNote(params: WriteNoteParams): ObsidianResult<NoteInfo> {
    const note = this.resolveNotePath(params.notePath);
    const exists = existsSync(note.absolutePath);

    if (exists && !params.overwrite) {
      throw new Error(`Note already exists and overwrite is false: ${note.relativePath}`);
    }

    if (!exists && !params.createIfNotExists) {
      throw new Error(`Note does not exist and createIfNotExists is false: ${note.relativePath}`);
    }

    mkdirSync(dirname(note.absolutePath), { recursive: true });
    writeFileSync(note.absolutePath, params.content, 'utf8');

    return {
      success: true,
      data: this.getNoteInfo(note.absolutePath, true),
      message: exists ? `Note updated: ${note.relativePath}` : `Note created: ${note.relativePath}`
    };
  }

  appendNote(params: AppendNoteParams): ObsidianResult<NoteInfo> {
    const note = this.resolveNotePath(params.notePath);
    const exists = existsSync(note.absolutePath);

    if (!exists && !params.createIfNotExists) {
      throw new Error(`Note does not exist and createIfNotExists is false: ${note.relativePath}`);
    }

    mkdirSync(dirname(note.absolutePath), { recursive: true });

    const existingContent = exists ? readFileSync(note.absolutePath, 'utf8') : '';
    const section = this.buildAppendSection(params.content, params.heading, existingContent.length === 0);
    writeFileSync(note.absolutePath, `${existingContent}${section}`, 'utf8');

    return {
      success: true,
      data: this.getNoteInfo(note.absolutePath, true),
      message: `Content appended to: ${note.relativePath}`
    };
  }

  deleteNote(notePath: string): ObsidianResult {
    const note = this.resolveNotePath(notePath);
    this.assertFileExists(note.absolutePath);

    if (!this.config.allowDelete) {
      throw new Error('Delete is disabled. Set OBSIDIAN_ALLOW_DELETE=true to enable obsidian_delete_note.');
    }

    unlinkSync(note.absolutePath);

    return {
      success: true,
      message: `Note deleted: ${note.relativePath}`
    };
  }

  searchNotes(params: SearchNotesParams): ObsidianResult<SearchMatch[]> {
    const folder = params.folder
      ? this.resolveFolderPath(params.folder).absolutePath
      : this.config.vaultPath;
    const notes = this.collectNotes(folder, true, Number.MAX_SAFE_INTEGER);
    const query = params.caseSensitive ? params.query : params.query.toLowerCase();
    const matches: SearchMatch[] = [];

    for (const notePath of notes) {
      const content = readFileSync(notePath, 'utf8');
      const lines = content.split(/\r?\n/);

      for (let index = 0; index < lines.length; index += 1) {
        const source = params.caseSensitive ? lines[index] : lines[index].toLowerCase();

        if (!source.includes(query)) {
          continue;
        }

        matches.push({
          path: this.toVaultRelativePath(notePath),
          line: index + 1,
          text: lines[index],
          context: this.getContextLines(lines, index, params.contextLines)
        });

        if (matches.length >= params.limit) {
          return {
            success: true,
            data: matches
          };
        }
      }
    }

    return {
      success: true,
      data: matches
    };
  }

  moveNote(params: MoveNoteParams): ObsidianResult<NoteInfo> {
    const from = this.resolveNotePath(params.fromPath);
    const to = this.resolveNotePath(params.toPath);
    this.assertFileExists(from.absolutePath);

    if (existsSync(to.absolutePath) && !params.overwrite) {
      throw new Error(`Target note exists and overwrite is false: ${to.relativePath}`);
    }

    mkdirSync(dirname(to.absolutePath), { recursive: true });
    renameSync(from.absolutePath, to.absolutePath);

    return {
      success: true,
      data: this.getNoteInfo(to.absolutePath, true),
      message: `Note moved: ${from.relativePath} -> ${to.relativePath}`
    };
  }

  openNote(params: OpenNoteParams): ObsidianResult {
    const note = this.resolveNotePath(params.notePath);
    this.assertFileExists(note.absolutePath);
    const uri = this.buildObsidianUri(note);

    if (params.openInObsidian) {
      this.openUri(uri);
    }

    return {
      success: true,
      data: {
        path: note.relativePath,
        uri,
        opened: params.openInObsidian
      }
    };
  }

  private collectNotes(startPath: string, recursive: boolean, limit: number): string[] {
    this.assertDirectoryExists(startPath);

    const notes: string[] = [];
    const walk = (folderPath: string): void => {
      const entries = readdirSync(folderPath, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name)
      );

      for (const entry of entries) {
        if (notes.length >= limit) {
          return;
        }

        const entryPath = resolve(folderPath, entry.name);

        if (entry.isDirectory()) {
          if (recursive && !this.shouldSkipDirectory(entry.name)) {
            walk(entryPath);
          }
          continue;
        }

        if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          notes.push(entryPath);
        }
      }
    };

    walk(startPath);
    return notes;
  }

  private collectFolders(startPath: string, recursive: boolean, limit: number): string[] {
    this.assertDirectoryExists(startPath);

    const folders: string[] = [];
    const walk = (folderPath: string): void => {
      const entries = readdirSync(folderPath, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name)
      );

      for (const entry of entries) {
        if (folders.length >= limit) {
          return;
        }

        if (!entry.isDirectory() || this.shouldSkipDirectory(entry.name)) {
          continue;
        }

        const entryPath = resolve(folderPath, entry.name);
        folders.push(entryPath);

        if (recursive) {
          walk(entryPath);
        }
      }
    };

    walk(startPath);
    return folders;
  }

  private getNoteInfo(notePath: string, includeFrontmatter: boolean): NoteInfo {
    const stats = statSync(notePath);
    const relativePath = this.toVaultRelativePath(notePath);
    const noteInfo: NoteInfo = {
      path: relativePath,
      title: basename(relativePath, extname(relativePath)),
      size: stats.size,
      createdAt: stats.birthtime.toISOString(),
      modifiedAt: stats.mtime.toISOString()
    };

    if (includeFrontmatter) {
      noteInfo.frontmatter = this.parseFrontmatter(readFileSync(notePath, 'utf8'));
    }

    return noteInfo;
  }

  private getFolderInfo(folderPath: string): FolderInfo {
    const stats = statSync(folderPath);
    return {
      path: this.toVaultRelativePath(folderPath),
      noteCount: this.collectNotes(folderPath, false, Number.MAX_SAFE_INTEGER).length,
      createdAt: stats.birthtime.toISOString(),
      modifiedAt: stats.mtime.toISOString()
    };
  }

  private resolveNotePath(notePath: string): VaultPath {
    const resolved = this.resolveInsideVault(notePath);
    let relativePath = resolved.relativePath;
    let absolutePath = resolved.absolutePath;

    if (!relativePath.toLowerCase().endsWith('.md')) {
      const extension = extname(relativePath);
      if (extension) {
        throw new Error(`Only markdown notes are supported: ${relativePath}`);
      }

      relativePath = `${relativePath}.md`;
      absolutePath = resolve(this.config.vaultPath, relativePath);
    }

    return {
      absolutePath,
      relativePath
    };
  }

  private resolveFolderPath(folderPath: string): VaultPath {
    const resolved = this.resolveInsideVault(folderPath);

    if (resolved.relativePath.toLowerCase().endsWith('.md')) {
      throw new Error(`Expected a folder path, received a note path: ${resolved.relativePath}`);
    }

    return resolved;
  }

  private resolveInsideVault(inputPath: string): VaultPath {
    const cleanedPath = inputPath.trim().replace(/\\/g, '/');

    if (!cleanedPath || cleanedPath.includes('\0')) {
      throw new Error('Path cannot be empty or contain null bytes');
    }

    const absolutePath = isAbsolute(cleanedPath)
      ? resolve(cleanedPath)
      : resolve(this.config.vaultPath, cleanedPath);
    const vaultPath = this.config.vaultPath;

    if (absolutePath !== vaultPath && !absolutePath.startsWith(`${vaultPath}${sep}`)) {
      throw new Error(`Path is outside the configured Obsidian vault: ${inputPath}`);
    }

    return {
      absolutePath,
      relativePath: this.assertAllowedVaultRelativePath(this.toVaultRelativePath(absolutePath))
    };
  }

  private assertAllowedVaultRelativePath(relativePath: string): string {
    const segments = relativePath.split('/');

    if (segments.includes('.obsidian')) {
      throw new Error('Access to the .obsidian configuration directory is not allowed.');
    }

    return relativePath;
  }

  private toVaultRelativePath(absolutePath: string): string {
    const relativePath = relative(this.config.vaultPath, absolutePath).replace(/\\/g, '/');
    return relativePath || '.';
  }

  private assertFileExists(filePath: string): void {
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      throw new Error(`Note not found: ${this.toVaultRelativePath(filePath)}`);
    }
  }

  private assertDirectoryExists(folderPath: string): void {
    if (!existsSync(folderPath) || !statSync(folderPath).isDirectory()) {
      throw new Error(`Folder not found: ${this.toVaultRelativePath(folderPath)}`);
    }
  }

  private shouldSkipDirectory(name: string): boolean {
    return name === '.obsidian' || name === '.trash';
  }

  private buildAppendSection(content: string, heading: string | undefined, isEmptyNote: boolean): string {
    const headingBlock = heading ? `${isEmptyNote ? '' : '\n\n'}## ${heading}\n\n` : isEmptyNote ? '' : '\n\n';
    const body = content.endsWith('\n') ? content : `${content}\n`;
    return `${headingBlock}${body}`;
  }

  private parseFrontmatter(content: string): Record<string, FrontmatterValue> {
    if (!content.startsWith('---\n') && !content.startsWith('---\r\n')) {
      return {};
    }

    const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!match) {
      return {};
    }

    const result: Record<string, FrontmatterValue> = {};
    for (const line of match[1].split(/\r?\n/)) {
      const separatorIndex = line.indexOf(':');
      if (separatorIndex <= 0) {
        continue;
      }

      const key = line.slice(0, separatorIndex).trim();
      const rawValue = line.slice(separatorIndex + 1).trim();

      if (!key) {
        continue;
      }

      result[key] = this.parseFrontmatterValue(rawValue);
    }

    return result;
  }

  private parseFrontmatterValue(value: string): FrontmatterValue {
    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }

    if (/^-?\d+(\.\d+)?$/.test(value)) {
      return Number(value);
    }

    if (value.startsWith('[') && value.endsWith(']')) {
      return value
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    }

    return value.replace(/^["']|["']$/g, '');
  }

  private extractLinks(content: string): string[] {
    const links = new Set<string>();
    const wikiLinkRegex = /\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g;
    const markdownLinkRegex = /\[[^\]]+\]\(([^)]+)\)/g;

    for (const match of content.matchAll(wikiLinkRegex)) {
      links.add(match[1].trim());
    }

    for (const match of content.matchAll(markdownLinkRegex)) {
      links.add(match[1].trim());
    }

    return [...links].sort();
  }

  private extractTags(content: string): string[] {
    const tags = new Set<string>();
    const tagRegex = /(^|\s)#([A-Za-z0-9_/-]+)/g;

    for (const match of content.matchAll(tagRegex)) {
      tags.add(`#${match[2]}`);
    }

    return [...tags].sort();
  }

  private getContextLines(lines: string[], matchIndex: number, contextLines: number): string[] {
    if (contextLines === 0) {
      return [];
    }

    const start = Math.max(0, matchIndex - contextLines);
    const end = Math.min(lines.length - 1, matchIndex + contextLines);
    const context: string[] = [];

    for (let index = start; index <= end; index += 1) {
      context.push(`${index + 1}: ${lines[index]}`);
    }

    return context;
  }

  private buildObsidianUri(note: VaultPath): string {
    if (this.config.vaultName) {
      const file = note.relativePath.replace(/\.md$/i, '');
      return `obsidian://open?vault=${encodeURIComponent(this.config.vaultName)}&file=${encodeURIComponent(file)}`;
    }

    return `obsidian://open?path=${encodeURIComponent(note.absolutePath)}`;
  }

  private getVaultName(): string {
    return this.config.vaultName || basename(this.config.vaultPath);
  }

  private openUri(uri: string): void {
    const platform = process.platform;
    const command = platform === 'darwin' ? 'open' : platform === 'win32' ? 'cmd' : 'xdg-open';
    const args = platform === 'win32' ? ['/c', 'start', '', uri] : [uri];
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  }
}
