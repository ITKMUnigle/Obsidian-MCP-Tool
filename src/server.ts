import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFileSync } from 'node:fs';
import type { z } from 'zod';

import { ObsidianService } from './services/obsidian.service.js';
import {
  AppendNoteSchema,
  CreateFolderSchema,
  DeleteNoteSchema,
  GetVaultInfoSchema,
  ListFoldersSchema,
  ListNotesSchema,
  MoveNoteSchema,
  OpenNoteSchema,
  ReadNoteSchema,
  SearchNotesSchema,
  WriteNoteSchema
} from './types/index.js';
import { loadConfig } from './utils/config.js';

const packageInfo = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

type ToolResult = {
  content: Array<{
    type: 'text';
    text: string;
  }>;
  isError?: boolean;
};

function jsonResponse(value: unknown, isError = false): ToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(value, null, 2)
      }
    ],
    isError
  };
}

function errorResponse(error: unknown): ToolResult {
  return jsonResponse(
    {
      success: false,
      error: {
        message: error instanceof Error ? error.message : String(error)
      }
    },
    true
  );
}

export function createServer(): McpServer {
  const config = loadConfig();
  const obsidianService = new ObsidianService(config);
  const server = new McpServer({
    name: 'obsidian-mcp',
    version: packageInfo.version
  });

  const registerTool = <Schema extends z.ZodObject<any>>(
    name: string,
    description: string,
    schema: Schema,
    handler: (args: z.infer<Schema>) => unknown | Promise<unknown>
  ): void => {
    server.tool(name, description, schema.shape, async (args: unknown) => {
      try {
        const parsedArgs = schema.parse(args);
        return jsonResponse(await handler(parsedArgs));
      } catch (error) {
        return errorResponse(error);
      }
    });
  };

  registerTool(
    'obsidian_get_vault_info',
    '获取当前配置的 Obsidian vault 信息，包括路径、名称、笔记数量和删除权限状态',
    GetVaultInfoSchema,
    () => obsidianService.getVaultInfo()
  );

  registerTool(
    'obsidian_list_notes',
    '列出 Obsidian vault 中的 Markdown 笔记，可指定文件夹、递归、数量限制和是否解析 frontmatter',
    ListNotesSchema,
    (args) => obsidianService.listNotes(args)
  );

  registerTool(
    'obsidian_list_folders',
    '列出 Obsidian vault 中的文件夹，可指定起始文件夹、递归和数量限制',
    ListFoldersSchema,
    (args) => obsidianService.listFolders(args)
  );

  registerTool(
    'obsidian_create_folder',
    '在 Obsidian vault 中创建文件夹，支持递归创建父目录',
    CreateFolderSchema,
    (args) => obsidianService.createFolder(args)
  );

  registerTool(
    'obsidian_read_note',
    '读取指定 Obsidian 笔记内容，可附带 metadata、frontmatter、链接和标签信息',
    ReadNoteSchema,
    (args) => obsidianService.readNote(args)
  );

  registerTool(
    'obsidian_write_note',
    '创建或覆盖写入指定 Obsidian 笔记内容，notePath 可省略 .md 扩展名',
    WriteNoteSchema,
    (args) => obsidianService.writeNote(args)
  );

  registerTool(
    'obsidian_append_note',
    '向指定 Obsidian 笔记追加内容，可选择在追加内容前创建二级标题',
    AppendNoteSchema,
    (args) => obsidianService.appendNote(args)
  );

  registerTool(
    'obsidian_delete_note',
    '删除指定 Obsidian 笔记。默认禁用，需设置 OBSIDIAN_ALLOW_DELETE=true',
    DeleteNoteSchema,
    (args) => obsidianService.deleteNote(args.notePath)
  );

  registerTool(
    'obsidian_search_notes',
    '在 Obsidian vault 的 Markdown 笔记中全文搜索，返回匹配文件、行号和上下文',
    SearchNotesSchema,
    (args) => obsidianService.searchNotes(args)
  );

  registerTool(
    'obsidian_move_note',
    '移动或重命名 Obsidian 笔记，目标路径可省略 .md 扩展名',
    MoveNoteSchema,
    (args) => obsidianService.moveNote(args)
  );

  registerTool(
    'obsidian_open_note',
    '生成指定笔记的 obsidian://open 链接，可选择直接调用系统打开 Obsidian',
    OpenNoteSchema,
    (args) => obsidianService.openNote(args)
  );

  return server;
}

export async function startServer(transportType: 'stdio' | 'http' = 'stdio'): Promise<void> {
  const server = createServer();

  if (transportType === 'stdio') {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('Obsidian MCP Server running on stdio');
    return;
  }

  console.error('HTTP transport not yet implemented. Use stdio mode.');
  process.exit(1);
}
