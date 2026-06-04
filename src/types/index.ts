import { z } from 'zod';

const NotePathSchema = z.string().min(1, 'notePath cannot be empty');
const FolderPathSchema = z.string().min(1, 'folderPath cannot be empty');

export const GetVaultInfoSchema = z.object({});

export const ListNotesSchema = z.object({
  folder: z.string().optional(),
  recursive: z.boolean().default(true),
  includeFrontmatter: z.boolean().default(false),
  limit: z.number().int().positive().max(1000).default(200)
});

export const ListFoldersSchema = z.object({
  folder: z.string().optional(),
  recursive: z.boolean().default(true),
  limit: z.number().int().positive().max(1000).default(200)
});

export const CreateFolderSchema = z.object({
  folderPath: FolderPathSchema
});

export const ReadNoteSchema = z.object({
  notePath: NotePathSchema,
  includeMetadata: z.boolean().default(true)
});

export const WriteNoteSchema = z.object({
  notePath: NotePathSchema,
  content: z.string(),
  createIfNotExists: z.boolean().default(true),
  overwrite: z.boolean().default(true)
});

export const AppendNoteSchema = z.object({
  notePath: NotePathSchema,
  content: z.string(),
  heading: z.string().optional(),
  createIfNotExists: z.boolean().default(true)
});

export const DeleteNoteSchema = z.object({
  notePath: NotePathSchema
});

export const SearchNotesSchema = z.object({
  query: z.string().min(1, 'query cannot be empty'),
  folder: z.string().optional(),
  caseSensitive: z.boolean().default(false),
  limit: z.number().int().positive().max(500).default(50),
  contextLines: z.number().int().min(0).max(5).default(1)
});

export const MoveNoteSchema = z.object({
  fromPath: NotePathSchema,
  toPath: NotePathSchema,
  overwrite: z.boolean().default(false)
});

export const OpenNoteSchema = z.object({
  notePath: NotePathSchema,
  openInObsidian: z.boolean().default(false)
});

export type GetVaultInfoParams = z.infer<typeof GetVaultInfoSchema>;
export type ListNotesParams = z.infer<typeof ListNotesSchema>;
export type ListFoldersParams = z.infer<typeof ListFoldersSchema>;
export type CreateFolderParams = z.infer<typeof CreateFolderSchema>;
export type ReadNoteParams = z.infer<typeof ReadNoteSchema>;
export type WriteNoteParams = z.infer<typeof WriteNoteSchema>;
export type AppendNoteParams = z.infer<typeof AppendNoteSchema>;
export type DeleteNoteParams = z.infer<typeof DeleteNoteSchema>;
export type SearchNotesParams = z.infer<typeof SearchNotesSchema>;
export type MoveNoteParams = z.infer<typeof MoveNoteSchema>;
export type OpenNoteParams = z.infer<typeof OpenNoteSchema>;

export interface NoteInfo {
  path: string;
  title: string;
  size: number;
  createdAt: string;
  modifiedAt: string;
  frontmatter?: Record<string, string | boolean | number | string[]>;
}

export interface FolderInfo {
  path: string;
  noteCount: number;
  createdAt: string;
  modifiedAt: string;
}

export interface SearchMatch {
  path: string;
  line: number;
  text: string;
  context: string[];
}

export interface ObsidianResult<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
}
