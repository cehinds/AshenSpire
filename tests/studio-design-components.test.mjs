import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import cases from './fixtures/studio-design-components.json' with { type: 'json' };
import config from '../tools/score-studio/studio/designComponents.json' with { type: 'json' };
import {
    ComponentDraft,
    ComponentProblem,
    DesignCatalogStore,
} from '../tools/score-studio/studio/designCatalogStore.js';
import {
    ClearDesignComponent,
    PreviewComponent,
    StageDesignComponent,
} from '../tools/score-studio/studio/designComponentPreview.js';

async function setup(row)
{
    const schema = config.kinds[row.kind];
    const temporary = await mkdtemp(join(tmpdir(), 'ashen-component-edit-'));
    const target = join(temporary, 'game.json');
    const text = await readFile(schema.file, 'utf8');
    await writeFile(target, text);
    const api = {
        ReadFile: () => readFile(target, 'utf8'),
        async SaveFile(path, updated, original)
        {
            assert.equal(path, schema.file);
            if (await this.ReadFile() !== original)
            {
                throw Object.assign(new Error(config.text.conflict), { stale: true });
            }
            await writeFile(target, updated);
        },
    };
    return { schema, target, original: JSON.parse(text), store: new DesignCatalogStore(api) };
}

for (const row of cases.files)
{
    test(`Design creates a dotted ${row.kind} ID and updates one shared entry`, async () =>
    {
        const { schema, target, original, store } = await setup(row);
        const entries = await store.Load(row.kind);
        const draft = ComponentDraft(row.kind, row.entry, entries, 'copy');
        draft.id = row.entry;
        assert.equal(ComponentProblem(row.kind, draft, entries), config.text.duplicate);
        draft.id = row.duplicate;
        draft.value[schema.titleKey] = row.name;
        await store.Save(row.kind, draft);
        const saved = JSON.parse(await readFile(target, 'utf8'));
        assert.deepEqual(saved[schema.map][row.duplicate], draft.value);
        assert.equal(saved[schema.map][row.duplicate][schema.titleKey], row.name);
        delete saved[schema.map][row.duplicate];
        assert.deepEqual(saved, original);
    });

    test(`a concurrent change to a ${row.kind} file keeps the other editor's value`, async () =>
    {
        const { schema, target, original, store } = await setup(row);
        const entries = await store.Load(row.kind);
        const draft = ComponentDraft(row.kind, row.entry, entries, 'edit');
        draft.value[schema.titleKey] = row.name;
        original[schema.map][row.entry][schema.titleKey] += '!';
        const external = JSON.stringify(original);
        await writeFile(target, external);
        await assert.rejects(() => store.Save(row.kind, draft));
        assert.equal(await readFile(target, 'utf8'), external);
        await assert.rejects(() => store.Save(row.kind, draft), { message: config.text.conflict });
    });
}

test('a library preview changes only the selected inspector until its draft is cleared', () =>
{
    const [row] = cases.files;
    const schema = config.kinds[row.kind];
    const registries = { balance: { [schema.branch]: { [schema.map]: {} } } };
    const def = { id: row.duplicate };
    const host = { isConnected: true, getClientRects: () => [{}] };
    const draft = { id: row.entry, value: { name: row.name } };
    StageDesignComponent(host, def.id, row.kind, draft);
    try
    {
        assert.equal(PreviewComponent(registries, def, def.id, false).definition, def);
        const preview = PreviewComponent(registries, def, def.id, true);
        assert.equal(preview.definition.art.trim, draft.id);
        assert.deepEqual(preview.registries.balance[schema.branch][schema.map][draft.id], draft.value);
        assert.deepEqual(registries.balance[schema.branch][schema.map], {});
        assert.equal(def.art, undefined);
    }
    finally
    {
        ClearDesignComponent();
    }
    assert.equal(PreviewComponent(registries, def, def.id, true).definition, def);
});
