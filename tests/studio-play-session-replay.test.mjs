// A replay saved from the live fight carries the actions Keep settled, so playing it back does not
// put them in the undo log again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= {
    pathname: '/',
    search: '',
};
await import('../tools/score-studio/studio/cardEdit.js');
const live = await import('../tools/score-studio/studio/playDebug/liveEditState.js');
const { SessionReplayRecord } = await import(
    '../tools/score-studio/studio/playDebug/sessionReplay.js'
);

const ACTED_AT = 0;
const RECORDING = {
    commands: [],
    checks: [],
};
const DETAILS = {
    name: 'saved',
};
const ACTION = {
    action: 'setHp',
    args: {},
    revert: {},
    at: ACTED_AT,
};

function actionsInUndoLog()
{
    return live.TakeUndoHistory().filter((item) => item.revert !== undefined);
}

test('a replay built from the session carries the kept action', () =>
{
    live.CaptureLiveBaseline();
    live.RecordActed({
        action: ACTION.action,
        args: ACTION.args,
        revert: ACTION.revert,
    });
    live.ForgetActed();
    const record = SessionReplayRecord(DETAILS, RECORDING);
    assert.deepEqual(record.keptActions, [ACTED_AT]);
    assert.equal(record.name, DETAILS.name);
});

test('adopting that replay does not put the kept action back in the undo log', () =>
{
    live.CaptureLiveBaseline();
    live.RecordActed({
        action: ACTION.action,
        args: ACTION.args,
        revert: ACTION.revert,
    });
    live.ForgetActed();
    const record = SessionReplayRecord(DETAILS, RECORDING);

    live.CaptureLiveBaseline();
    live.RecordReplayedAction({ ...ACTION });
    live.AdoptReplay(record, ACTED_AT);
    assert.deepEqual(actionsInUndoLog(), []);
});

test('a replay without the kept action would bring it back (the bug this guards)', () =>
{
    live.CaptureLiveBaseline();
    live.RecordReplayedAction({ ...ACTION });
    live.AdoptReplay({ patches: [] }, ACTED_AT);
    assert.equal(actionsInUndoLog().length, 1);
});
