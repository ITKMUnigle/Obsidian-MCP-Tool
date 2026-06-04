import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

export interface ObsidianConfig {
  vaultPath: string;
  vaultName?: string;
  allowDelete: boolean;
}

export function loadConfig(): ObsidianConfig {
  const vaultPath = process.env.OBSIDIAN_VAULT_PATH;

  if (!vaultPath) {
    throw new Error('OBSIDIAN_VAULT_PATH is required. Set it to your Obsidian vault directory.');
  }

  const resolvedVaultPath = resolve(vaultPath);

  if (!existsSync(resolvedVaultPath)) {
    throw new Error(`Obsidian vault path does not exist: ${resolvedVaultPath}`);
  }

  if (!statSync(resolvedVaultPath).isDirectory()) {
    throw new Error(`Obsidian vault path is not a directory: ${resolvedVaultPath}`);
  }

  return {
    vaultPath: resolvedVaultPath,
    vaultName: process.env.OBSIDIAN_VAULT_NAME,
    allowDelete: process.env.OBSIDIAN_ALLOW_DELETE === 'true'
  };
}
