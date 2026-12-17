// Plants a temp tree of files (repo-relative path to text), runs a check on it, then removes it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Writes the files under a new temp folder, calls run with its root and always removes it.
 * @param {string} prefix Temp folder name prefix.
 * @param {Record<string, string>} files Text keyed by repo-relative path.
 * @param {(root: string) => any} run Called with the tree's root.
 * @returns {any} What run returns.
 */
export function WithPlantedFiles(
    prefix,
    files,
    run,
)
{
    const root = mkdtempSync(join(tmpdir(), prefix));
    try
    {
        for (const [path, text] of Object.entries(files))
        {
            mkdirSync(dirname(join(root, path)), { recursive: true });
            writeFileSync(join(root, path), text);
        }
        return run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}
