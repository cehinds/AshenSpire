// StudioText reads Score Studio's words from the source studioSettings.json names: studioText
// files by default, word for word as before, or uiStrings rows under a configured prefix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { UiFormTemplate } from '../src/model/strings.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { LookUpPath } from '../src/model/valuePath.js';
import { StudioText, StudioTextAreas } from '../tools/score-studio/studioText.js';

const FIXTURE = readJson('tests/fixtures/score-studio-text-source.json');
const SETTINGS = readJson('tools/score-studio/studio/config/studioSettings.json').text;
const STUDIO_TEXT_SOURCE = 'studioText';

function readJson(path)
{
    return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
}

function studioLeaf(key)
{
    return LookUpPath(StudioTextAreas(), key).value;
}

test('the shipped setting reads studioText, and the words match the studioText files', () =>
{
    const { key, missingKey, tokenKey, tokens } = FIXTURE.studioText;
    assert.equal(SETTINGS.source, STUDIO_TEXT_SOURCE);
    assert.equal(StudioText(key), studioLeaf(key));
    assert.equal(StudioText(key, {}, SETTINGS), studioLeaf(key));
    assert.equal(StudioText(tokenKey, tokens), FillTemplate(studioLeaf(tokenKey), tokens));
    assert.equal(StudioText(missingKey), missingKey);
});

test('the uiStrings source reads the prefixed row, fills tokens and falls back to the key', () =>
{
    const {
        settings,
        key,
        tokenKey,
        tokens,
        missingKey,
    } = FIXTURE.uiStrings;
    const rowId = (studioKey) => `${settings.uiStringsPrefix}${studioKey}`;
    const expected = UiFormTemplate(rowId(key), settings.uiStringsForm);
    assert.ok(expected);
    assert.equal(StudioText(key, {}, settings), expected);
    const tokenTemplate = UiFormTemplate(rowId(tokenKey), settings.uiStringsForm);
    assert.equal(StudioText(tokenKey, tokens, settings), FillTemplate(tokenTemplate, tokens));
    assert.equal(StudioText(missingKey, {}, settings), missingKey);
});

test('a key with no uiStrings row keeps its studioText word, and so does an unknown source', () =>
{
    const { settings, unknownSource, key } = FIXTURE.fallback;
    assert.equal(UiFormTemplate(`${settings.uiStringsPrefix}${key}`, settings.uiStringsForm), '');
    assert.equal(StudioText(key, {}, settings), studioLeaf(key));
    assert.equal(StudioText(key, {}, unknownSource), studioLeaf(key));
});
