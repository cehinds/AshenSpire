// Reads a test's cases and settings from its JSON fixture under tests/fixtures/.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));
const REPO_DIR = fileURLToPath(new URL('../../', import.meta.url));
const TEXT_ENCODING = 'utf8';

/** A JSON file under tests/fixtures/, parsed; `name` may hold a subfolder. */
export function ReadTestFixture(name)
{
    return JSON.parse(readFileSync(join(FIXTURES_DIR, name), TEXT_ENCODING));
}

/** A JSON file at a repository-relative path, parsed. */
export function ReadRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_DIR, path), TEXT_ENCODING));
}
