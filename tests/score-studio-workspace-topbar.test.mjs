// The workspace top bar and menu bar (docs/design/studio-mockup-port.md, tasks 3.1 and 3.2):
// how the bar fits, what the menu map covers and how its rows are built.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

const MENUS_WIDTH = 230;
const PADDING = 16;
const SEPARATOR = '-';
const NOTE_PREFIX = '$';
const BACKING_KEYS = [
    'command',
    'link',
    'info',
    'action',
    'section',
];
const ID_KEYS = [
    'command',
    'link',
    'info',
];
const WIDTH_STAGES = [
    [1264, topbar.fit.stages.full],
    [1000, topbar.fit.stages.scaled],
    [760, topbar.fit.stages.scaled],
    [620, topbar.fit.stages.icons],
    [500, topbar.fit.stages.menu],
];

test('the top bar fit picks the full, scaled, icon and folded stages by width', () =>
{
    for (const [width, stage] of WIDTH_STAGES)
    {
        const picked = PickTopbarStage(width - PADDING, MENUS_WIDTH);
        assert.equal(picked.stage, stage, `${width}px`);
    }
});

test('the fixed stage uses each part\'s fixed width and a scaled one stays between the bounds', () =>
{
    const full = PickTopbarStage(1264 - PADDING, MENUS_WIDTH);
    Object.entries(topbar.fit.widths).forEach(([part, [, fixed]]) =>
    {
        assert.equal(full.sizes[part], fixed, part);
    });
    const scaled = PickTopbarStage(900 - PADDING, MENUS_WIDTH);
    Object.entries(topbar.fit.widths).forEach(([part, [smallest, fixed]]) =>
    {
        assert.ok(scaled.sizes[part] >= smallest && scaled.sizes[part] <= fixed, part);
    });
});

test('the icon and folded stages use the icon widths', () =>
{
    const icons = PickTopbarStage(620 - PADDING, MENUS_WIDTH);
    assert.deepEqual(icons.sizes, topbar.fit.icons);
    assert.deepEqual(PickTopbarStage(500 - PADDING, MENUS_WIDTH).sizes, topbar.fit.icons);
});

test('the menus fold into the burger once they leave the name no room beside the fold button', () =>
{
    const foldWidth = 72;
    const menusWidth = 361;
    const room = menusWidth + topbar.fit.gap + foldWidth + topbar.fit.burger.nameMinPx;
    assert.equal(MenusNeedBurger(room, menusWidth, foldWidth), false);
    assert.equal(MenusNeedBurger(room - 1, menusWidth, foldWidth), true);
});

