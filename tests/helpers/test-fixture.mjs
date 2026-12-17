// Reads a test's cases and settings from its JSON fixture under tests/fixtures/.
import { readFileSync } from 'node:fs';
import {
    join,
    parse,
} from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));
const REPO_DIR = fileURLToPath(new URL('../../', import.meta.url));
const TEXT_DECODER = new TextDecoder();
const FIXTURE_EXTENSION = '.json';

/** A JSON file under tests/fixtures/, parsed; `name` may hold a subfolder. */
export function ReadTestFixture(name)
{
    return JSON.parse(TEXT_DECODER.decode(readFileSync(join(FIXTURES_DIR, name))));
}

/** A JSON file at a repository-relative path, parsed. */
export function ReadRepoJson(path)
{
    return JSON.parse(TEXT_DECODER.decode(readFileSync(join(REPO_DIR, path))));
}

/** The fixture named after a test file: `x.test.mjs` reads `x.test.json` under tests/fixtures/. */
export function ReadOwnTestFixture(testFileUrl)
{
    const { name } = parse(fileURLToPath(testFileUrl));
    return ReadTestFixture(`${name}${FIXTURE_EXTENSION}`);
}
