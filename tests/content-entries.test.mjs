// Studio entries read and write their own item, even when its key holds dots (a file path).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LookUpPath } from '../src/model/valuePath.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const SECTIONS = ResolveSections(EDITOR_CONFIG).filter((section) => !section.kind);
const NO_KEY_PREFIX = '';

function memoryStore(file)
{
    const store = {
        root: JSON.parse(readFileSync(join(REPO_ROOT, file), 'utf8')),
        changed: 0,
        Load: async () => store.root,
        Root: () => store.root,
        SetRoot: (value) =>
        {
            store.root = value;
        },
        MarkChanged: () =>
        {
            store.changed += 1;
        },
    };
    return store;
}

function keyedSections()
{
    return SECTIONS.filter((section) =>
    {
        const groups = (section.entries || []).filter((group) => group.each);
        if (!section.file || groups.length === 0)
        {
            return false;
        }
        const root = JSON.parse(readFileSync(join(REPO_ROOT, section.file), 'utf8'));
        return groups.some((group) =>
        {
            const container = LookUpPath(root, group.each).value;
            return container && !Array.isArray(container);
        });
    });
}

test('an entry of an object-keyed section reads and writes the item under its own key', async () =>
{
    const sections = keyedSections();
    assert.ok(sections.length > 0);
    for (const section of sections)
    {
        const store = memoryStore(section.file);
        const loaded = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
        const group = section.entries.find((candidate) => candidate.each);
        const container = LookUpPath(store.root, group.each).value;
        const prefix = group.keyPrefix ?? NO_KEY_PREFIX;
        const itemKeyOf = (entry) => entry.key.slice(prefix.length);
        const entries = loaded.filter((entry) =>
        {
            const ownsKey = entry.key.startsWith(prefix);
            return ownsKey && Object.hasOwn(container, itemKeyOf(entry));
        });
        for (const entry of entries)
        {
            assert.equal(entry.Read(), container[itemKeyOf(entry)], `${section.id}: ${entry.key}`);
        }
        const [first] = entries;
        const replacement = structuredClone(first.Read());
        first.Write(replacement);
        const written = container[itemKeyOf(first)];
        assert.equal(written, replacement, `${section.id}: write ${first.key}`);
        assert.equal(store.changed, 1, section.id);
    }
});
