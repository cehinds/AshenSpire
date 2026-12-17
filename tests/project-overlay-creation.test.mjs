// A project character's creation entry takes its armour, hands and relics from its loadout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    readFileSync,
    rmSync,
} from 'node:fs';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-creation.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const LINE_BREAK = new RegExp(fixture.lineBreak);

async function built()
{
    const payload = { characterOverrides: [fixture.record] };
    await BuildProjectOverlay({ root: ROOT, projectId: fixture.projectId, payload });
    const folders = OverlayFolders(ROOT, fixture.projectId);
    const read = (file) => readFileSync(
        join(folders.source, fixture.gameFolder, file),
        fixture.encoding,
    );
    return {
        folders,
        read,
    };
}

async function inBuild(check)
{
    const { folders, read } = await built();
    try
    {
        check(read);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
    }
}

test(fixture.names.lists, async () =>
{
    await inBuild((read) =>
    {
        const entry = JSON.parse(read(fixture.files.creation)).classes[fixture.record.id];
        for (const list of fixture.lists)
        {
            assert.deepEqual(entry[list], fixture.expected[list]);
        }
    });
});

test(fixture.names.minimum, async () =>
{
    await inBuild((read) =>
    {
        const document = JSON.parse(read(fixture.files.creation));
        assert.equal(document[fixture.minimumKey], fixture.minimumExpected);
    });
});

test(fixture.names.classRow, async () =>
{
    await inBuild((read) =>
    {
        const rows = JSON.parse(read(fixture.files.classes));
        const row = rows.find((candidate) => candidate.id === fixture.record.id);
        assert.equal(row.startingRelic, fixture.expected.startingRelic);
        assert.equal(row.kitRelic, fixture.expected.kitRelic);
    });
});

test(fixture.names.kit, async () =>
{
    await inBuild((read) =>
    {
        const lines = read(fixture.files.kits).split(LINE_BREAK);
        const kitLines = lines.filter((line) => line.includes(fixture.record.id));
        const wanted = fixture.expected.kitRow;
        const columns = fixture.kitColumns;
        const baseline = kitLines.find((line) =>
        {
            return line.split(fixture.comma)[columns.baseline] === wanted.baseline;
        });
        const cells = baseline.split(fixture.comma);
        assert.equal(cells[columns.rightHand], wanted.rightHand);
        assert.equal(cells[columns.leftHand], wanted.leftHand);
    });
});

function sumOf(cell)
{
    return Object.values(cell).reduce((sum, value) => sum + value, 0);
}

test(fixture.names.presets, async () =>
{
    const own = JSON.parse(readFileSync(
        join(ROOT, fixture.gameFolder, fixture.files.presets),
        fixture.encoding,
    )).presets;
    await inBuild((read) =>
    {
        const { presets } = JSON.parse(read(fixture.files.presets));
        const modes = JSON.parse(read(fixture.files.modes));
        for (const [modeId, cells] of Object.entries(presets))
        {
            const mode = modes.find((candidate) => candidate.id === modeId);
            const cell = cells[fixture.record.id];
            const [stock] = Object.values(own[modeId]);
            assert.equal(sumOf(cell), sumOf(stock), modeId);
            for (const value of Object.values(cell))
            {
                assert.equal(value >= mode.minimum && value <= mode.maximum, true, modeId);
            }
        }
    });
});
