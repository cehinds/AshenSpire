// Writes a generated file only when its text changed, through a temporary file and a rename, so a
// watcher never sees a build that changed nothing. Returns whether it wrote.
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const TEXT_ENCODING = 'utf8';
const EXCLUSIVE_CREATE = 'wx';

export function WriteIfChanged(fullPath, text)
{
    if (existsSync(fullPath) && readFileSync(fullPath, TEXT_ENCODING) === text)
    {
        return false;
    }
    mkdirSync(dirname(fullPath), { recursive: true });
    const temporary = `${fullPath}.${process.pid}.tmp`;
    try
    {
        writeFileSync(temporary, text, { flag: EXCLUSIVE_CREATE });
        renameSync(temporary, fullPath);
    }
    finally
    {
        if (existsSync(temporary))
        {
            unlinkSync(temporary);
        }
    }
    return true;
}
