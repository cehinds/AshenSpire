// The workspace top bar and menu bar (docs/design/studio-mockup-port.md, tasks 3.1 and 3.2):
// how the bar fits, what the menu map covers and how its rows are built.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import topbar from '../tools/score-studio/studio/workspace/config/topbar.json' with { type: 'json' };
import menuMap from '../tools/score-studio/studio/workspace/menus/menuMap.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';
import { StudioCommandIds } from '../tools/score-studio/studio/workspace/menus/menuCommandIndex.js';
import {
    BuildMenuRows,
    BuildMergedRows,
} from '../tools/score-studio/studio/workspace/menus/menuModel.js';
import {
    MenusNeedBurger,
    PickTopbarStage,
} from '../tools/score-studio/studio/workspace/topbar/topbarFit.js';

import cases from './fixtures/score-studio-workspace-topbar.json' with { type: 'json' };

const {
    menusWidth: MENUS_WIDTH,
    padding: PADDING,
    separator: SEPARATOR,
    notePrefix: NOTE_PREFIX,
    backing: BACKING_KEYS,
    ids: ID_KEYS,
} = cases;

test(cases.titles.widths, () =>
{
    for (const [width, stage] of cases.stages)
    {
        const picked = PickTopbarStage(width - PADDING, MENUS_WIDTH);
        assert.equal(picked.stage, topbar.fit.stages[stage], width + cases.unit);
    }
});

test(cases.titles.bounds, () =>
{
    const full = PickTopbarStage(cases.full - PADDING, MENUS_WIDTH);
    Object.entries(topbar.fit.widths).forEach(([part, [, fixed]]) =>
    {
        assert.equal(full.sizes[part], fixed, part);
    });
    const scaled = PickTopbarStage(cases.scaled - PADDING, MENUS_WIDTH);
    Object.entries(topbar.fit.widths).forEach(([part, [smallest, fixed]]) =>
    {
        assert.ok(scaled.sizes[part] >= smallest && scaled.sizes[part] <= fixed, part);
    });
});

test(cases.titles.icons, () =>
{
    const icons = PickTopbarStage(cases.icons - PADDING, MENUS_WIDTH);
    assert.deepEqual(icons.sizes, topbar.fit.icons);
    assert.deepEqual(PickTopbarStage(cases.folded - PADDING, MENUS_WIDTH).sizes, topbar.fit.icons);
});

test(cases.titles.fold, () =>
{
    const foldWidth = cases.foldWidth;
    const menusWidth = cases.groupWidth;
    const room = menusWidth + topbar.fit.gap + foldWidth + topbar.fit.burger.nameMinPx;
    assert.equal(MenusNeedBurger(room, menusWidth, foldWidth), false);
    assert.equal(MenusNeedBurger(room - 1, menusWidth, foldWidth), true);
});

test(cases.titles.mockup, () =>
{
    const mockupFile = fileURLToPath(
        new URL(cases.mockup, import.meta.url),
    );
    const source = readFileSync(mockupFile, cases.encoding);
    const block = source.match(/const TOPBAR_FIT = (\{[\s\S]*?\n  \});/)[1];
    const mockup = new Function(cases.returnValue + block)();
    assert.deepEqual(topbar.fit.widths, mockup.widths);
    assert.deepEqual(topbar.fit.icons, mockup.icons);
    assert.equal(topbar.fit.gap, mockup.gap);
    assert.equal(topbar.fit.scaleSteps, mockup.scaleSteps);
});

// The menu map: it covers every Studio menu command, and no row is a dead end.

function mapEntries()
{
    return Object.values(menuMap.menus)
        .flat()
        .filter((entry) => entry !== SEPARATOR && !entry.head);
}

function mappedIds()
{
    return mapEntries().flatMap(
        (entry) => ID_KEYS.map((key) => entry[key]).filter(Boolean),
    );
}

function droppedIds()
{
    return Object.keys(menuMap.dropped).filter((id) => !id.startsWith(NOTE_PREFIX));
}

test(cases.titles.coverage, () =>
{
    const mapped = new Set(mappedIds());
    const covered = new Set([...mapped, ...droppedIds()]);
    const missing = StudioCommandIds().filter((id) => !covered.has(id));
    assert.deepEqual(missing, [], cases.missing);
    droppedIds().forEach((id) =>
    {
        assert.ok(!mapped.has(id), id + cases.duplicate);
        assert.ok(menuMap.dropped[id].length > 0, id + cases.noReason);
    });
});

test(cases.titles.mapped, () =>
{
    const known = new Set(StudioCommandIds());
    [...mappedIds(), ...droppedIds()]
        .forEach((id) => assert.ok(known.has(id), id + cases.unknown));
});

test(cases.titles.backing, () =>
{
    const lacking = mapEntries().filter((entry) =>
    {
        const backed = BACKING_KEYS.some((key) => entry[key]);
        return !backed && entry.notWired !== true;
    });
    assert.deepEqual(lacking, []);
    mapEntries().filter((entry) => entry.notWired).forEach((entry) =>
    {
        assert.ok(!BACKING_KEYS.some((key) => entry[key]), cases.both);
        assert.ok(entry.labelKey, cases.words);
    });
});

test(cases.titles.labels, () =>
{
    const labelKeys = mapEntries().map((entry) => entry.labelKey).filter(Boolean);
    const heads = Object.values(menuMap.menus)
        .flat()
        .filter((entry) => entry.head)
        .map((entry) => entry.head);
    [...labelKeys, ...heads].forEach((key) => assert.notEqual(StudioText(key), key, key));
});

