// tests/score-studio-desktop-menu.test.mjs — the menu table becomes the native template
// (desktop/studio/lib/nativeMenu.js): same ids and labels, roles, accelerators, choices.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Native = require('../desktop/studio/lib/nativeMenu.js');

function ReadJson(relative)
{
    return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
}

const fixture = ReadJson('./fixtures/desktop-native-menu.json');
const realTable = ReadJson('../tools/score-studio/studio/menuCommands.json');
const desktopConfig = ReadJson('../desktop/studio/studioDesktop.json');
const textDir = fileURLToPath(new URL('../tools/score-studio/studioText/', import.meta.url));
const UNRESOLVED_KEY = /^[a-zA-Z]+\.[a-zA-Z.]+$/;

function Build(state = fixture.state)
{
    return Native.BuildTemplate({
        table: fixture.table,
        areas: fixture.areas,
        state,
        nativeConfig: fixture.nativeConfig,
    });
}

function Walk(items, visit)
{
    items.forEach((item) =>
    {
        visit(item);
        Walk(item.submenu || [], visit);
    });
}

test('each table menu is one heading, in table order', () =>
{
    assert.deepEqual(Build().map((menu) => menu.label), fixture.expected.headings);
});

test('commands, moved buttons, links, groups and allowed roles become items', () =>
{
    assert.deepEqual(Build()[0].submenu, fixture.expected.file);
});

test('a role the config does not allow is left out', () =>
{
    assert.ok(!JSON.stringify(Build()).includes('toggleDevTools'));
});

test('channel and mode become radio submenus checking the current value', () =>
{
    const [, edit] = Build();
    const channel = edit.submenu.find((item) => item.label === 'Channel');
    assert.deepEqual(
        channel.submenu.map((item) => [item.label, item.checked, item.type]),
        [['Dev', true, 'radio'], ['Test', false, 'radio']],
    );
    const mode = edit.submenu.find((item) => item.label === 'Mode');
    assert.deepEqual(
        mode.submenu.map((item) => [item.label, item.checked]),
        [['WS', false], ['RP', true]],
    );
});

test('the version line is disabled text, or the unknown text without a version', () =>
{
    const info = Build()[1].submenu.find((item) => item.id === 'desk-version');
    assert.equal(info.label, 'v1.2.3.4 (dev)');
    assert.equal(info.enabled, false);
    const without = Build({ ...fixture.state, version: '' });
    const unknown = without[1].submenu.find((item) => item.id === 'desk-version');
    assert.equal(unknown.label, 'No version');
});

test('the page may be sent only the template command ids', () =>
{
    assert.deepEqual(Native.CommandIds(Build()), fixture.expected.commandIds);
});

test('the real table builds with every label resolved and unique command ids', () =>
{
    const template = Native.BuildTemplate({
        table: realTable,
        areas: Native.ReadStudioText(textDir),
        state: {
            version: '0.7.5.393',
            channel: 'dev',
            channels: desktopConfig.channels,
            mode: 'workspace',
            modes: desktopConfig.desktop.modes,
        },
        nativeConfig: desktopConfig.desktop.nativeMenu,
    });
    const unresolved = [];
    Walk(template, (item) =>
    {
        if (UNRESOLVED_KEY.test(item.label || ''))
        {
            unresolved.push(item.label);
        }
    });
    assert.deepEqual(unresolved, []);
    const ids = Native.CommandIds(template);
    assert.equal(new Set(ids).size, ids.length);
    const headings = template.map((menu) => menu.label);
    const expected = ['File', 'Edit', 'View', 'Deck', 'Cards', 'Tools', 'Window', 'Help'];
    assert.deepEqual(headings, expected);
});

test('every in-page menu in the table keeps its panel id and heading key', () =>
{
    realTable.menus
        .filter((menu) => !menu.desktopOnly)
        .forEach((menu) =>
        {
            assert.ok(menu.panelId, menu.id);
            assert.ok(menu.headingKey, menu.id);
        });
});

test('AttachClicks wires command ids to the page and links to the app', () =>
{
    const sent = [];
    const opened = [];
    const wired = Native.AttachClicks(Build(), {
        onCommand: (id) => sent.push(id),
        onLink: (href) => opened.push(href),
    });
    const save = wired[0].submenu.find((item) => item.id === 'save');
    const home = wired[0].submenu.find((item) => item.id === 'home');
    save.click();
    home.click();
    assert.deepEqual(sent, ['save']);
    assert.deepEqual(opened, ['https://x.test/']);
    assert.ok(!('commandId' in save));
    assert.ok(!('href' in home));
});