test('the fit table matches the mockup TOPBAR_FIT', () =>
{
    const mockupFile = fileURLToPath(
        new URL('../docs/design/mockup/studio-workspace-mockup.html', import.meta.url),
    );
    const source = readFileSync(mockupFile, 'utf8');
    const block = source.match(/const TOPBAR_FIT = (\{[\s\S]*?\n  \});/)[1];
    const mockup = new Function(`return ${block};`)();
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

test('every Studio menu command id is mapped in the menu map or listed as dropped', () =>
{
    const mapped = new Set(mappedIds());
    const covered = new Set([...mapped, ...droppedIds()]);
    const missing = StudioCommandIds().filter((id) => !covered.has(id));
    assert.deepEqual(missing, [], 'commands in neither the map nor dropped');
    droppedIds().forEach((id) =>
    {
        assert.ok(!mapped.has(id), `${id} is both mapped and dropped`);
        assert.ok(menuMap.dropped[id].length > 0, `${id} has no reason`);
    });
});

test('every id the menu map names is a Studio command id', () =>
{
    const known = new Set(StudioCommandIds());
    [...mappedIds(), ...droppedIds()]
        .forEach((id) => assert.ok(known.has(id), `${id} is not in menuCommands.json`));
});

test('no menu map row lacks both a Studio command and the not-wired state', () =>
{
    const lacking = mapEntries().filter((entry) =>
    {
        const backed = BACKING_KEYS.some((key) => entry[key]);
        return !backed && entry.notWired !== true;
    });
    assert.deepEqual(lacking, []);
    mapEntries().filter((entry) => entry.notWired).forEach((entry) =>
    {
        assert.ok(!BACKING_KEYS.some((key) => entry[key]), 'a not-wired row names nothing to run');
        assert.ok(entry.labelKey, 'a not-wired row needs words');
    });
});

test('every head and word key in the menu map resolves to text', () =>
{
    const labelKeys = mapEntries().map((entry) => entry.labelKey).filter(Boolean);
    const heads = Object.values(menuMap.menus)
        .flat()
        .filter((entry) => entry.head)
        .map((entry) => entry.head);
    [...labelKeys, ...heads].forEach((key) => assert.notEqual(StudioText(key), key, key));
});

test('the menu bar names File, Edit, View, Content, Debug, Git, Tools, Window, Help', () =>
{
    assert.deepEqual(
        menuMap.heads,
        ['File', 'Edit', 'View', 'Content', 'Debug', 'Git', 'Tools', 'Window', 'Help'],
    );
    assert.equal(menuMap.lockedMenu, 'Window');
    assert.deepEqual(Object.keys(menuMap.menus), menuMap.heads);
});

test('File lists Project before New, wires New loadout, and Content covers all content kinds', () =>
{
    const fileHeads = menuMap.menus.File
        .filter((entry) => entry.head)
        .map((entry) => entry.head);
    assert.deepEqual(fileHeads, [
        'workspaceTopbar.menus.heads.project',
        'workspaceTopbar.menus.heads.new',
    ]);
    assert.ok(menuMap.menus.File.some((entry) => entry.action === 'newLoadout'));

    const contentHeads = menuMap.menus.Content
        .filter((entry) => entry.head)
        .map((entry) => entry.head);
    assert.deepEqual(contentHeads, [
        'workspaceTopbar.menus.heads.cards',
        'workspaceTopbar.menus.heads.deck',
        'workspaceTopbar.menus.heads.loadouts',
        'workspaceTopbar.menus.heads.items',
        'workspaceTopbar.menus.heads.classes',
        'workspaceTopbar.menus.heads.characters',
    ]);

    const ruleSections = mapEntries()
        .filter((entry) => entry.action === 'rulesSection')
        .map((entry) => entry.arg);
    assert.ok(ruleSections.length > 0);
    ruleSections.forEach((sectionId) =>
    {
        const sectionFile = fileURLToPath(
            new URL(`../tools/score-studio/contentEditor/sections/${sectionId}.json`, import.meta.url),
        );
        const section = JSON.parse(readFileSync(sectionFile, 'utf8'));
        assert.equal(section.id, sectionId, `rulesSection ${sectionId} exists`);
    });
});

// The menu model: rows from the map, with Studio's state handed in.

function fakeDeps(overrides = {})
{
    const ran = [];
    return {
        ran,
        text: (key) => key,
        command: (id) => ({
            label: `label:${id}`,
            hidden: false,
            disabled: false,
        }),
        runCommand: (id) => ran.push(id),
        link: (id) => ({
            label: `link:${id}`,
            href: `https://example.test/${id}`,
        }),
        openLink: (href) => ran.push(href),
        actions: {
            pane: (entry) => ({
                label: `pane:${entry.arg}`,
                run: () => ran.push(entry.arg),
            }),
        },
        sections: {
            layouts: () => [
                {
                    label: 'layout one',
                    run: () => ran.push('layout'),
                },
            ],
        },
        ...overrides,
    };
}

test('a command row runs Studio\'s command, and a disabled command shows its reason', () =>
{
    const deps = fakeDeps({
        command: (id) => ({
            label: id,
            hidden: false,
            disabled: id === 'off',
        }),
    });
    const rows = BuildMenuRows([{ command: 'on', icon: '+' }, { command: 'off' }], deps);
    rows[0].run();
    assert.deepEqual(deps.ran, ['on']);
    assert.equal(rows[0].icon, '+');
    assert.equal(rows[1].run, undefined);
    assert.equal(rows[1].stateTip, 'workspaceTopbar.menus.unavailable');
});

test('a hidden command leaves no row, and its head and dividers go with it', () =>
{
    const deps = fakeDeps({
        command: (id) => ({
            label: id,
            hidden: id !== 'shown',
            disabled: false,
        }),
    });
    const entries = [
        { head: 'one' },
        { command: 'gone' },
        SEPARATOR,
        { head: 'two' },
        { command: 'shown' },
        SEPARATOR,
        { command: 'gone' },
    ];
    const rows = BuildMenuRows(entries, deps);
    assert.deepEqual(rows.map((row) => row.head ?? row.label), ['two', 'shown']);
});

test('a not-wired row has words and no action; a link, an action and a section build rows', () =>
{
    const deps = fakeDeps();
    const entries = [
        { labelKey: 'plain', notWired: true },
        { link: 'menu-git-repository' },
        { action: 'pane', arg: 'P' },
        { section: 'layouts' },
    ];
    const rows = BuildMenuRows(entries, deps);
    assert.equal(rows[0].label, 'plain');
    assert.equal(rows[0].run, undefined);
    rows[1].run();
    rows[2].run();
    rows[3].run();
    assert.deepEqual(deps.ran, ['https://example.test/menu-git-repository', 'P', 'layout']);
});

test('every row built from the real menu map has an action or an explained disabled state', () =>
{
    const row = (entry) => ({
        label: entry.arg ?? entry.action,
        run: () => undefined,
    });
    const deps = fakeDeps({
        actions: new Proxy({}, { get: () => row }),
        sections: new Proxy({}, { get: () => () => [row({ arg: 'section row' })] }),
    });
    Object.entries(menuMap.menus).forEach(([name, entries]) =>
    {
        BuildMenuRows(entries, deps)
            .filter((built) => built !== SEPARATOR && !built.head)
            .forEach((built) =>
            {
                const notWired = !('run' in built) && !('stateTip' in built);
                assert.ok(built.run || 'stateTip' in built || notWired, `${name}: ${built.label}`);
            });
    });
});

test('the merged list holds every menu under its name, without dividers', () =>
{
    const menus = {
        File: [{ command: 'a' }, SEPARATOR, { command: 'b' }],
        Edit: [{ command: 'c' }],
    };
    const merged = BuildMergedRows(menus, ['File', 'Edit'], fakeDeps());
    assert.deepEqual(
        merged.map((row) => row.head ?? row.label),
        ['File', 'label:a', 'label:b', 'Edit', 'label:c'],
    );
});