test(cases.titles.heads, () =>
{
    assert.deepEqual(
        menuMap.heads,
        cases.labels,
    );
    assert.equal(menuMap.lockedMenu, cases.locked);
    assert.deepEqual(Object.keys(menuMap.menus), menuMap.heads);
});

test(cases.titles.rules, () =>
{
    const fileHeads = menuMap.menus.File
        .filter((entry) => entry.head)
        .map((entry) => entry.head);
    assert.deepEqual(fileHeads, cases.fileHeads);
    assert.ok(menuMap.menus.File.some((entry) => entry.action === cases.newLoadout));

    const contentHeads = menuMap.menus.Content
        .filter((entry) => entry.head)
        .map((entry) => entry.head);
    assert.deepEqual(contentHeads, cases.contentHeads);

    const ruleSections = mapEntries()
        .filter((entry) => entry.action === cases.rules)
        .map((entry) => entry.arg);
    assert.ok(ruleSections.length > 0);
    const registry = fileURLToPath(new URL(cases.registry, import.meta.url));
    const sections = JSON.parse(readFileSync(registry, cases.encoding)).sections;
    const known = new Set(sections.map(section =>
    {
        const source = section.$include;
        return source
            ? JSON.parse(readFileSync(resolve(dirname(registry), source), cases.encoding)).id
            : section.id;
    }));
    for (const id of ruleSections)
    {
        assert.ok(known.has(id), id);
    }
});

// The menu model: rows from the map, with Studio's state handed in.

function fakeDeps(overrides = {})
{
    const ran = [];
    return {
        ran,
        text: (key) => key,
        command: (id) => ({
            label: cases.idLabel + id,
            hidden: false,
            disabled: false,
        }),
        runCommand: (id) => ran.push(id),
        link: (id) => ({
            label: cases.linkLabel + id,
            href: cases.linkPrefix + id,
        }),
        openLink: (href) => ran.push(href),
        actions: {
            pane: (entry) => ({
                label: cases.paneLabel + entry.arg,
                run: () => ran.push(entry.arg),
            }),
        },
        sections: {
            layouts: () => [
                {
                    label: cases.layoutLabel,
                    run: () => ran.push(cases.layout),
                },
            ],
        },
        ...overrides,
    };
}

test(cases.titles.commands, () =>
{
    const deps = fakeDeps({
        command: (id) => ({
            label: id,
            hidden: false,
            disabled: id === cases.off,
        }),
    });
    const rows = BuildMenuRows([{ command: cases.on, icon: cases.plus }, { command: cases.off }], deps);
    rows[0].run();
    assert.deepEqual(deps.ran, [cases.on]);
    assert.equal(rows[0].icon, cases.plus);
    assert.equal(rows[1].run, undefined);
    assert.equal(rows[1].stateTip, cases.unavailable);
    const blocked = fakeDeps({
        command: label => ({ label, disabled: true, reason: cases.reason }),
    });
    const [row] = BuildMenuRows([{ command: cases.off }], blocked);
    assert.equal(row.stateTip, cases.reason);
});

test(cases.titles.hidden, () =>
{
    const deps = fakeDeps({
        command: (id) => ({
            label: id,
            hidden: id !== cases.shown,
            disabled: false,
        }),
    });
    const entries = [
        { head: cases.one },
        { command: cases.gone },
        SEPARATOR,
        { head: cases.two },
        { command: cases.shown },
        SEPARATOR,
        { command: cases.gone },
    ];
    const rows = BuildMenuRows(entries, deps);
    assert.deepEqual(rows.map((row) => row.head ?? row.label), [cases.two, cases.shown]);
});

test(cases.titles.types, () =>
{
    const deps = fakeDeps();
    const entries = [
        { labelKey: cases.plain, notWired: true },
        { link: cases.repository },
        { action: cases.pane, arg: cases.paneId },
        { section: cases.layouts },
    ];
    const rows = BuildMenuRows(entries, deps);
    assert.equal(rows[0].label, cases.plain);
    assert.equal(rows[0].run, undefined);
    rows[1].run();
    rows[2].run();
    rows[3].run();
    assert.deepEqual(deps.ran, [cases.linkPrefix + cases.repository, cases.paneId, cases.layout]);
});

test(cases.titles.states, () =>
{
    const row = (entry) => ({
        label: entry.arg ?? entry.action,
        run: () => undefined,
    });
    const deps = fakeDeps({
        actions: new Proxy({}, { get: () => row }),
        sections: new Proxy({}, { get: () => () => [row({ arg: cases.section })] }),
    });
    Object.entries(menuMap.menus).forEach(([name, entries]) =>
    {
        BuildMenuRows(entries, deps)
            .filter((built) => built !== SEPARATOR && !built.head)
            .forEach((built) =>
            {
                const notWired = !(cases.run in built) && !(cases.stateTip in built);
                assert.ok(built.run || cases.stateTip in built || notWired, name + cases.colon + built.label);
            });
    });
});

test(cases.titles.merged, () =>
{
    const menus = {
        File: [{ command: cases.a }, SEPARATOR, { command: cases.b }],
        Edit: [{ command: cases.c }],
    };
    const merged = BuildMergedRows(menus, cases.mergeHeads, fakeDeps());
    assert.deepEqual(
        merged.map((row) => row.head ?? row.label),
        cases.merged,
    );
});
