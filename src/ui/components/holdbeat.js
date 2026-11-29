// src/ui/components/holdbeat.js — THE HOLD HAS A BEAT.
//
// THE DEFECT, and it is a measurement rather than a taste. A press-and-hold
// whose only feedback is a fill is a gesture you cannot tell is working the
// moment your hand is on top of the fill. On the event screen the bar is
// 378x44 at 390x844 and a thumb covers a fraction of it, so the fill reads.
// END TURN IS 190.2x50.4 AT y=784.6 OF AN 844 px VIEWPORT — a control about
// the size of the contact patch, in the bottom 60 px, approached from below.
// The hand that presses it is on top of the only thing saying the press was
// received. A hold with no beat is then indistinguishable from a tap that did
// not register: the player presses again, and the thing they were being
// protected from fires twice. THAT IS WORSE THAN NO CONFIRMATION.
//
// (The occlusion sentence is REASONED, not measured. The two rects are real
// numbers from a real render; nobody in this family has watched a thumb.)
//
// WHAT IT DOES. Three quiet ticks during the fill and one arrival at the end,
// as one phrase — the score, the note choices and the levels are written out
// in src/content/sfx.js (`holdTick` / `holdCommit`), and WHERE in the fill
// they land is balance.ui.holdBeat. Nothing about the sound lives here.
//
// HOW IT ATTACHES, AND WHY THIS SHAPE. It listens to the DOM. `armHold`
// already publishes two facts on the held element every frame —
// `data-hold` (idle|holding|done) and `data-hold-progress` — because an
// instrument and a screenshot both needed to read them. So the beat DERIVES
// from the state the control already describes (Law 0 clause 1) and needs no
// call in holdconfirm.js, no argument threaded through, and no edit at any
// call site. Two consequences worth stating plainly:
//
//   * It works on every control that holds, TODAY AND LATER. The event screen
//     is the only caller at this ref; the day "takes a second beat" becomes a
//     characteristic of an action rather than a list of call sites, End Turn
//     and the Smith arrive with a beat and NOBODY EDITS THIS FILE.
//   * The per-action flourish is a data attribute, not a parameter. A control
//     carrying `data-hold-action="endTurn"` composes `holdCommit_endTurn`,
//     which resolves exact -> family -> default in content/sfx.js. With the
//     attribute absent — which is every control at this ref — the family row
//     answers, and that is the correct sound rather than a fallback blip.
//
// THE ABORT IS SILENT ON PURPOSE. Releasing early is the feature and it is the
// COMMON case, so a cue there would be the most-fired sound in the game and it
// would be reporting that nothing happened. The train stopping says it.
//
// WHAT THIS IS NOT. It is not the floor. A muted phone, a silent room and an
// iPhone with the ringer off all get nothing from this file, so the VISIBLE
// beat is still the thing a player must be able to rely on — and on End Turn
// the visible beat is under the thumb. That gap is named in the report and is
// not closed here; sound is the channel that is not occluded by a hand, not
// the channel that is always on.

import { sfx } from '../sfx.js';

const HOLD_ATTRIBUTE = 'data-hold';
const PROGRESS_ATTRIBUTE = 'data-hold-progress';
/** The attributes `armHold` publishes. Named once — a typo here is silence. */
const ATTRS = [
    HOLD_ATTRIBUTE,
    PROGRESS_ATTRIBUTE,
];
const HOLD_STATE = {
    idle: 'idle',
    holding: 'holding',
    done: 'done',
};
const ACTION_SEPARATOR = '_';
const FILL_START = 0;
const FILL_END = 1;

// Copy, and drop anything the validator would have refused: a beat that THROWS mid-hold
// takes the fill's animation frame down with it and breaks the confirm itself.
function readMarks(at)
{
    const fractions = Array.isArray(at)
        ? at
        : [];
    return fractions.filter((fraction) =>
        typeof fraction === 'number' && fraction >= FILL_START && fraction < FILL_END
    );
}