test('hidden and disabled entries the page reports carry to the native items', () =>
{
    const itemStates = Native.CleanItemStates(fixture.itemStates.reported);
    const template = Native.BuildTemplate({
        table: fixture.table,
        areas: fixture.areas,
        state: fixture.state,
        nativeConfig: fixture.nativeConfig,
        itemStates,
    });
    const items = template[0].submenu;
    const byId = (id) => items.find((item) => item.id === id);
    assert.equal(byId('btn-open').visible, false);
    assert.equal(byId('save').enabled, false);
    assert.equal(byId('input-open').visible, undefined);
    assert.equal(byId('input-open').enabled, undefined);
});

test('CleanItemStates keeps only boolean flags and survives junk', () =>
{
    assert.deepEqual(Native.CleanItemStates(null), {});
    assert.deepEqual(Native.CleanItemStates('x'), {});
    assert.deepEqual(
        Native.CleanItemStates({ a: { hidden: 'yes', disabled: true } }),
        { a: { hidden: false, disabled: true } },
    );
});

test('the menus are in the owner order and Window is a table of openers', () =>
{
    assert.deepEqual(
        realTable.menus.map((menu) => menu.id),
        ['file', 'edit', 'view', 'deck', 'cards', 'tools', 'window', 'help'],
    );
    const windowMenu = realTable.menus.find((menu) => menu.id === 'window');
    const rows = windowMenu.entries.filter((entry) => entry.kind === 'command');
    rows.forEach((row) => assert.ok(row.id && row.labelKey && row.action, row.id));
    assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
    const tabs = rows.filter((row) => row.action === 'showTab').map((row) => row.tab);
    assert.deepEqual(tabs, ['cards', 'items', 'weights', 'art', 'effects', 'sandbox', 'play']);
    const rules = rows.find((row) => row.id === 'menu-window-content');
    assert.equal(rules.action, 'viewOrTab');
    assert.deepEqual([rules.view, rules.tab], ['gameRules', 'content']);
    const tools = realTable.menus.find((menu) => menu.id === 'tools');
    const nested = tools.entries.filter((entry) => entry.kind === 'menu').map((entry) => entry.id);
    assert.deepEqual(nested, ['menu-tools-git', 'menu-tools-test']);
});

test('File holds Advanced settings then Check for updates, under the projects entries', () =>
{
    const file = realTable.menus.find((menu) => menu.id === 'file');
    const ids = file.entries.map((entry) => entry.id).filter(Boolean);
    assert.ok(ids.indexOf('menu-advanced-settings') > ids.indexOf('menu-import-export'));
    assert.equal(ids.indexOf('desktop-check-update'), ids.indexOf('menu-advanced-settings') + 1);
});

test('every in-page submenu kept out of the native menu has a native command', () =>
{
    const template = Native.BuildTemplate({
        table: realTable,
        areas: Native.ReadStudioText(textDir),
        state: {
            version: '0.7.5.393',
            channel: 'dev',
            channels: desktopConfig.channels,
            mode: 'workspace',
            modes: desktopConfig.desktop.modes,
        },
        nativeConfig: desktopConfig.desktop.nativeMenu,
    });
    const ids = new Set(Native.CommandIds(template));
    const entries = realTable.menus.flatMap((menu) => menu.entries);
    const hidden = entries.filter((entry) => entry.kind === 'submenu' && entry.native === false);
    const hosts = entries.filter((entry) => entry.action === 'hostInDialog');
    hidden.forEach((entry) =>
    {
        const panel = panelMarkupOf(entry);
        const host = hosts.find((candidate) => candidate.moveIds.some((id) => panel.includes(id)));
        assert.ok(host, `${entry.buttonId} has a dialog command`);
        assert.ok(ids.has(host.id), `${host.id} is in the native menu`);
    });
});

test('the desktop shell disables the duplicate Electron native menu bar by default', () =>
{
    assert.equal(desktopConfig.desktop.nativeMenu.enabled, false);
    assert.equal(desktopConfig.desktop.nativeMenu.showDefault, false);
    const mainSrc = readFileSync(new URL('../desktop/studio/main.js', import.meta.url), 'utf8');
    assert.match(mainSrc, /UsesNativeMenu\(\)/);
    assert.match(mainSrc, /autoHideMenuBar:\s*!UsesNativeMenu\(\)/);
    assert.match(mainSrc, /window\.setMenuBarVisibility\(false\)/);
    assert.match(mainSrc, /window\.removeMenu\(\)/);
});

// The ids inside a submenu's panel, read from the page markup.
function panelMarkupOf(entry)
{
    const html = readFileSync(new URL('../tools/score-studio/index.html', import.meta.url), 'utf8');
    const start = html.indexOf(`id="${entry.buttonId}"`);
    const end = html.indexOf('</div>', html.indexOf('</div>', start) + 1);
    return html.slice(start, end);
}
