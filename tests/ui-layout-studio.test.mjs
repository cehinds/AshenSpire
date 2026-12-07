// tests/ui-layout-studio.test.mjs — Milestone 4 verification:
// Three-way synced Visual/Programmatic/JSON UI Layout API, isolated Desktop vs Mobile breakpoints,
// Undo/Redo, JSON-patch validation (ASCII-only & enemy_visibility contracts), and real repo bundle check.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CreateUiLayoutApi,
    UI_ANCHORS,
    UI_BREAKPOINTS,
    ValidateUiLayoutState,
} from '../src/model/uiLayoutApi.js';
import { uiConfig } from '../src/config/generated/ui.js';
import {
    ApplyNodeLayoutOverride,
    ApplyRuntimeScreenLayout,
    ClearNodeLayoutOverride,
} from '../src/ui/uiLayoutRuntime.js';
import { ReadUiLayoutBundle, ValidateUiLayoutPayload } from '../tools/ui-layout-studio-save.mjs';

test('Milestone 4: repo UI layout bundle loads cleanly and passes ValidateUiLayoutState', () =>
{
    assert.ok(UI_BREAKPOINTS.desktop && UI_BREAKPOINTS.mobile && UI_BREAKPOINTS.widescreen && UI_BREAKPOINTS.tablet);
    assert.ok(UI_ANCHORS.includes('top-left') && UI_ANCHORS.includes('center'));
    const bundle = ReadUiLayoutBundle(process.cwd());
    assert.ok(bundle.screens.combat, 'Expected combat screen JSON');
    assert.ok(bundle.components.hud, 'Expected hud component JSON');
    assert.equal(bundle.validation.ok, true, JSON.stringify(bundle.validation.errors));
});

test('Milestone 4: Desktop move/resize/hide keeps Mobile breakpoint 100% intact and stays three-way synced', () =>
{
    const bundle = ReadUiLayoutBundle(process.cwd());
    const uiLayout = CreateUiLayoutApi(bundle);

    const desktopBefore = uiLayout.get('combat', 'hud', { breakpoint: 'desktop' });
    const mobileBefore = uiLayout.get('combat', 'hud', { breakpoint: 'mobile' });

    let syncEvents = 0;
    uiLayout.subscribe(() => { syncEvents += 1; });

    // 1. Visual/Programmatic move + resize + hide on Desktop
    uiLayout.move('combat', 'hud', { x: 40, y: 24, breakpoint: 'desktop' });
    uiLayout.resize('combat', 'hud', { width: 960, height: 72, breakpoint: 'desktop' });
    uiLayout.setVisibility('combat', 'hud', { visible: false, breakpoint: 'desktop' });

    const desktopAfter = uiLayout.get('combat', 'hud', { breakpoint: 'desktop' });
    const mobileAfter = uiLayout.get('combat', 'hud', { breakpoint: 'mobile' });

    assert.equal(desktopAfter.x, 40);
    assert.equal(desktopAfter.y, 24);
    assert.equal(desktopAfter.width, 960);
    assert.equal(desktopAfter.height, 72);
    assert.equal(desktopAfter.visible, false);

    // Mobile MUST be completely untouched!
    assert.deepEqual(mobileAfter, mobileBefore, 'Desktop overrides must never mutate Mobile breakpoint');
    assert.equal(syncEvents, 3, 'All three edits must emit live sync notifications');

    // 2. Edit via JSON-patch / JSON pane and verify Programmatic API + state reflect it
    const state = uiLayout.exportState();
    state.screenLayouts.positioning.breakpoints.desktop.combat.hud.x = 64;
    state.screenLayouts.positioning.breakpoints.desktop.combat.hud.visible = true;
    uiLayout.applyPatch({ op: 'replaceJson', target: 'screenLayouts', value: state.screenLayouts });
    assert.equal(uiLayout.get('combat', 'hud', { breakpoint: 'desktop' }).x, 64);
    assert.equal(uiLayout.get('combat', 'hud', { breakpoint: 'desktop' }).visible, true);

    // 3. Undo / Redo + Reset to Default
    assert.equal(uiLayout.undo(), true);
    assert.equal(uiLayout.get('combat', 'hud', { breakpoint: 'desktop' }).x, 40);
    assert.equal(uiLayout.redo(), true);
    assert.equal(uiLayout.get('combat', 'hud', { breakpoint: 'desktop' }).x, 64);
    uiLayout.resetToDefault();
    assert.equal(uiLayout.get('combat', 'hud', { breakpoint: 'desktop' }).x, desktopBefore.x);
});

