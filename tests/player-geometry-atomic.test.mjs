import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { playerPlacementRules as placementRules } from '../src/content/generated/playerPlacementRules.js';
import fixture from './fixtures/player-geometry-atomic.json' with { type: 'json' };

test(fixture.title, () =>
{
    const stage = readFileSync(resolve(fixture.stageFile), fixture.encoding);
    const hud = readFileSync(resolve(fixture.hudFile), fixture.encoding);
    const section = (source, start, end) =>
    {
        const from = source.indexOf(start), to = source.indexOf(end, from);
        assert.ok(from >= fixture.zero && to > from);
        return source.slice(from, to);
    };
    const pending = new Map([
        [fixture.initialRaf, () => {}],
        [fixture.initialLayoutRaf, () => {}],
    ]);
    const cancelled = [];
    let serial = fixture.serial, fitCalls = fixture.zero;
    const listeners = new Map();
    const frame = { dataset: {
        targetHudCellPolygon: JSON.stringify(fixture.oldPolygon),
        cellWidth: fixture.cellWidth,
    } };
    const cells = {
        namespaceURI: fixture.namespace, attrs: new Map(), children: [], isConnected: true,
        getAttribute(key) { return this.attrs.get(key); },
        setAttribute(key, value) { this.attrs.set(key, value); },
        replaceChildren() { this.children = []; },
        append(child) { this.children.push(child); }
    };
    const field = {
        isConnected: true, clientWidth: fixture.fieldBox.width,
        dataset: { layoutEpoch: fixture.epoch }, querySelectorAll: () => [frame],
        addEventListener: (name, handler) => listeners.set(name, handler),
        getBoundingClientRect: () => fixture.fieldBox,
    };
    const requestAnimationFrame = fn => { pending.set(++serial, fn); return serial; };
    const cancelAnimationFrame = id => { cancelled.push(id); pending.delete(id); };
    const scope = {
        field, cells, raf: fixture.initialRaf, disposed: false, enabled: true,
        placedKey: null, drawnCells: null, placeTries: fixture.zero, panels: new Map(),
        rect: () => fixture.fieldBox,
        combat: {
            querySelector: () => null,
            getBoundingClientRect: () => ({ ...fixture.fieldBox,
                bottom: fixture.fieldBox.height, right: fixture.fieldBox.width }),
        },
        config: {
            positioning: { gapPx: fixture.gap },
            behavior: { playerTint: fixture.tint, enemyTint: fixture.tint,
                focusedTintOpacity: fixture.opacity, candidateTintOpacity: fixture.opacity },
        },
        window: { innerWidth: fixture.nativeViewWidth, innerHeight: fixture.nativeViewHeight },
        CanvasBox: () => ({ scale: fixture.fit }),
        frameFor: () => frame,
        entries: new Map([[fixture.id, { role: fixture.role }]]),
        focused: fixture.id, tintIds: () => [fixture.id], place: () => true,
        document: {
            documentElement: { dataset: { formFactor: fixture.formFactor } },
            createElementNS: (_namespace, name) => ({ name, attrs: new Map(),
                   setAttribute(key, value) { this.attrs.set(key, value); } }),
        },
        requestAnimationFrame, cancelAnimationFrame,
        centerTargetOverheads: { placedKey: fixture.placementStatus }, placementRules,
        refresh(force)
        {
            assert.equal(force, true);
            fitCalls++;
            cancelAnimationFrame(fixture.initialLayoutRaf);
            frame.dataset.targetHudCellPolygon = JSON.stringify(fixture.newPolygon);
            field.dataset.layoutEpoch = fixture.newEpoch;
            listeners.get(fixture.event)();
        },
        scheduleForced() { requestAnimationFrame(() => scope.refresh(true)); },
    };
    const binding = section(hud, fixture.listenerStart, fixture.lineEnd);
    const schedulers = section(hud, fixture.scheduleStart, fixture.scheduleEnd);
    const reset = runInNewContext(
        schedulers + section(hud, fixture.geometryStart, fixture.geometryEnd) + binding
            + section(stage, fixture.stageStart, fixture.stageEnd) + fixture.returnBindings,
        scope,
    );
    // Draw initial native marker, retaining the pre-existing queued callbacks.
    reset.geometry();
    assert.equal(cells.children[fixture.zero].attrs.get(fixture.pointsAttribute), fixture.expectedOldPoints);
    scope.raf = fixture.initialRaf;
    pending.set(fixture.initialRaf, () => {});
    reset.reset();
    assert.equal(
        cells.children[fixture.zero].attrs.get(fixture.pointsAttribute),
        fixture.expectedNewPoints, fixture.atomicMessage,
    );
    assert.equal(fitCalls, fixture.one);
    assert.ok(cancelled.includes(fixture.initialLayoutRaf));
    assert.ok(cancelled.includes(fixture.initialRaf));
    assert.equal(pending.size, fixture.zero);
    field.isConnected = false;
    reset.reset();
    assert.equal(fitCalls, fixture.one);
});
