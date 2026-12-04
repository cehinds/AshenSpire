// Refreshes what new or changed workspace files must be registered in: the literal ratchet's
// counts. Workspace modules need no studioModules.json row; they load through workspaceBoot.
// Usage: node tools/workspace-dev/ws-register.mjs
import { pathToFileURL } from 'node:url';
import {
    Run,
    Settings,
    Succeeded,
} from './shared.mjs';

const FAIL_EXIT = 1;

/** Rewrites the literal allowlist's counts; resolves true when it worked. */
export async function RegisterWorkspaceFiles()
{
    const { literalBaseline, literalArgs } = Settings.register;
    const result = await Run(process.execPath, [literalBaseline, ...literalArgs]);
    if (!Succeeded(result))
    {
        console.log(result.output);
    }
    return Succeeded(result);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
{
    const ok = await RegisterWorkspaceFiles();
    console.log(ok ? 'ws:register OK' : 'ws:register FAILED');
    if (!ok)
    {
        process.exitCode = FAIL_EXIT;
    }
}
