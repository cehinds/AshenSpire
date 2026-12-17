// The parked #studio-legacy markup holds only what Studio code still finds by id, and every id
// the code asks for by literal is defined by the page or built by the code.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const studioDir = path.join(root, 'tools', 'score-studio');
const pagePath = path.join(studioDir, 'index.html');
const hooks = JSON.parse(fs.readFileSync(
    path.join(root, 'tests', 'score-studio-legacy-hooks.json'),
    'utf8',
));
const SOURCE_PATTERN = /\.(js|mjs|json)$/;
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git']);
const LEGACY_START = '<div id="studio-legacy"';
const ID_ATTRIBUTE = /\sid="([^"]+)"/g;
const REFERENCE_ATTRIBUTE = /\s(?:aria-labelledby|aria-controls|aria-describedby|for)="([^"]+)"/g;
const LITERAL_QUERIES = [
    /getElementById\(\s*'([\w-]+)'\s*\)/g,
    /querySelector(?:All)?\(\s*'#([\w-]+)'/g,
];

function listSources(directory, found = [])
{
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }))
    {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory() && !SKIPPED_DIRECTORIES.has(entry.name))
        {
            listSources(entryPath, found);
        }
        if (entry.isFile() && SOURCE_PATTERN.test(entry.name))
        {
            found.push(entryPath);
        }
    }
    return found;
}

function matches(text, pattern)
{
    return [...text.matchAll(pattern)].map(match => match[1]);
}

const page = fs.readFileSync(pagePath, 'utf8');
const legacyMarkup = page.slice(page.indexOf(LEGACY_START));
const sources = listSources(studioDir).concat(listSources(path.join(root, 'src', 'ui')));
const sourceTexts = sources.map(file => ({
    file,
    text: fs.readFileSync(file, 'utf8'),
}));
const pageIds = new Set(matches(page, ID_ATTRIBUTE));
const legacyIds = matches(legacyMarkup, ID_ATTRIBUTE);
const markupReferences = new Set(
    matches(legacyMarkup, REFERENCE_ATTRIBUTE).flatMap(value => value.split(/\s+/)),
);

function isNamedBySource(id)
{
    return sourceTexts.some(source => source.text.includes(id));
}

function isDynamic(id)
{
    return hooks.dynamicPrefixes.some(prefix => id.startsWith(prefix))
        || hooks.dynamicSuffixes.some(suffix => id.endsWith(suffix));
}

test('the page parks the legacy markup in one hidden div and boots the workspace frame', () =>
{
    assert.match(page, /<div id="studio-legacy" hidden>/);
    assert.match(page, /<div class="frame" id="frame">/);
    assert.equal(fs.existsSync(path.join(studioDir, 'workspace.html')), false);
});

test('every id parked in #studio-legacy is queried by Studio code or named by the markup', () =>
{
    const unqueried = legacyIds.filter(id => !isNamedBySource(id)
        && !markupReferences.has(id)
        && !isDynamic(id)
        && !hooks.structural.includes(id));
    assert.deepEqual(unqueried, []);
});

test('every id the allowlists name is still parked', () =>
{
    const missing = hooks.structural.filter(id => !legacyIds.includes(id));
    assert.deepEqual(missing, []);
});

test('every id Studio code asks for by literal is defined by the page or built by code', () =>
{
    const queried = new Set();
    const studioScripts = sourceTexts.filter(item => item.file.startsWith(studioDir)
        && item.file.endsWith('.js'));
    for (const source of studioScripts)
    {
        for (const pattern of LITERAL_QUERIES)
        {
            matches(source.text, pattern).forEach(id => queried.add(id));
        }
    }
    const undefinedIds = [...queried].filter(id => !pageIds.has(id)
        && !isDynamic(id)
        && !hooks.builtByCode.includes(id));
    assert.deepEqual(undefinedIds.sort(), []);
});
