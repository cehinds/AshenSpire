// The workspace's environment check, appsettings and feedback labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    readFileSync,
    readdirSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import debug from '../tools/score-studio/studio/workspace/config/debug.json' with { type: 'json' };
import labels from '../tools/score-studio/studio/workspace/config/labels.json' with { type: 'json' };
import {
    DetectEnvironment,
    ResolveEnvironment,
} from '../tools/score-studio/studio/workspace/debug/environment.js';
import {
    LoadAppSettings,
    MergeSettings,
    ReadSettingPath,
    SettingsFileNames,
} from '../tools/score-studio/studio/workspace/settings/appSettings.js';

const STUDIO_DIR = fileURLToPath(new URL('../tools/score-studio/', import.meta.url));
const WORKSPACE_DIR = `${STUDIO_DIR}studio/workspace/`;
const SITE = 'https://example.github.io';

function address(url)
{
    const parsed = new URL(url);
    return {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        pathname: parsed.pathname,
        search: parsed.search,
    };
}

function readStudioFile(name)
{
    return JSON.parse(readFileSync(`${STUDIO_DIR}${name}`, 'utf8'));
}

async function resolvedFor(environmentId)
{
    return LoadAppSettings(environmentId, async (name) => readStudioFile(name));
}

const DETECTED = [
    ['http://localhost:4300/tools/score-studio/index.html', 'local'],
    ['http://127.0.0.1:4300/tools/score-studio/', 'local'],
    ['file:///C:/repos/AshenSpire/tools/score-studio/index.html', 'local'],
    [`${SITE}/AshenSpire/dev/score-studio/`, 'dev'],
    [`${SITE}/AshenSpire/test/score-studio/index.html`, 'test'],
    [`${SITE}/AshenSpire/release/score-studio/`, 'release'],
    [`${SITE}/AshenSpire/main/score-studio/`, 'main'],
    [`${SITE}/AshenSpire/score-studio/`, 'dev'],
    [`${SITE}/somewhere/else/`, 'release'],
];

test('the environment comes from the host or the channel folder in the address', () =>
{
    DETECTED.forEach(([url, expected]) =>
    {
        assert.equal(DetectEnvironment(address(url)), expected, url);
    });
});

test('?env= overrides only where the page is local, dev or test', () =>
{
    const asked = (url) => ResolveEnvironment(address(url));
    assert.equal(asked('http://localhost:4300/tools/score-studio/?env=main'), 'main');
    assert.equal(asked(`${SITE}/AshenSpire/dev/score-studio/?env=test`), 'test');
    assert.equal(asked(`${SITE}/AshenSpire/test/score-studio/?env=release`), 'release');
    assert.equal(asked(`${SITE}/AshenSpire/release/score-studio/?env=dev`), 'release');
    assert.equal(asked(`${SITE}/AshenSpire/main/score-studio/?env=local`), 'main');
    assert.equal(asked('http://localhost:4300/tools/score-studio/?env=bogus'), 'local');
});

test('settings merge: objects deep-merge, arrays and values replace', () =>
{
    const base = {
        a: { x: 1, y: 2 },
        list: [1, 2, 3],
        keep: true,
    };
    const merged = MergeSettings(base, {
        a: { y: 9 },
        list: [4],
    });
    assert.deepEqual(merged, {
        a: { x: 1, y: 9 },
        list: [4],
        keep: true,
    });
    assert.deepEqual(base.a, { x: 1, y: 2 });
    assert.equal(ReadSettingPath(merged, 'a.y'), 9);
    assert.equal(ReadSettingPath(merged, 'a.none.deep', 'fallback'), 'fallback');
});

test('an environment with no file gets the base settings', async () =>
{
    const base = readStudioFile(debug.settingsFiles.base);
    const resolved = await LoadAppSettings('nowhere', async (name) =>
    {
        if (name !== debug.settingsFiles.base)
        {
            throw new Error('missing');
        }
        return base;
    });
    assert.deepEqual(resolved, base);
});

test('each environment resolves its own Debug menu, banner and log level', async () =>
{
    const expected = {
        local: { debug: true, banner: false, level: 'info' },
        dev: { debug: true, banner: true, level: 'info' },
        test: { debug: true, banner: true, level: 'info' },
        release: { debug: false, banner: false, level: 'warn' },
        main: { debug: false, banner: false, level: 'warn' },
    };
    for (const environmentId of debug.environment.ids)
    {
        const settings = await resolvedFor(environmentId);
        const want = expected[environmentId];
        assert.equal(settings.debugMenu.visible, want.debug, environmentId);
        assert.equal(settings.banner.enabled, want.banner, environmentId);
        assert.equal(settings.output.logLevel, want.level, environmentId);
        assert.equal(Boolean(settings.banner.text), want.banner, environmentId);
    }
});

test('every environment has its file and every toggle has a default', () =>
{
    const base = readStudioFile(debug.settingsFiles.base);
    debug.environment.ids.forEach((environmentId) =>
    {
        const [, fileName] = SettingsFileNames(environmentId);
        assert.ok(readStudioFile(fileName), fileName);
    });
    debug.toggles.forEach((toggle) =>
    {
        assert.equal(typeof base.debugMenu.toggles[toggle.id].defaultOn, 'boolean', toggle.id);
    });
});

const parts = labels.regions.flatMap((region) => region.parts.map((part) => ({
    region,
    part,
})));

test('every label code is unique and named', () =>
{
    const codes = [
        ...labels.regions.map((region) => region.code),
        ...parts.map(({ part }) => part.code),
    ];
    assert.equal(new Set(codes).size, codes.length);
    [...labels.regions, ...parts.map(({ part }) => part)].forEach((entry) =>
    {
        assert.ok(entry.name, entry.code);
    });
});

const LINE_BREAK = '\n';
const SOURCE_EXTENSIONS =['.js', '.json', '.css', '.html'];

function sourceFiles(directory)
{
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    {
        const full = `${directory}${entry.name}`;
        if (entry.isDirectory())
        {
            return sourceFiles(`${full}/`);
        }
        return SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension))
            ? [full]
            : [];
    });
}

function sourceWords()
{
    const files = [`${STUDIO_DIR}index.html`, ...sourceFiles(WORKSPACE_DIR)];
    return files.map((file) => readFileSync(file, 'utf8')).join(LINE_BREAK);
}

const TOKEN_PATTERN = /[#.]([A-Za-z][\w-]*)/g;
const VALUE_PATTERN = /="([^"]+)"/g;

test('every label selector names ids, classes and values the Studio page holds', () =>
{
    const source = sourceWords();
    const selectors = [
        ...labels.regions.map((region) => region.selector),
        ...parts.map(({ part }) => part.selector),
    ].filter(Boolean);
    assert.ok(selectors.length > 40);
    selectors.forEach((selector) =>
    {
        const withoutValues = selector.replace(VALUE_PATTERN, '');
        const tokens = [...withoutValues.matchAll(TOKEN_PATTERN)].map((match) => match[1]);
        const values = [...selector.matchAll(VALUE_PATTERN)].map((match) => match[1]);
        [...tokens, ...values].forEach((token) =>
        {
            assert.ok(source.includes(token), `${selector}: ${token}`);
        });
    });
});
