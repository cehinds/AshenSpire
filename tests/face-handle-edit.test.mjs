// Hand edits on a card face write the expected fields: insets or x, y, w, h for the text box,
// a size multiplier and offset for a text part, each part's own field for a group, and the
// marquee picks the innermost parts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GetFieldValue, SetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { ThrottledRefresh } from '../tools/score-studio/studio/faceHandles/refreshThrottle.js';
import {
    FitWrites,
    InsetStart,
    RectAfterMove,
    RectAfterResize,
    RectAfterShift,
} from '../src/model/boxHandleEdit.js';
import { MoveSessions, ScaleShift, ScaleSessions } from '../src/model/groupGesture.js';
import { ApplyDrag } from '../src/model/markBoxEdit.js';
import { MarqueePicks } from '../src/model/marqueeSelect.js';
import {
    SelectModes,
    SelectionAfter,
} from '../tools/score-studio/studio/selectionModes.js';
import { SetSnapSettings, SnapSettings } from '../src/model/snapGrid.js';
import {
    NarrowRuleIndex,
    RuleSectionLabels,
    SharedRuleInfo,
} from '../src/model/sharedRule.js';
import {
    GoverningRuleIndex,
    RuleForSections,
} from '../src/ui/components/textParts.js';
import { RulesInForce } from '../src/ui/components/textRules.js';
import { OffsetAfter, ScaleAfter } from '../src/model/textHandleEdit.js';
import FIXTURE from './fixtures/face-handle-edit.json' with { type: 'json' };

function withGrid(run)
{
    const original = SnapSettings();
    SetSnapSettings({
        enabled: true,
        gridCqw: FIXTURE.grid,
    });
    try
    {
        run();
    }
    finally
    {
        SetSnapSettings(original);
    }
}

function applyWrites(fit, now)
{
    const draft = {};
    SetFieldValue(draft, FIXTURE.fitPath, structuredClone(fit));
    FitWrites(fit, InsetStart(fit), FIXTURE.rect, now).forEach(([path, value]) =>
    {
        SetFieldValue(draft, [FIXTURE.fitPath, path].join(FIXTURE.join), value);
    });
    return GetFieldValue(draft, FIXTURE.fitPath);
}

test(FIXTURE.boxMove.title, () => withGrid(() =>
{
    const now = RectAfterMove(FIXTURE.rect, FIXTURE.boxMove.delta, false);
    const written = applyWrites(FIXTURE.fitTo, now);
    assert.deepEqual(written.inset, {
        ...FIXTURE.fitTo.inset,
        ...FIXTURE.boxMove.insetExpected,
    });
}));

test(FIXTURE.boxMove.explicitTitle, () => withGrid(() =>
{
    const now = RectAfterMove(FIXTURE.rect, FIXTURE.boxMove.delta, false);
    const written = applyWrites(FIXTURE.explicit, now);
    for (const [key, value] of Object.entries(FIXTURE.boxMove.explicitExpected))
    {
        assert.ok(Math.abs(written[key] - value) < FIXTURE.tolerance, [key, written[key], value].join(FIXTURE.join));
    }
}));

test(FIXTURE.verticalMove.title, () => withGrid(() =>
{
    const now = RectAfterMove(FIXTURE.rect, FIXTURE.verticalMove.delta, false);
    const written = applyWrites(FIXTURE.fitTo, now);
    const start = FIXTURE.fitTo.inset;
    assert.equal(written.inset.left, start.left);
    assert.equal(written.inset.right, start.right);
    assert.ok(
        Math.abs((written.inset.top - start.top) + (written.inset.bottom - start.bottom))
            < FIXTURE.verticalMove.tolerance,
    );
    assert.ok(
        Math.abs((now.B - now.T) - (FIXTURE.rect.B - FIXTURE.rect.T)) < FIXTURE.verticalMove.tolerance,
    );
}));

test(FIXTURE.boxMove.altTitle, () => withGrid(() =>
{
    const now = RectAfterMove(FIXTURE.rect, FIXTURE.boxMove.delta, true);
    assert.equal(now.L, FIXTURE.boxMove.altLeft);
}));

test(FIXTURE.boxResize.title, () => withGrid(() =>
{
    const now = RectAfterResize(
        FIXTURE.rect,
        FIXTURE.boxResize.handle,
        FIXTURE.boxResize.delta,
        false,
    );
    const written = applyWrites(FIXTURE.fitTo, now);
    assert.deepEqual(written.inset, {
        ...FIXTURE.fitTo.inset,
        ...FIXTURE.boxResize.expected,
    });
}));

test(FIXTURE.boxResize.tooSmallTitle, () => withGrid(() =>
{
    const now = RectAfterResize(
        FIXTURE.rect,
        FIXTURE.boxResize.handle,
        FIXTURE.boxResize.tooSmallDelta,
        false,
    );
    assert.equal(now.R, FIXTURE.rect.R);
    assert.equal(now.L, FIXTURE.rect.L);
}));

test(FIXTURE.partScale.title, () =>
{
    const scale = FIXTURE.partScale;
    assert.equal(ScaleAfter(scale.start, scale.factor, false), scale.snapped);
    assert.equal(ScaleAfter(scale.start, scale.factor, true), scale.free);
    assert.equal(ScaleAfter(scale.start, scale.huge, false), scale.max);
});

test(FIXTURE.partScale.newRuleTitle, () =>
{
    const { section, cardType } = FIXTURE.partScale;
    const textRules = structuredClone(RulesInForce());
    textRules.rules = [];
    assert.equal(GoverningRuleIndex(textRules, section, cardType), -1);
    textRules.rules.push(RuleForSections(textRules, [section], [cardType]));
    textRules.rules[0].sizeScale = ScaleAfter(1, FIXTURE.partScale.factor, false);
    assert.equal(GoverningRuleIndex(textRules, section, cardType), 0);
    assert.equal(textRules.rules[0].sizeScale, FIXTURE.partScale.snapped);
});