test('Milestone 4: ValidateUiLayoutState rejects ASCII violations and enemy_visibility contract violations', () =>
{
    const badAscii = ValidateUiLayoutState({
        screens: { combat: { id: 'combat', description: 'Bad em-dash — here', regions: [] } },
        components: {},
        screenLayouts: {},
    });
    assert.equal(badAscii.ok, false);
    assert.ok(badAscii.errors.some(err => err.includes('non-ASCII')));

    const badVisibility = ValidateUiLayoutState({
        screens: {},
        components: {
            leaker: {
                id: 'leaker',
                viewModel: {
                    bindings: { sp: '$enemy.pools.sp' },
                },
            },
        },
        screenLayouts: {},
    });
    assert.equal(badVisibility.ok, false);
    assert.ok(badVisibility.errors.some(err => err.includes('enemy_visibility.visibleFields')));
});

test('Enhancement: HUD layout tokens (--hud-*) load, edit, validate, diff, and undo cleanly', () =>
{
    const bundle = ReadUiLayoutBundle(process.cwd());
    assert.ok(bundle.hudLayout?.desktop?.tokens, 'desktop HUD layout tokens loaded');
    assert.ok(bundle.hudTokenDefs.length >= 20, 'HUD token catalog populated');

    const api = CreateUiLayoutApi(bundle);
    const before = api.getHudTokens('desktop')['--hud-mini-bar-height'];
    api.setHudToken('desktop', '--hud-mini-bar-height', '14px');
    assert.equal(api.getHudTokens('desktop')['--hud-mini-bar-height'], '14px');
    assert.ok(api.diff().some(d => d.label === 'content/hud-layout/desktop.json'));

    const valid = ValidateUiLayoutPayload(process.cwd(), api.exportState());
    assert.equal(valid.ok, true, `Expected valid HUD token edit, got: ${valid.errors.join('; ')}`);

    api.setHudToken('desktop', '--hud-mini-bar-height', 'not-a-length');
    const invalid = ValidateUiLayoutPayload(process.cwd(), api.exportState());
    assert.equal(invalid.ok, false, 'Invalid HUD token length must be rejected');

    api.undo();
    api.undo();
    assert.equal(api.getHudTokens('desktop')['--hud-mini-bar-height'], before);
});

test(
    'Enhancement: ApplyRuntimeScreenLayout projects full geometry overrides and clears cleanly',
    () =>
{
    const runtimeCfg = uiConfig.presentation.screenLayouts.behavior.runtime;
    const xDesc = runtimeCfg.geometryDescriptors.find(desc => desc.key === 'x');
    const widthDesc = runtimeCfg.geometryDescriptors.find(desc => desc.key === 'width');
    const sampleAnchor = UI_ANCHORS[0];
    const sampleOverride = {
        x: 24,
        y: 40,
        width: 320,
        height: 80,
        zIndex: 50,
        padding: 8,
        anchor: sampleAnchor,
        visible: false,
    };
    const styles = new Map();
    const fakeNode = {
        hidden: false,
        dataset: {},
        getAttribute: name => (
            name === runtimeCfg.componentAttr
                ? 'hud'
                : null
        ),
        style: {
            setProperty: (key, val) => styles.set(key, val),
            removeProperty: key => styles.delete(key),
        },
    };
    const fakeRoot = {
        querySelectorAll: () => [fakeNode],
    };
    const prevDoc = globalThis.document;
    globalThis.document = {
        documentElement: {
            getAttribute: () => runtimeCfg.defaultBreakpoint,
        },
    };
    try
    {
        ApplyRuntimeScreenLayout(runtimeCfg.defaultScreenId, fakeRoot);
        assert.equal(fakeNode.dataset[runtimeCfg.positionDatasetKey], undefined);

        ApplyNodeLayoutOverride(fakeNode, sampleOverride);
        assert.equal(fakeNode.hidden, true);
        assert.equal(
            styles.get(runtimeCfg.positionStyleProp),
            runtimeCfg.absolutePositionValue,
        );
        assert.equal(
            styles.get(xDesc.styleProp),
            `${sampleOverride.x}${xDesc.unit}`,
        );
        assert.equal(
            styles.get(widthDesc.cssVar),
            `${sampleOverride.width}${widthDesc.unit}`,
        );
        assert.equal(
            styles.get(runtimeCfg.anchorCssVar),
            sampleAnchor,
        );

        ClearNodeLayoutOverride(fakeNode);
        assert.equal(fakeNode.hidden, false);
        assert.equal(styles.has(runtimeCfg.positionStyleProp), false);
        assert.equal(styles.has(xDesc.styleProp), false);
        assert.equal(fakeNode.dataset[runtimeCfg.positionDatasetKey], undefined);
    }
    finally
    {
        globalThis.document = prevDoc;
    }
});
