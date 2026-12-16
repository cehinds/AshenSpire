import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import fixture from './fixtures/player-hud-attachment.json' with { type: 'json' };
import { uiConfig } from '../src/config/generated/ui.js';
import { playerPlacementRules as rules } from '../src/content/generated/playerPlacementRules.js';
import { PlayerHudBeside, targetBodyHudPlacement } from '../src/ui/models/TargetHudModel.js';
import { PlayerRootHudLeft } from '../src/ui/models/PlayerFramePlacement.js';

for (const row of fixture.cases)
{
    test(row.title, () => assert.deepEqual(PlayerHudBeside(row.options), row.expected));
}

function overheadHarness(fieldRect = fixture.integration.field)
{
    const spec = fixture.integration;
    const values = new Map();
    const calls = [];
    const sprite = {};
    let size;
    const rack = {
        getBoundingClientRect: () => size,
        querySelector: () => ({ getBoundingClientRect: () => ({ height: spec.intentHeight }) }),
    };
    const frame = {
        dataset: {},
        classList: { contains: name => name === rules.playerSide },
        getBoundingClientRect: () => spec.frame,
        querySelector: selector => selector === spec.spriteSelector ? sprite
            : selector === spec.leadingSelector ? {} : rack,
        style: {
            getPropertyValue: name => values.get(name),
            setProperty: (name, value) => values.set(name, value),
        },
    };
    const [width, height] = spec.canvasNative;
    const canvas = { width, height, getBoundingClientRect: () => spec.canvas };
    const stage = {
        hudHead: { canvas, y: spec.headY },
        hudKeepout: { canvas, ...spec.keepout },
        restArt: { canvas, receipt: { root: spec.root } },
    };
    const field = {
        dataset: {},
        clientWidth: spec.clientWidth,
        clientHeight: spec.clientHeight,
        querySelectorAll: () => [frame],
        getBoundingClientRect: () => fieldRect,
        closest: () => ({}),
    };
    const sourcePath = fileURLToPath(new URL(spec.sourcePath, import.meta.url));
    const source = readFileSync(sourcePath, spec.encoding);
    const start = source.indexOf(spec.start);
    const end = source.indexOf(spec.end, start);
    const place = runInNewContext(source.slice(start, end) + spec.returnExpression, {
        field,
        uiConfig,
        placementRules: rules,
        fieldSizeKey: null,
        uiZoom: () => spec.zoom,
        CanvasBox: () => ({ scale: spec.fit }),
        stageFor: () => stage,
        currentSpriteBodyBounds: () => spec.neutralBody,
        currentSpriteArtBounds: () => spec.neutralArt,
        invalidateSpriteRects() {},
        readHitBadges: () => null,
        scheduleArt() {},
        miniHudGroupHeight: () => spec.groupHeight,
        targetBodyHudPlacement,
        PlayerHudBeside: options =>
        {
            calls.push(options);
            return PlayerHudBeside(options);
        },
        PlayerRootHudLeft,
        setVar: (element, name, value) => element.style.setProperty(name, value),
    });
    return { place, values, frame, calls, setSize: next => { size = next; } };
}

test(fixture.integration.title, () =>
{
    const spec = fixture.integration;
    const harness = overheadHarness(spec.narrowField);
    for (const size of spec.rackSizes)
    {
        harness.setSize(size);
        harness.place();
        assert.equal(harness.frame.dataset.hudBeside, spec.aboveValue);
        const left = spec.frame.left
            + parseFloat(harness.values.get(rules.miniHudLeftProperty)) * spec.zoom;
        const top = spec.frame.top
            + parseFloat(harness.values.get(spec.topProperty)) * spec.zoom;
        assert.ok(Math.abs(left + size.width * rules.centerFraction - spec.expectedRootX)
            < fixture.epsilon);
        const call = harness.calls.at(-1);
        assert.ok(call.height >= spec.conservativeHeight && call.height >= size.height);
        assert.equal(call.body.headY, spec.neutralBody.headY);
        const gap = uiConfig.presentation.combatFormationModel.positioning.perspectiveGrid
            .playerMiniHudSpriteGapPx * spec.fit;
        assert.ok(top + size.height <= spec.stableHeadY - gap + fixture.epsilon);
        assert.ok(left >= spec.narrowField.left && left + size.width <= spec.narrowField.right);
    }
});

test(fixture.integration.besideTitle, () =>
{
    const spec = fixture.integration;
    const harness = overheadHarness(spec.field);
    harness.setSize(spec.rackSizes[0]);
    harness.place();
    assert.equal(harness.frame.dataset.hudBeside, spec.besideValue);
    assert.equal(harness.frame.dataset.hudSide, spec.besideSide);
    const left = spec.frame.left
        + parseFloat(harness.values.get(spec.besideLeftProperty)) * spec.zoom;
    const gap = uiConfig.presentation.combatFormationModel.positioning.perspectiveGrid
        .playerHud.gapPx * spec.fit;
    assert.ok(Math.abs(left - (spec.neutralArt.right + gap)) < fixture.epsilon);
});