test(FIXTURE.groupMove.title, () => withGrid(() =>
{
    const group = FIXTURE.groupMove;
    const markState = { ...group.mark.start };
    const adapter = {
        groupBox: () => markState,
        writeGroup: (values) => Object.assign(markState, values),
    };
    const textRule = {};
    const boxNow = {};
    const sessions = [
        { Move: (delta, options) => ApplyDrag(adapter, FIXTURE.wholeGroup, group.mark.start, delta, options) },
        {
            Move: (delta) =>
            {
                textRule.offsetYCqw = OffsetAfter(0, delta.y, true);
            },
        },
        {
            Move: (delta, options) =>
            {
                const now = RectAfterMove(FIXTURE.rect, delta, options.snapOff);
                Object.assign(boxNow, applyWrites(FIXTURE.fitTo, now).inset);
            },
        },
    ];
    MoveSessions(sessions, group.corner, group.delta, false);
    assert.equal(markState.offsetXCqw, group.mark.expectedX);
    assert.equal(markState.offsetYCqw, group.mark.expectedY);
    assert.equal(textRule.offsetYCqw, group.textOffset);
    assert.equal(boxNow.left, group.boxInset.left);
    assert.equal(boxNow.top, group.boxInset.top);
}));

test(FIXTURE.selection.title, () =>
{
    const { held, picked } = FIXTURE.selection;
    const same = (left, right) => left === right;
    assert.deepEqual(SelectionAfter(held, picked, SelectModes.add, same), FIXTURE.selection.add);
    assert.deepEqual(
        SelectionAfter(held, FIXTURE.selection.picked.slice(0, 1), SelectModes.remove, same),
        FIXTURE.selection.remove,
    );
    assert.deepEqual(
        SelectionAfter(held, picked, SelectModes.replace, same),
        FIXTURE.selection.replace,
    );
});

function candidates()
{
    return Object.entries(FIXTURE.marquee.parts).map(([id, rect]) => ({ id, rect }));
}

function pickedIds(area, mode)
{
    return MarqueePicks(candidates(), area, mode).map((pick) => pick.id);
}

test(FIXTURE.marquee.title, () =>
{
    const marquee = FIXTURE.marquee;
    assert.deepEqual(pickedIds(marquee.touchArea, FIXTURE.modes.touch), marquee.touchExpected);
    assert.deepEqual(pickedIds(marquee.insideArea, FIXTURE.modes.inside), marquee.insideExpected);
    assert.deepEqual(pickedIds(marquee.marginArea, FIXTURE.modes.touch), marquee.marginExpected);
    assert.deepEqual(pickedIds(marquee.emptyArea, FIXTURE.modes.touch), []);
    assert.deepEqual(pickedIds(marquee.partialArea, FIXTURE.modes.inside), marquee.partialInsideExpected);
});

test(FIXTURE.refresh.title, () =>
{
    const refresh = FIXTURE.refresh;
    let now = 0;
    const timers = [];
    const ran = [];
    const request = ThrottledRefresh(
        (section) => ran.push(section),
        refresh.windowMs,
        () => now,
        (callback, wait) => timers.push({ callback, wait }),
    );
    for (let call = 0; call < refresh.calls; call += 1)
    {
        request(refresh.section);
    }
    timers.shift().callback();
    now += refresh.windowMs / refresh.partOfWindow;
    request(refresh.section);
    assert.ok(timers[0].wait > 0 && timers[0].wait < refresh.windowMs);
    timers.shift().callback();
    assert.equal(ran.length, refresh.expectedRuns);
});

test(FIXTURE.groupScale.title, () =>
{
    const scale = FIXTURE.groupScale;
    const shifts = scale.parts.map((part) => ScaleShift(part, scale.anchor, scale.factor));
    assert.deepEqual(shifts, scale.shifts);
    const seen = [];
    const sessions = scale.parts.map(() => ({
        Scale: (factor, options, shift) => seen.push({ factor, shift }),
    }));
    ScaleSessions(sessions, scale.factor, scale.snapOff, shifts);
    assert.deepEqual(seen.map((entry) => entry.shift), scale.shifts);
    assert.ok(seen.every((entry) => entry.factor === scale.factor));
    const moved = RectAfterShift(FIXTURE.rect, shifts[0]);
    assert.equal(moved.L, scale.boxShifted.L);
    assert.equal(moved.T, scale.boxShifted.T);
});

test(FIXTURE.sharedRule.title, () =>
{
    const shared = FIXTURE.sharedRule;
    const textRules = structuredClone(RulesInForce());
    const sharedAt = shared.sharedIndexes.map((index) =>
    {
        textRules.rules = [shared.rules[index]];
        return SharedRuleInfo(textRules, shared.selected[0], shared.cardType, shared.selected)?.index;
    });
    assert.deepEqual(sharedAt, shared.sharedIndexes.map(() => 0));
    textRules.rules = [shared.rules[shared.notSharedIndex]];
    assert.equal(
        SharedRuleInfo(textRules, shared.selected[0], shared.cardType, shared.selected),
        null,
    );
    textRules.rules = shared.rules;
    assert.equal(
        NarrowRuleIndex(textRules, shared.selected[0], shared.cardType),
        shared.narrowIndex,
    );
    assert.deepEqual(RuleSectionLabels(textRules, shared.labelSections), shared.labels);
});
