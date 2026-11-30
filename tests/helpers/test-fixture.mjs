// Reads a test's cases and settings from its JSON fixture under tests/fixtures/.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURES_URL = new URL('../fixtures/', import.meta.url);
const REPO_URL = new URL('../../', import.meta.url);
const TEXT_ENCODING = 'utf8';

/** A JSON file under tests/fixtures/, parsed; `name` may hold a subfolder. */
export function ReadTestFixture(name)
{
    return JSON.parse(readFileSync(fileURLToPath(new URL(name, FIXTURES_URL)), TEXT_ENCODING));
}

/** A JSON file at a repository-relative path, parsed. */
export function ReadRepoJson(path)
{
    return JSON.parse(readFileSync(fileURLToPath(new URL(path, REPO_URL)), TEXT_ENCODING));
}