// The phase stays a literal at each call: tools/content-build.mjs reads it to prove the SFX family
// has a composed caller.
function idFor(holdElement, phase)
{
    const action = holdElement.dataset
        ? holdElement.dataset.holdAction
        : null;
    return action
        ? `${phase}${ACTION_SEPARATOR}${action}`
        : phase;
}

// Sound every mark the fill passed since the last frame, in order: a slow frame can cross two,
// and collapsing them would make a stutter sound like progress.
function advance(
    beat,
    holdElement,
    progress,
)
{
    let sounded = beat.cursor.get(holdElement) || 0;
    while (sounded < beat.marks.length && progress >= beat.marks[sounded])
    {
        beat.play(idFor(holdElement, 'holdTick'));
        sounded++;
    }
    beat.cursor.set(holdElement, sounded);
}

// The press sounds at once (not on the first painted frame); the abort is silent on purpose.
function transition(
    beat,
    holdElement,
    { was, now },
)
{
    const wasHolding = was === HOLD_STATE.holding;
    if (now === HOLD_STATE.holding && !wasHolding)
    {
        beat.cursor.set(holdElement, FILL_START);
        advance(
            beat,
            holdElement,
            FILL_START,
        );
    }
    else if (now === HOLD_STATE.done && wasHolding)
    {
        beat.play(idFor(holdElement, 'holdCommit'));
        beat.cursor.set(holdElement, beat.marks.length);
    }
    else if (now === HOLD_STATE.idle && wasHolding)
    {
        beat.cursor.set(holdElement, beat.marks.length);
    }
}

// The DOM has already moved on when the observer runs, so each element's chain of states is
// rebuilt from the records' old values plus its current value.
function holdChains(records)
{
    const chains = new Map();
    for (const record of records)
    {
        if (record.attributeName !== HOLD_ATTRIBUTE)
        {
            continue;
        }
        if (!chains.has(record.target))
        {
            chains.set(record.target, []);
        }
        chains.get(record.target).push(record.oldValue);
    }
    return chains;
}

function replayTransitions(beat, chains)
{
    for (const [holdElement, oldValues] of chains)
    {
        if (!holdElement.dataset)
        {
            continue;
        }
        const states = oldValues.concat([holdElement.dataset.hold]);
        for (let step = 1; step < states.length; step++)
        {
            const change = {
                was: states[step - 1],
                now: states[step],
            };
            transition(
                beat,
                holdElement,
                change,
            );
        }
    }
}

// Progress replays once per target from its CURRENT value, and only while it still holds.
function replayProgress(beat, records)
{
    const moved = new Set();
    for (const record of records)
    {
        if (record.attributeName === PROGRESS_ATTRIBUTE)
        {
            moved.add(record.target);
        }
    }
    for (const holdElement of moved)
    {
        if (!holdElement.dataset || holdElement.dataset.hold !== HOLD_STATE.holding)
        {
            continue;
        }
        const progress = Number(holdElement.dataset.holdProgress);
        if (Number.isFinite(progress))
        {
            advance(
                beat,
                holdElement,
                progress,
            );
        }
    }
}

/**
 * InstallHoldBeat({ root, at, play }) -> uninstall()
 *
 * `at` is balance.ui.holdBeat.at — fractions of the fill, ascending, 1.0
 * excluded (the arrival is `holdCommit`, not a tick). An empty or missing list
 * means no ticks and a commit that still lands.
 */
export function InstallHoldBeat({
    root = document,
    at = [],
    play = (id) => sfx.play(id),
} = {})
{
    // Per-element cursor: how many marks this hold has sounded (a WeakMap forgets old screens).
    const beat = {
        marks: readMarks(at),
        cursor: new WeakMap(),
        play,
    };
    const observer = new MutationObserver((records) =>
    {
        replayTransitions(beat, holdChains(records));
        replayProgress(beat, records);
    });
    const target = root.body || root;
    observer.observe(target, {
        subtree: true,
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ATTRS,
    });
    return function uninstall()
    {
        observer.disconnect();
    };
}
