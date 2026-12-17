// tests/helpers/test-registry-file.mjs — loads tests/registry.json for Node callers.
// The runner, its lanes and tools/test-registry.mjs read the file here, so they read one copy.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RunnerSettings } from './test-registry.mjs';

const REGISTRY_URL = new URL('../registry.json', import.meta.url);
const TEXT_ENCODING = 'utf8';
const RESTORE_COMMAND = 'git checkout -- tests/registry.json';

export const RegistryPath = fileURLToPath(REGISTRY_URL);

export function LoadRegistryText()
{
  if (!existsSync(RegistryPath))
  {
    throw new Error(
      `tests/registry.json is missing (${RegistryPath}); restore it with \`${RESTORE_COMMAND}\`. `
        + 'The runner reads its settings and switches there and will not guess them.',
    );
  }
  return readFileSync(RegistryPath, TEXT_ENCODING);
}

export function LoadRegistry()
{
  return JSON.parse(LoadRegistryText());
}

export function LoadRunnerSettings()
{
  return RunnerSettings(LoadRegistry());
}
