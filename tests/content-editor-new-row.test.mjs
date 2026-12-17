// The New row of a joined section and the names it gives. The cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-new-row.json' with { type: 'json' };
import { NameFromId } from '../tools/score-studio/contentEditor/nameFromId.js';
import { KeyPartEntries } from '../tools/score-studio/contentEditor/keyParts.js';
import { TemplatePicker } from '../tools/score-studio/contentEditor/templatePicker.js';
import { installDom } from './helpers/dom.mjs';

test(fixture.titles.names, () =>
{
    for (const [id, expected] of Object.entries(fixture.names))
    {
        assert.equal(NameFromId(id), expected, id);
    }
});

test(fixture.titles.row, async () =>
{
    const restore = installDom();
    try
    {
        const host = document.createElement(fixture.tags.div);
        Object.getPrototypeOf(host).focus = () => undefined;
        const made = [];
        const picker = new TemplatePicker({
            host,
            ui: fixture.ui,
            keyParts: KeyPartEntries(fixture.keyParts).filter((part) => part.name !== fixture.idPart),
            withName: true,
            partChoices: () => fixture.choices,
            partDefault: () => fixture.defaultPart,
            onCreate: async (templateId, id, values) =>
            {
                made.push({ templateId, id, values });
                return true;
            },
        });
        picker.Render({ TemplateIds: () => [fixture.templateId], Note: () => '' });
        picker.Open();
        const row = host.children[0];
        const selects = row.children.filter((node) => node.tagName.toLowerCase() === fixture.tags.select);
        assert.equal(selects.length, fixture.rowCounts.selects);
        assert.equal(selects[1].value, fixture.defaultPart);
        const inputs = row.children.filter((node) => node.tagName.toLowerCase() === fixture.tags.input);
        assert.equal(inputs.length, fixture.rowCounts.inputs);
        inputs[0].value = fixture.typedId;
        inputs[1].value = fixture.typedName;
        await picker.Create(fixture.templateId, inputs[0], { classId: selects[1] }, inputs[1]);
        assert.deepEqual(made[0].values, {
            classId: fixture.defaultPart,
            name: fixture.typedName,
        });
    }
    finally
    {
        restore();
    }
});
