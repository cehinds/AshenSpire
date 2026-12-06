// Usage: node tests/score-studio-playtest-journal.browser.mjs
// Real browser check that the live-edit journal belongs to one fight. Keep never changes the
// records a rewind puts back before an edit: a card played, then edited and kept, replays with the
// damage it had. A new fight starts a new journal: edits made in the old fight do not replay again.
import assert from 'node:assert/strict';
import {
    DismissFlyout,
    EngineFight,
    GameFrame,
    HandCards,
    HandTexts,
    LaunchStudio,
    OpenPlaytest,
    Pause,
    PlayCard,
    RunDebugActionInStudio,
    WaitForCommands,
    WaitForReplayIdle,
} from './helpers/studio-playtest-driver.mjs';

const STEP_BACK = '[aria-label="Step back"]';
const AMOUNT_BUTTON = '.effect-row[data-effect="0"] button';
const AMOUNT_BUTTON_INDEX = 1;
const PICKER_INPUT = '.value-picker input';
const PLAYED_INDEX = 2;
const LEAD_COMMANDS = 5;
const BIG_DAMAGE = '40';
const FIRST_DAMAGE = '10';
const LAST_DAMAGE = '12';
const NUMBER = /(\d+) damage/;
const HAND_CARD = '.card[data-instance-id]';
const PATCHED_HP = 3;
const DAMAGE_POLLS = 20;
const DAMAGE_POLL_MS = 500;
const HP_PATH = 'e1.hp';
const ORIGINAL_HP = 36;
const EDITED_HP = 30;
const REPLAY_COMMANDS = 3;
const freshStepsLeft = 50;
const PASS_MESSAGE = 'PASS the journal belongs to one fight and Keep leaves the replay baseline.';

async function editDamage(page, cardId, value)
{
    await page.evaluate(async (id) =>
    {
        const gallery = await import(
            '/tools/score-studio/studio/workspace/gallery/galleryActions.js'
        );
        gallery.SelectEntry({
            kind: 'card',
            id,
        });
    }, cardId);
    await Pause();
    await page.locator('.edge-tab', { hasText: 'Properties' }).first().click();
    await Pause();
    await page.locator(AMOUNT_BUTTON).nth(AMOUNT_BUTTON_INDEX).click();
    await page.locator(PICKER_INPUT).fill(value);
    await page.keyboard.press('Enter');
    await Pause();
    await DismissFlyout(page);
}

async function keepWithoutWriting(page)
{
    return page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/studioState.js');
        const actions = await import('/tools/score-studio/studio/playDebug/liveEditActions.js');
        state.StudioUi.projectSession.Save = async () => ({ result: 'unchanged' });
        return actions.KeepLiveChanges();
    });
}

async function stepBack(page)
{
    await page.locator(STEP_BACK).click();
    await WaitForReplayIdle(page);
}

async function assertKeepKeepsReplayBaseline(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const [, , played] = await HandCards(page);
    for (let count = 1; count <= LEAD_COMMANDS; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
    await PlayCard(page);
    await WaitForCommands(page, LEAD_COMMANDS + 1);
    const hpAfterPlay = (await EngineFight(page)).enemyHp;
    await editDamage(page, played.id, BIG_DAMAGE);
    assert.equal(await keepWithoutWriting(page), true, 'Keep finished');
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, LEAD_COMMANDS + 2);
    await stepBack(page);
    assert.equal(
        (await EngineFight(page)).enemyHp,
        hpAfterPlay,
        'the play replays with its old damage',
    );
    assert.deepEqual(errors, []);
    await page.close();
}

async function startNewFight(page)
{
    await page.evaluate(async () =>
    {
        const view = await import('/tools/score-studio/studio/playView.js');
        await view.StartPlayFight({ skipGuard: true });
    });
    await page.waitForFunction(
        (selector) =>
            document.getElementById('play-game-frame')
                ?.contentDocument?.querySelector(selector),
        HAND_CARD,
        { timeout: 60000 },
    );
    await Pause(1500);
}

async function damageShown(page, cardId)
{
    const cards = await HandCards(page);
    const index = cards.findIndex((card) => card.id === cardId);
    assert.ok(index >= 0, 'the edited card is in the new hand');
    return Number(NUMBER.exec((await HandTexts(page))[index])[1]);
}

// The carried edit reaches the new fight a moment after its hand shows, so wait for it.
async function waitForDamage(page, cardId, wanted)
{
    for (let attempt = 0; attempt < DAMAGE_POLLS; attempt += 1)
    {
        const shown = await damageShown(page, cardId).catch(() => null);
        if (shown === wanted)
        {
            return;
        }
        await Pause(DAMAGE_POLL_MS);
    }
    assert.equal(await damageShown(page, cardId), wanted, 'the new fight opens with the last edit');
}

async function assertNewFightStartsNewJournal(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const cardId = (await HandCards(page))[PLAYED_INDEX].id;
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    await editDamage(page, cardId, FIRST_DAMAGE);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 2);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 3);
    await editDamage(page, cardId, LAST_DAMAGE);
    const expected = await damageShown(page, cardId);
    await startNewFight(page);
    await waitForDamage(page, cardId, expected);
    for (let count = 1; count <= 3; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
    await stepBack(page);
    assert.equal(await damageShown(page, cardId), expected, 'the last edit still holds');
    assert.deepEqual(errors, []);
    await page.close();
}

// A replay with an HP edit after its first command, loaded and played: the edit is in the
// journal, so Step back keeps it and a new save carries it.
async function assertLoadedReplayKeepsItsEdits(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    for (let count = 1; count <= REPLAY_COMMANDS; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
    await page.evaluate(async (options) =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const recorder = await import(base + 'replayRecorder.js');
        const player = await import(base + 'replayPlayer.js');
        const record = {
            ...recorder.CurrentRecording(),
            patches: [
                {
                    at: 1,
                    changes: [
                        {
                            kind: 'live',
                            path: 'e1.hp',
                            value: options.hp,
                        },
                    ],
                },
            ],
        };
        window.loadedDone = false;
        player.PlayReplay(record, options.count, {
            onDone: () =>
            {
                window.loadedDone = true;
            },
        });
    }, {
        hp: PATCHED_HP,
        count: REPLAY_COMMANDS,
    });
    await page.waitForFunction(() => window.loadedDone, null, { timeout: 90000 });
    await WaitForReplayIdle(page);
    await Pause(1500);
    await stepBack(page);
    assert.equal((await EngineFight(page)).enemyHp, PATCHED_HP, 'the edit still applies');
    const saved = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return state.LiveJournal().length;
    });
    assert.equal(saved, 1, 'a save would carry the edit');
    assert.deepEqual(errors, []);
    await page.close();
}

// Fight A: commands, a step back, an edit and Keep. Fight B starts with none of it.
async function assertNewFightIsFresh(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const cardId = (await HandCards(page))[PLAYED_INDEX].id;
    for (let count = 1; count <= 2; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
    await stepBack(page);
    await editDamage(page, cardId, BIG_DAMAGE);
    assert.equal(await keepWithoutWriting(page), true, 'Keep finished');
    await startNewFight(page);
    const fresh = await page.evaluate(async () =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const state = await import(base + 'liveEditState.js');
        const recorder = await import(base + 'replayRecorder.js');
        const rewind = await import(base + 'playRewind.js');
        return {
            journal: state.LiveJournal().length,
            keptAt: state.KeptAt(),
            commands: recorder.RecordedCount(),
            stepsLeft: rewind.StepsBackLeft(),
        };
    });
    assert.deepEqual(fresh, {
        journal: 0,
        keptAt: 0,
        commands: 0,
        stepsLeft: freshStepsLeft,
    });
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    assert.equal(
        await page.locator(STEP_BACK).isEnabled(),
        true,
        'Step back is on in the new fight',
    );
    assert.deepEqual(errors, []);
    await page.close();
}

// A replay saved after a card edit carries the card as the fight began it, so loading it into a
// game that already holds the edit still plays the commands before the edit with the old damage.
async function assertSavedReplayCarriesBaseline(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const [, , played] = await HandCards(page);
    await PlayCard(page);
    await WaitForCommands(page, 1);
    const hpAfterPlay = (await EngineFight(page)).enemyHp;
    await editDamage(page, played.id, BIG_DAMAGE);
    assert.equal(await keepWithoutWriting(page), true, 'Keep finished');
    await page.evaluate(async () =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const recorder = await import(base + 'replayRecorder.js');
        const stream = await import(base + 'replayStream.js');
        const state = await import(base + 'liveEditState.js');
        const model = await import(base + 'liveEditModel.js');
        const player = await import(base + 'replayPlayer.js');
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const journal = state.LiveJournal();
        const baselines = model.BaselinesOf(
            journal,
            protocol.patch.kinds.record,
            state.BaselineValueOf,
        );
        const record = stream.ReplayRecordOf(
            { name: 'saved' },
            recorder.CurrentRecording(),
            journal,
            baselines,
        );
        const lead = model.LeadPatches(
            record.patches,
            0,
            protocol.patch.kinds,
            model.BaselineLookup(record.baselines),
        );
        const original = state.BaselineValueOf(lead[0]?.record, lead[0]?.id);
        window.leadHoldsOriginal = lead.length === 1
            && JSON.stringify(lead[0].value) === JSON.stringify(original);
        window.carriedOriginal = JSON.stringify(original);
        window.baselineDone = false;
        player.PlayReplay(record, record.commands.length, {
            onDone: () =>
            {
                window.baselineDone = true;
            },
        });
    });
    await page.waitForFunction(() => window.baselineDone, null, { timeout: 90000 });
    await WaitForReplayIdle(page);
    await Pause(1500);
    assert.equal(
        (await EngineFight(page)).enemyHp,
        hpAfterPlay,
        'the play before the edit used the old damage',
    );
    assert.equal(
        await page.evaluate(() => window.leadHoldsOriginal),
        true,
        'the replay starts from the card as the fight began it',
    );
    const adopted = await page.evaluate(async () =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const state = await import(base + 'liveEditState.js');
        const model = await import(base + 'liveEditModel.js');
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const [saved] = model.BaselinesOf(
            state.LiveJournal(),
            protocol.patch.kinds.record,
            state.BaselineValueOf,
        );
        return JSON.stringify(saved?.value);
    });
    const carried = await page.evaluate(() => window.carriedOriginal);
    assert.equal(
        adopted,
        carried,
        'a loaded replay keeps its own fight-start record for a step back and a save',
    );
    assert.deepEqual(errors, []);
    await page.close();
}

// A replay loaded up to a point before the edit has no edit in its journal, yet saving it again
// must still carry the card as the first fight began it.
async function assertShortenedReplayKeepsBaselines(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const [, , played] = await HandCards(page);
    await PlayCard(page);
    await WaitForCommands(page, 1);
    const hpAfterPlay = (await EngineFight(page)).enemyHp;
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 2);
    await editDamage(page, played.id, BIG_DAMAGE);
    assert.equal(await keepWithoutWriting(page), true, 'Keep finished');
    await page.evaluate(async () =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const recorder = await import(base + 'replayRecorder.js');
        const stream = await import(base + 'replayStream.js');
        const state = await import(base + 'liveEditState.js');
        const player = await import(base + 'replayPlayer.js');
        const baselines = state.SessionBaselines();
        window.firstBaselines = JSON.stringify(baselines);
        // A replay shortened before the edit: its journal no longer names the card, its baselines
        // do.
        const record = stream.ReplayRecordOf(
            { name: 'saved' },
            recorder.CurrentRecording(),
            [],
            baselines,
        );
        // The game here already holds the original, so what is checked is what playback sends it.
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        // The frame reloads for a replay, so each load's window is wrapped as it appears.
        const frame = document.getElementById('play-game-frame');
        window.sentReplay = null;
        frame.addEventListener('load', () =>
        {
            const gameWindow = frame.contentWindow;
            const original = gameWindow.postMessage;
            gameWindow.postMessage = (message, ...rest) =>
            {
                if (message?.kind === protocol.watch.toGame.replay)
                {
                    window.sentReplay = message.payload;
                }
                return original.call(gameWindow, message, ...rest);
            };
        });
        // The carried records go to the reloading game through the tab's session storage.
        window.storedBaselines = null;
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value)
        {
            if (key === protocol.watch.replay.baselinesKey)
            {
                window.storedBaselines = value;
            }
            return setItem.call(this, key, value);
        };
        window.shortDone = false;
        player.PlayReplay(record, 1, {
            onDone: () =>
            {
                window.shortDone = true;
            },
        });
    });
    await page.waitForFunction(() => window.shortDone, null, { timeout: 90000 });
    await WaitForReplayIdle(page);
    await Pause(1500);
    assert.equal(
        (await EngineFight(page)).enemyHp,
        hpAfterPlay,
        'the card plays for its original damage in the shortened replay',
    );
    const lead = JSON.parse(await page.evaluate(() => window.storedBaselines ?? '[]'));
    const carriedCard = JSON.parse(await page.evaluate(() => window.firstBaselines))[0];
    assert.deepEqual(
        lead.map((change) => [change.record, change.id, JSON.stringify(change.value)]),
        [[carriedCard.record, carriedCard.id, JSON.stringify(carriedCard.value)]],
        'the game is given the carried card to install though no journal entry names it',
    );
    const second = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return {
            journal: state.LiveJournal().length,
            baselines: JSON.stringify(state.SessionBaselines()),
        };
    });
    assert.equal(second.journal, 0, 'the shortened replay holds no edit');
    assert.equal(
        second.baselines,
        await page.evaluate(() => window.firstBaselines),
        'saving again keeps the card as the first fight began it',
    );
    assert.notEqual(second.baselines, '[]');
    assert.deepEqual(errors, []);
    await page.close();
}

// A set HP kept in the journal remembers what it replaced, so after a rewind past a Revert all the
// mark still restores the value from before the edit.
async function assertRewoundMarkKeepsItsBefore(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    const gameHp = (await EngineFight(page)).enemyHp;
    await page.evaluate(async ({ path, before, value }) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.SetLiveValue(path, value, before);
    }, {
        path: HP_PATH,
        before: gameHp,
        value: EDITED_HP,
    });
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 2);
    await page.evaluate(async () =>
    {
        const actions = await import('/tools/score-studio/studio/playDebug/liveEditActions.js');
        actions.RevertLiveChanges();
    });
    await stepBack(page);
    const mark = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return state.LiveChanges().live[0];
    });
    assert.deepEqual(
        [mark?.before, mark?.value],
        [gameHp, EDITED_HP],
        'Revert all would restore the original',
    );
    assert.deepEqual(errors, []);
    await page.close();
}

// A restart carries the pending edits into the new fight at command 0, not at the old fight's
// count.
async function assertRestartCarriesEditsAtZero(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const cardId = (await HandCards(page))[PLAYED_INDEX].id;
    for (let count = 1; count <= REPLAY_COMMANDS; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
    await editDamage(page, cardId, BIG_DAMAGE);
    const edited = await damageShown(page, cardId);
    await startNewFight(page);
    await waitForDamage(page, cardId, edited);
    const carried = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return state.LiveJournal().map((entry) => entry.at);
    });
    assert.ok(carried.length > 0, 'the edit was carried into the new fight');
    assert.ok(carried.every((at) => at === 0), 'every carried entry is at command 0');
    assert.equal(await damageShown(page, cardId), edited, 'the new fight uses the carried value');
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    await stepBack(page);
    assert.equal(await damageShown(page, cardId), edited, 'a rewind to command 0 keeps it');
    assert.deepEqual(errors, []);
    await page.close();
}

// Adopting a replay keeps the edits open before the load (a field edited before loading is still
// open, not written by Keep), and a replay's own edits show as changes beside them.
async function assertAdoptedReplayRebuildsMarks(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const result = await page.evaluate(async (def) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.MarkReplayLoad();
        state.SetDefValue(def.registry, def.id, def.path, def.edited, def.original);
        state.AdoptReplay({ patches: [] }, 0);
        const afterEmpty = state.LiveChanges().defs.length;
        const carried = {
            at: 0,
            changes: [{
                kind: 'def',
                registry: def.registry,
                id: def.id,
                path: def.path,
                value: def.edited,
                before: def.original,
            }],
        };
        state.AdoptReplay({ patches: [carried] }, 0);
        const marks = state.LiveChanges().defs;
        return {
            afterEmpty,
            marks: marks.map((mark) => [mark.before, mark.value]),
        };
    }, {
        registry: 'enemies',
        id: 'test-boss',
        path: 'threshold',
        original: 60,
        edited: 30,
    });
    assert.equal(result.afterEmpty, 1, 'the earlier open edit stays open, as a record edit does');
    assert.deepEqual(result.marks, [[60, 30]], 'the edit the replay carries is marked');
    assert.deepEqual(errors, []);
    await page.close();
}

// The journal holds only what the game confirmed: no entry when an edit is sent, one entry per
// answer with the changes that applied, in the order the game applied them.
const BLOCK_PATH = 'e1.block';
const FIRST_VALUE = 30;
const SECOND_VALUE = 20;

// Runs the steps in the Studio page with the game's apply messages held back, so each answer is
// one this test sends; "answer" posts a result as the game would.
async function inHeldPage(page, steps)
{
    return page.evaluate(async (source) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const gameWindow = document.getElementById('play-game-frame').contentWindow;
        const original = gameWindow.postMessage;
        gameWindow.postMessage = (
            message,
            ...rest
        ) => (message?.kind === protocol.patch.toGame.apply
            ? undefined
            : original.call(gameWindow, message, ...rest));
        const answer = (payload) => window.dispatchEvent(new MessageEvent('message', {
            data: {
                channel: protocol.channel,
                version: protocol.version,
                kind: protocol.patch.toStudio.result,
                payload,
            },
            source: gameWindow,
            origin: location.origin,
        }));
        try
        {
            return await new Function(
                'state',
                'protocol',
                'answer',
                `return (async () => { ${source} })()`,
            )(
                state,
                protocol,
                answer,
            );
        }
        finally
        {
            gameWindow.postMessage = original;
        }
    }, steps);
}

async function assertJournalHoldsOnlyConfirmedEdits(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    const result = await inHeldPage(
        page,
        `
        const pendingBefore = state.PendingApplyIds().length;
        state.SetLiveValue('${HP_PATH}', ${FIRST_VALUE}, ${ORIGINAL_HP});
        const [first] = state.PendingApplyIds();
        const sentOnly = state.LiveJournal().length;
        answer({ requestId: first, at: 1, sequence: 1, failed: [
            { id: '${HP_PATH}', index: 0, reason: protocol.patch.reasons.timeout },
        ] });
        const afterTimeout = state.LiveJournal().length;
        state.SetLiveValue('${HP_PATH}', ${SECOND_VALUE}, ${ORIGINAL_HP});
        const [replaced] = state.PendingApplyIds();
        answer({ requestId: replaced, at: 1, sequence: 2, failed: [
            { id: '${HP_PATH}', index: 0, reason: protocol.patch.reasons.replaced },
        ] });
        const afterReplaced = state.LiveJournal().length;
        state.SetLiveValue('${HP_PATH}', ${FIRST_VALUE}, ${ORIGINAL_HP});
        state.SetLiveValue('${HP_PATH}', ${SECOND_VALUE}, ${ORIGINAL_HP});
        const [late, early] = state.PendingApplyIds();
        answer({ requestId: early, at: 1, sequence: 1, failed: [] });
        answer({ requestId: late, at: 2, sequence: 2, failed: [] });
        const ordered = state.LiveJournal().map((entry) => [entry.at, entry.changes[0].value]);
        const journaled = state.LiveJournal().length;
        state.SendUndo({ kind: 'live', path: '${BLOCK_PATH}', value: 5, before: 0 });
        const restore = state.PendingApplyIds().at(-1);
        answer({ requestId: restore, at: 2, sequence: 3, failed: [
            { id: '${BLOCK_PATH}', index: 0, reason: protocol.patch.reasons.unknownField },
        ] });
        const partial = state.LiveJournal().length - journaled;
        return { pendingBefore, sentOnly, afterTimeout, afterReplaced, ordered, partial };
    `,
    );
    assert.equal(result.pendingBefore, 0);
    assert.equal(result.sentOnly, 0, 'a sent edit is not journaled until the game confirms it');
    assert.equal(result.afterTimeout, 0, 'a timed-out edit is not in the journal');
    assert.equal(result.afterReplaced, 0, 'a replaced answer leaves the journal as the fight is');
    assert.deepEqual(
        result.ordered,
        [[1, SECOND_VALUE], [2, FIRST_VALUE]],
        'the journal is in the order the game applied the edits, so a replay ends at the last one',
    );
    assert.equal(result.partial, 0, 'a change the game refused is not journaled');
    assert.deepEqual(errors, []);
    await page.close();
}

// Loading a replay starts a fight with the replay's own edits: an unkept edit made before the load
// is not sent to it.
async function assertReplayLoadHoldsOpenDefEdits(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const {
        held,
        released,
        stillOpen,
        applyKind,
    } = await page.evaluate(async (def) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const gameWindow = document.getElementById('play-game-frame').contentWindow;
        const original = gameWindow.postMessage;
        const kinds = [];
        gameWindow.postMessage = (message, ...rest) =>
        {
            kinds.push(message?.kind);
            return original.call(gameWindow, message, ...rest);
        };
        state.SetDefValue(def.registry, def.id, def.path, def.edited, def.original);
        kinds.length = 0;
        state.MarkReplayLoad();
        window.dispatchEvent(new MessageEvent('message', {
            data: {
                channel: protocol.channel,
                version: protocol.version,
                kind: protocol.watch.toStudio.fight,
                payload: { seed: 'x' },
            },
            source: gameWindow,
            origin: location.origin,
        }));
        const stillOpen = state.DefValues().length;
        const heldKinds = [...kinds];
        state.ReleaseReplayHold();
        gameWindow.postMessage = original;
        return {
            held: heldKinds,
            released: kinds,
            stillOpen,
            applyKind: protocol.patch.toGame.apply,
        };
    }, {
        registry: 'enemies',
        id: 'test-boss',
        path: 'threshold',
        original: 60,
        edited: 30,
    });
    assert.equal(held.includes(applyKind), false, 'the open edit is not sent to the replay fight');
    assert.equal(stillOpen, 1, 'the open definition edit stays open');
    assert.equal(released.includes(applyKind), true, 'it is sent once the load is given up');
    assert.deepEqual(errors, []);
    await page.close();
}

// A replay saved with no edits, loaded after a card was edited and not kept: the replay plays
// with the card as the fight began it, and the open edit applies once the replay is adopted.
async function assertReplayLoadHoldsOpenCardEdits(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const cardId = (await HandCards(page))[PLAYED_INDEX].id;
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    const original = await damageShown(page, cardId);
    await page.evaluate(async () =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        window.noEditRecord = recorder.CurrentRecording();
    });
    await editDamage(page, cardId, BIG_DAMAGE);
    const edited = await damageShown(page, cardId);
    assert.notEqual(edited, original, 'the open edit changed the card');
    // A content event (Studio redraws, a draft saves) fires all through the replay's playback.
    await page.evaluate(async () =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const player = await import(base + 'replayPlayer.js');
        const state = await import(base + 'liveEditState.js');
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const frame = document.getElementById('play-game-frame');
        window.sentKinds = [];
        frame.addEventListener('load', () =>
        {
            const gameWindow = frame.contentWindow;
            const relay = gameWindow.postMessage;
            gameWindow.postMessage = (message, ...rest) =>
            {
                window.sentKinds.push(message?.kind);
                return relay.call(gameWindow, message, ...rest);
            };
        });
        const events = setInterval(() => state.RecomputeLiveChanges(), 50);
        window.noEditDone = false;
        player.PlayReplay(window.noEditRecord, window.noEditRecord.commands.length, {
            onDone: () =>
            {
                clearInterval(events);
                window.appliedBeforeAdopt = window.sentKinds.includes(protocol.patch.toGame.apply);
                window.noEditDone = true;
            },
        });
    });
    await page.waitForFunction(() => window.noEditDone, null, { timeout: 90000 });
    assert.equal(
        await page.evaluate(() => window.appliedBeforeAdopt),
        false,
        'the game gets no edit while the replay plays',
    );
    await waitForDamage(page, cardId, edited);
    const journaled = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return state.LiveJournal().map((entry) => entry.at);
    });
    assert.deepEqual(
        journaled,
        [1],
        'the open edit applies after the replay, journaled where it did',
    );
    assert.deepEqual(errors, []);
    await page.close();
}

// A load that never reaches a fight must not leave the next ordinary fight treated as a replay's.
async function assertAbandonedLoadLeavesNextFightOrdinary(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const sent = await inHeldPage(
        page,
        `
        const gameWindow = document.getElementById('play-game-frame').contentWindow;
        const kinds = [];
        const relay = gameWindow.postMessage;
        gameWindow.postMessage = (message, ...rest) =>
        {
            kinds.push(message?.kind);
            return relay.call(gameWindow, message, ...rest);
        };
        state.SetDefValue('enemies', 'test-boss', 'threshold', 30, 60);
        state.MarkReplayLoad();
        state.ClearReplayLoad();
        kinds.length = 0;
        window.dispatchEvent(new MessageEvent('message', {
            data: {
                channel: protocol.channel,
                version: protocol.version,
                kind: protocol.watch.toStudio.fight,
                payload: { seed: 'x' },
            },
            source: gameWindow,
            origin: location.origin,
        }));
        return kinds.includes(protocol.patch.toGame.apply);
    `,
    );
    assert.equal(sent, true, 'the open def edit is sent again into the ordinary fight');
    assert.deepEqual(errors, []);
    await page.close();
}

// An edit sent after Keep that the game applies before a kept one still lands first in the
// journal, and only the edit made after Keep is unkept.
async function assertKeptEditKeepsApplyOrder(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    const result = await inHeldPage(
        page,
        `
        state.SetLiveValue('${HP_PATH}', ${FIRST_VALUE}, ${ORIGINAL_HP});
        const [kept] = state.PendingApplyIds();
        state.CaptureLiveBaseline({ keepJournal: true });
        state.SetLiveValue('${HP_PATH}', ${SECOND_VALUE}, ${FIRST_VALUE});
        const [after] = state.PendingApplyIds().filter((id) => id !== kept);
        answer({ requestId: after, at: 1, sequence: 1, failed: [] });
        answer({ requestId: kept, at: 1, sequence: 2, failed: [] });
        const order = state.LiveJournal().map((entry) => entry.changes[0].value);
        state.PrepareRewind(1);
        return { order, marks: state.LiveChanges().live.map((mark) => mark.value) };
    `,
    );
    assert.deepEqual(result.order, [SECOND_VALUE, FIRST_VALUE], 'the journal follows the game');
    assert.deepEqual(result.marks, [SECOND_VALUE], 'only the edit after Keep is still open');
    assert.deepEqual(errors, []);
    await page.close();
}

const SAME_COMMAND = 2;
const LOAD_FIRST_HP = 8;
const LOAD_SECOND_HP = 6;
const LOAD_THIRD_HP = 4;
const DURING_LOAD_HP = 7;
const POLL_MS = 100;

async function waitForJournalLength(page, length)
{
    await page.evaluate(async () =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
    });
    await page.waitForFunction(
        (wanted) => window.liveState.LiveJournal().length === wanted,
        length,
        { timeout: 30000 },
    );
}

function startReplayLoad(page, record)
{
    return page.evaluate(async (call) =>
    {
        const player = await import('/tools/score-studio/studio/playDebug/replayPlayer.js');
        window.frameLoaded = false;
        document.getElementById('play-game-frame').addEventListener('load', () =>
        {
            window.frameLoaded = true;
        }, { once: true });
        window.loadDone = false;
        player.PlayReplay(call.record, call.count, {
            onDone: () =>
            {
                window.loadDone = true;
            },
        });
    }, record);
}

async function healTwice(page)
{
    for (let count = 1; count <= SAME_COMMAND; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
}

// The game numbers every apply in a fight, replayed ones too, so an edit made after a load sorts
// after the replay's own edits at the same command.
async function assertEditAfterLoadSortsLast(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await healTwice(page);
    const record = await page.evaluate(async (call) =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        const edit = (sequence, value) => (
            {
                at: call.at,
                sequence,
                changes: [{
                    kind: 'live',
                    path: call.path,
                    value,
                    before: call.original,
                }],
            }
        );
        return {
            record: {
                ...recorder.CurrentRecording(),
                patches: [edit(1, call.first), edit(2, call.second)],
            },
            count: call.at,
        };
    }, {
        at: SAME_COMMAND,
        path: HP_PATH,
        original: ORIGINAL_HP,
        first: LOAD_FIRST_HP,
        second: LOAD_SECOND_HP,
    });
    await startReplayLoad(page, record);
    await page.waitForFunction(() => window.loadDone, null, { timeout: 90000 });
    await page.evaluate(async (call) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value: LOAD_THIRD_HP,
        before: LOAD_SECOND_HP,
    });
    await waitForJournalLength(page, 3);
    const order = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return state.LiveJournal().map((entry) => entry.changes[0].value);
    });
    assert.deepEqual(
        order,
        [LOAD_FIRST_HP, LOAD_SECOND_HP, LOAD_THIRD_HP],
        'the new edit sorts last',
    );
    assert.equal((await EngineFight(page)).enemyHp, LOAD_THIRD_HP);
    assert.deepEqual(errors, []);
    await page.close();
}

// A fight value set while a replay plays is held, then applied and journaled once it is adopted.
async function assertValueSetDuringLoadSurvives(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await healTwice(page);
    const record = await page.evaluate(async (count) =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        return {
            record: recorder.CurrentRecording(),
            count,
        };
    }, SAME_COMMAND);
    await startReplayLoad(page, record);
    await page.waitForFunction(() => window.frameLoaded, null, { timeout: 90000 });
    await Pause(POLL_MS);
    await page.evaluate(async (call) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value: DURING_LOAD_HP,
        before: ORIGINAL_HP,
    });
    await page.waitForFunction(() => window.loadDone, null, { timeout: 90000 });
    await waitForJournalLength(page, 1);
    assert.equal((await EngineFight(page)).enemyHp, DURING_LOAD_HP, 'the held value applied');
    assert.deepEqual(errors, []);
    await page.close();
}

const REVERT_ALL = '.live-bar button';
const REVERT_ALL_TEXT = 'Revert all';
const GAME_HP = 9;
const REPLAYED_ACTION_HP = 3;
const EDITED_GAME_HP = 6;
const DEF_ORIGINAL = 60;
const DEF_EDITED = 30;

async function revertAll(page)
{
    await page.locator(REVERT_ALL, { hasText: REVERT_ALL_TEXT }).click();
    await Pause(1500);
}

// Revert all undoes what an adopted replay carried, not only what was edited after the load.
// An action the replay ran is in the adopted undo log: Revert all puts its HP back.
async function assertReplayedActionReverts(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await healTwice(page);
    const full = (await EngineFight(page)).enemyHp;
    const record = await page.evaluate(async (call) =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        const recording = recorder.CurrentRecording();
        const setHp = {
            type: 'debugAction',
            action: 'setHp',
            args: {
                targetId: call.enemyId,
                value: call.value,
            },
        };
        return {
            record: {
                ...recording,
                commands: [...recording.commands, setHp],
            },
            count: recording.commands.length + 1,
        };
    }, {
        enemyId: ENEMY_ID,
        value: REPLAYED_ACTION_HP,
    });
    await startReplayLoad(page, record);
    await page.waitForFunction(() => window.loadDone, null, { timeout: 90000 });
    assert.equal((await EngineFight(page)).enemyHp, REPLAYED_ACTION_HP, 'the replay set the HP');
    await revertAll(page);
    assert.equal((await EngineFight(page)).enemyHp, full, 'Revert all undoes the replayed action');
    assert.deepEqual(errors, []);
    await page.close();
}

const ORDER_AT = 1;
const ACTION_SEQUENCE = 2;
const EDIT_SEQUENCE = 3;
const ORDER_ACTION = 'setHp';
const KEPT_AT = 1;
const KEPT_ENTRY = {
    action: 'setHp',
    args: {},
    revert: {},
    at: KEPT_AT,
};

// An action then an edit made at the same command count: Undo takes the edit back first.
async function assertUndoOrderIsApplyOrder(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const order = await page.evaluate(async (call) =>
    {
        const model = await import('/tools/score-studio/studio/playDebug/liveEditModel.js');
        const items = [
            {
                at: call.at,
                sequence: call.editSequence,
                id: 'edit',
            },
            {
                at: call.at,
                sequence: call.actionSequence,
                id: call.action,
                revert: {},
            },
        ];
        return model.InUndoOrder(items).map((item) => item.id);
    }, {
        at: ORDER_AT,
        editSequence: EDIT_SEQUENCE,
        actionSequence: ACTION_SEQUENCE,
        action: ORDER_ACTION,
    });
    assert.deepEqual(order, [ORDER_ACTION, 'edit'], 'the edit applied last is undone first');
    assert.deepEqual(errors, []);
    await page.close();
}

// An action Keep settled does not come back undoable when its replay is adopted.
async function assertKeptActionStaysKept(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const history = await page.evaluate(async (call) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.RecordReplayedAction(call.entry);
        state.AdoptReplay({ patches: [], keptActions: [call.keptAt] }, call.keptAt);
        return state.TakeUndoHistory().length;
    }, {
        entry: KEPT_ENTRY,
        keptAt: KEPT_AT,
    });
    assert.equal(history, 0, 'the kept action is not in the undo history');
    const control = await page.evaluate(async (call) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.RecordReplayedAction(call.entry);
        state.AdoptReplay({ patches: [] }, call.keptAt);
        return state.TakeUndoHistory().length;
    }, {
        entry: KEPT_ENTRY,
        keptAt: KEPT_AT,
    });
    assert.equal(control, 1, 'an action that was not kept is undoable');
    assert.deepEqual(errors, []);
    await page.close();
}

async function assertAdoptedEditsRevert(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await healTwice(page);
    const record = await page.evaluate(async (call) =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        return {
            record: {
                ...recorder.CurrentRecording(),
                patches: [{
                    at: call.at,
                    sequence: 1,
                    changes: [{
                        kind: 'live',
                        path: call.path,
                        value: call.value,
                        before: call.before,
                    }],
                }],
            },
            count: call.at,
        };
    }, {
        at: SAME_COMMAND,
        path: HP_PATH,
        value: EDITED_GAME_HP,
        before: GAME_HP,
    });
    await startReplayLoad(page, record);
    await page.waitForFunction(() => window.loadDone, null, { timeout: 90000 });
    assert.equal((await EngineFight(page)).enemyHp, EDITED_GAME_HP, 'the replay applied its edit');
    await revertAll(page);
    assert.equal((await EngineFight(page)).enemyHp, GAME_HP, 'Revert all undoes the carried edit');
    const defUndo = await page.evaluate(async (def) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.AdoptReplay({
            patches: [{
                at: 0,
                changes: [{
                    kind: 'def',
                    registry: def.registry,
                    id: def.id,
                    path: def.path,
                    value: def.edited,
                    before: def.original,
                }],
            }],
        }, 0);
        return state.TakeUndoHistory().map((entry) => [entry.kind, entry.before, entry.value]);
    }, {
        registry: 'enemies',
        id: 'test-boss',
        path: 'threshold',
        original: DEF_ORIGINAL,
        edited: DEF_EDITED,
    });
    assert.deepEqual(
        defUndo,
        [['def', DEF_ORIGINAL, DEF_EDITED]],
        'a carried def edit is undoable',
    );
    assert.deepEqual(errors, []);
    await page.close();
}

// An edit made before the step a rewind goes back to is still there, and Revert all takes it back.
async function assertRevertAllAfterRewind(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    await page.evaluate(async (call) =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        state.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value: EDITED_GAME_HP,
        before: GAME_HP,
    });
    await waitForJournalLength(page, 1);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, SAME_COMMAND);
    await stepBack(page);
    assert.equal((await EngineFight(page)).enemyHp, EDITED_GAME_HP, 'the edit stays');
    await revertAll(page);
    assert.equal((await EngineFight(page)).enemyHp, GAME_HP, 'Revert all still works');
    assert.deepEqual(errors, []);
    await page.close();
}

const DESTROY_HP = 0;

async function setHpAndWaitForAnswer(page, value, before)
{
    await page.evaluate(async (call) =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        window.liveState.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value,
        before,
    });
    await page.waitForFunction(() => window.liveState.PendingApplyIds().length === 0, null, {
        timeout: 30000,
    });
}

function revertAllInState(page)
{
    return page.evaluate(async () =>
    {
        const actions = await import('/tools/score-studio/studio/playDebug/liveEditActions.js');
        actions.RevertLiveChanges();
    });
}

function openLiveMarks(page)
{
    return page.evaluate(() => window.liveState.LiveChanges().live.map((mark) => mark.value));
}

// A change the game refuses is no mark and no undo: Revert all must not undo what it never did.
async function assertRejectedEditIsNotUndone(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await setHpAndWaitForAnswer(page, DESTROY_HP, full);
    assert.deepEqual(await openLiveMarks(page), [], 'a refused edit leaves no mark');
    await PlayCard(page);
    const damaged = (await EngineFight(page)).enemyHp;
    assert.ok(damaged < full, 'the played card did damage');
    await revertAllInState(page);
    await Pause(1500);
    assert.equal((await EngineFight(page)).enemyHp, damaged, 'Revert all does not heal the damage');
    assert.deepEqual(errors, []);
    await page.close();
}

async function assertRejectedEditAfterSuccessReverts(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await setHpAndWaitForAnswer(page, EDITED_GAME_HP, full);
    await setHpAndWaitForAnswer(page, DESTROY_HP, EDITED_GAME_HP);
    assert.deepEqual(await openLiveMarks(page), [EDITED_GAME_HP], 'the refused edit adds no mark');
    assert.equal((await EngineFight(page)).enemyHp, EDITED_GAME_HP);
    await revertAllInState(page);
    await Pause(1500);
    assert.equal((await EngineFight(page)).enemyHp, full, 'Revert all returns to the original');
    assert.deepEqual(await openLiveMarks(page), [], 'and nothing stays marked');
    assert.deepEqual(errors, []);
    await page.close();
}

// Holds the game's answers (or Studio's edits) in the page so a test chooses when each lands.
function holdMessages(page, { toGame })
{
    return page.evaluate(async (hold) =>
    {
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const gameWindow = document.getElementById('play-game-frame').contentWindow;
        const held = [];
        window.heldMessages = held;
        if (hold.toGame)
        {
            const original = gameWindow.postMessage;
            window.releaseToGame = () =>
                held.splice(0).forEach((args) => original.call(gameWindow, ...args));
            gameWindow.postMessage = (message, ...rest) =>
            {
                if (message?.kind === protocol.patch.toGame.apply)
                {
                    held.push([message, ...rest]);
                    return undefined;
                }
                return original.call(gameWindow, message, ...rest);
            };
            return;
        }
        window.addEventListener('message', (event) =>
        {
            if (event.data?.kind === protocol.patch.toStudio.result)
            {
                held.push(event.data);
                event.stopImmediatePropagation();
            }
        }, true);
        window.releaseToStudio = () =>
            held.splice(0).forEach((data) =>
                window.dispatchEvent(new MessageEvent('message', {
                    data,
                    source: gameWindow,
                    origin: location.origin,
                }))
            );
    }, { toGame });
}

async function assertCancelledEditNeverApplies(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await holdMessages(page, { toGame: true });
    await page.evaluate(async (call) =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        window.liveState.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value: EDITED_GAME_HP,
        before: full,
    });
    assert.equal((await openLiveMarks(page)).length, 1, 'the edit shows while it is on its way');
    await revertAllInState(page);
    assert.deepEqual(await openLiveMarks(page), [], 'the bar is empty after Revert all');
    await page.evaluate(() => window.releaseToGame());
    await page.waitForFunction(() => window.liveState.PendingApplyIds().length === 0, null, {
        timeout: 30000,
    });
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, full, 'the released edit did not apply');
    assert.equal(
        await page.evaluate(() => window.liveState.LiveJournal().length),
        0,
        'the refused edit is not journaled',
    );
    assert.deepEqual(await openLiveMarks(page), []);
    assert.deepEqual(errors, []);
    await page.close();
}

// The apply lands before the cancel reaches the game: its answer comes late, the edit is
// reverted at once, and the journal holds the edit and its revert.
async function assertLateApplyIsRevertedAtOnce(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await holdMessages(page, { toGame: false });
    await page.evaluate(async (call) =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        window.liveState.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value: EDITED_GAME_HP,
        before: full,
    });
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, EDITED_GAME_HP, 'the game applied it');
    await revertAllInState(page);
    await page.evaluate(() => window.releaseToStudio());
    await page.waitForFunction(() => window.liveState.PendingApplyIds().length === 0, null, {
        timeout: 30000,
    });
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, full, 'the late edit was taken back');
    await waitForJournalLength(page, 2);
    assert.deepEqual(await openLiveMarks(page), [], 'nothing stays marked');
    assert.deepEqual(errors, []);
    await page.close();
}

function studioDamage(page, cardId)
{
    return page.evaluate(async (id) =>
    {
        const state = await import('/tools/score-studio/studio/studioState.js');
        return state.state.cards.find((card) => card.id === id).effects[0].amount;
    }, cardId);
}

// Revert all cancels what is on its way, then restores: the card's restoration is a new request
// the cancel never touches, so it still lands once the screen frees up.
async function assertCardRestorationSurvivesCancel(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const cardId = (await HandCards(page))[PLAYED_INDEX].id;
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    const original = await damageShown(page, cardId);
    await editDamage(page, cardId, BIG_DAMAGE);
    const edited = await damageShown(page, cardId);
    assert.notEqual(edited, original, 'the edit applied');
    await holdMessages(page, { toGame: true });
    await revertAllInState(page);
    await page.evaluate(() => window.releaseToGame());
    await waitForDamage(page, cardId, original);
    assert.deepEqual(errors, []);
    await page.close();
}

function setLiveHp(page, value, before)
{
    return page.evaluate(async (call) =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        window.liveState.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value,
        before,
    });
}

function revertingCount(page)
{
    return page.evaluate(() => window.liveState.LiveChanges().reverting);
}

// A revert that has not landed hides nothing: the edit stays marked and a second Revert all sends
// its restore again, until a restore is confirmed in the journal.
async function assertUnlandedRevertKeepsTheEdit(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await setLiveHp(page, EDITED_GAME_HP, full);
    await waitForJournalLength(page, 1);
    await holdMessages(page, { toGame: true });
    await revertAllInState(page);
    assert.equal((await openLiveMarks(page)).length, 1, 'the edit stays marked while it reverts');
    assert.equal(await revertingCount(page), 1, 'and says so');
    await revertAllInState(page);
    assert.equal(
        await page.evaluate(() => window.heldMessages.length),
        2,
        'a second Revert all still has the edit to undo',
    );
    await page.evaluate(() => window.releaseToGame());
    await page.waitForFunction(() => window.liveState.PendingApplyIds().length === 0, null, {
        timeout: 30000,
    });
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, full, 'the restore landed');
    assert.deepEqual(await openLiveMarks(page), [], 'a confirmed restore clears the mark');
    assert.deepEqual(errors, []);
    await page.close();
}

// The restore answers as failed: the edit was never taken back, so it is marked and undoable.
async function assertFailedRevertLeavesTheEditVisible(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await setLiveHp(page, EDITED_GAME_HP, full);
    await waitForJournalLength(page, 1);
    await holdMessages(page, { toGame: true });
    await revertAllInState(page);
    await page.evaluate(async () =>
    {
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        const [message] = window.heldMessages[0];
        window.dispatchEvent(new MessageEvent('message', {
            data: {
                ...message,
                kind: protocol.patch.toStudio.result,
                payload: {
                    requestId: message.payload.requestId,
                    at: 0,
                    sequence: null,
                    applied: 0,
                    befores: [null],
                    failed: [{ id: 'hp', index: 0, reason: protocol.patch.reasons.timeout }],
                },
            },
            source: document.getElementById('play-game-frame').contentWindow,
            origin: location.origin,
        }));
    });
    await page.waitForFunction(() => window.liveState.PendingApplyIds().length === 0, null, {
        timeout: 30000,
    });
    assert.equal((await openLiveMarks(page)).length, 1, 'the failed revert leaves the mark');
    assert.equal(await revertingCount(page), 0, 'nothing is reverting any more');
    assert.deepEqual(errors, []);
    await page.close();
}

// Revert all during a replay load drops the edits held for it, so none is sent after adopt.
async function assertRevertAllClearsHeldEdits(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await holdMessages(page, { toGame: true });
    await page.evaluate(async () =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        window.liveState.MarkReplayLoad();
    });
    await setLiveHp(page, EDITED_GAME_HP, full);
    assert.equal((await openLiveMarks(page)).length, 1, 'the edit is held for the load');
    await revertAllInState(page);
    assert.deepEqual(await openLiveMarks(page), [], 'Revert all clears the held edit');
    await page.evaluate(() => window.liveState.ReleaseReplayHold());
    await Pause(500);
    assert.equal(await page.evaluate(() => window.heldMessages.length), 0, 'nothing is sent');
    assert.equal((await EngineFight(page)).enemyHp, full, 'the game never saw it');
    assert.deepEqual(errors, []);
    await page.close();
}

const DAMAGED_HP = 5;

// A reverted edit stays reverted in a saved replay: the journal carries the link, so after a
// save and load nothing is open and Revert all does not heal the damage that came after.
async function assertRevertSurvivesSaveAndLoad(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await setLiveHp(page, EDITED_GAME_HP, full);
    await waitForJournalLength(page, 1);
    await revertAllInState(page);
    await waitForJournalLength(page, 2);
    assert.equal((await EngineFight(page)).enemyHp, full, 'Revert all restored it');
    await RunDebugActionInStudio(page, 'setHp', {
        targetId: ENEMY_ID,
        value: DAMAGED_HP,
    });
    await Pause(1000);
    const saved = await page.evaluate(() => window.liveState.LiveJournal());
    assert.equal(saved[1].reverts, saved[0].id, 'the restore names the edit it reverts');
    const loadSaved = (patches) =>
        page.evaluate((entries) =>
        {
            window.liveState.AdoptReplay({ patches: entries }, Number.MAX_SAFE_INTEGER);
            return window.liveState.LiveChanges().live.length;
        }, patches);
    assert.equal(await loadSaved(saved), 0, 'after save and load nothing is open');
    await revertAllInState(page);
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, DAMAGED_HP, 'Revert all heals nothing');
    const old = saved.map(({ changes, at, sequence }) => ({ changes, at, sequence }));
    assert.ok(await loadSaved(old) > 0, 'an old save without the links loads as before');
    assert.deepEqual(errors, []);
    await page.close();
}

// A replay that changed a card is shown in Studio too: the editor holds the replay's value as an
// unkept change against the replay's original, so Revert all and Keep can act on it.
async function assertAdoptedCardShowsInStudio(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const cardId = (await HandCards(page))[PLAYED_INDEX].id;
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    const original = await studioDamage(page, cardId);
    const originalShown = await damageShown(page, cardId);
    await editDamage(page, cardId, BIG_DAMAGE);
    const edited = await studioDamage(page, cardId);
    const editedShown = await damageShown(page, cardId);
    await waitForJournalLength(page, 1);
    const record = await page.evaluate(async () =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return {
            record: {
                ...recorder.CurrentRecording(),
                patches: state.LiveJournal(),
                baselines: state.SessionBaselines(),
            },
            count: 1,
        };
    });
    await revertAllInState(page);
    await waitForDamage(page, cardId, originalShown);
    assert.equal(
        await studioDamage(page, cardId),
        original,
        'the editor is back to the original',
    );
    await startReplayLoad(page, record);
    await page.waitForFunction(() => window.loadDone, null, { timeout: 90000 });
    assert.equal(await studioDamage(page, cardId), edited, 'Studio shows what the replay set');
    const changes = await page.evaluate(() =>
        window.liveState.LiveChanges().records.map((change) => change.id)
    );
    assert.deepEqual(changes, [cardId], 'the adopted card is an unkept change');
    await waitForDamage(page, cardId, editedShown);
    await page.evaluate(() => window.liveState.RecomputeLiveChanges());
    assert.equal(
        await page.evaluate(() => window.liveState.PendingApplyIds().length),
        0,
        'nothing is sent back to the game',
    );
    await revertAllInState(page);
    await waitForDamage(page, cardId, originalShown);
    assert.equal(await studioDamage(page, cardId), original, 'Revert all puts the original back');
    assert.deepEqual(errors, []);
    await page.close();
}

// A deferred edit is undone to what the game held when it applied, not what Studio saw when it
// sent the edit.
async function assertUndoUsesTheGamesBefore(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const history = await inHeldPage(
        page,
        `
        state.SetLiveValue('${HP_PATH}', ${FIRST_VALUE}, ${ORIGINAL_HP});
        const [request] = state.PendingApplyIds();
        answer({ requestId: request, at: 1, sequence: 1, failed: [], befores: [${SECOND_VALUE}] });
        return state.TakeUndoHistory().map((change) => [change.before, change.value]);
        `,
    );
    assert.deepEqual(history, [[SECOND_VALUE, FIRST_VALUE]], 'Revert all restores the game value');
    assert.deepEqual(errors, []);
    await page.close();
}

const ENEMY_ID = 'e1';
const HEALED_HP = 7;

// The reported case in the real game: a deferred edit, an untracked change to the same field, then
// the edit applies; Revert all ends at what the field held when the edit applied.
async function assertDeferredEditRevertsToWhatTheGameHeld(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await holdMessages(page, { toGame: true });
    await page.evaluate(async (call) =>
    {
        window.liveState = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        window.liveState.SetLiveValue(call.path, call.value, call.before);
    }, {
        path: HP_PATH,
        value: EDITED_GAME_HP,
        before: full,
    });
    await RunDebugActionInStudio(page, 'setHp', {
        targetId: ENEMY_ID,
        value: HEALED_HP,
    });
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, HEALED_HP, 'the untracked change landed');
    await page.evaluate(() => window.releaseToGame());
    await waitForJournalLength(page, 1);
    assert.equal((await EngineFight(page)).enemyHp, EDITED_GAME_HP, 'then the edit applied');
    await revertAllInState(page);
    await page.evaluate(() => window.releaseToGame());
    await Pause(1500);
    assert.equal((await EngineFight(page)).enemyHp, HEALED_HP, 'Revert all restores what it held');
    assert.deepEqual(errors, []);
    await page.close();
}

const ACTED_HP = 5;
const WATCHED_HP = 3;

// An action, then an edit, then Revert all: the edit goes back first, then the action, so the
// fight ends where it began (the action's own order must not depend on when its answer came).
async function assertActionThenEditRevertsInOrder(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const full = (await EngineFight(page)).enemyHp;
    await RunDebugActionInStudio(page, 'setHp', {
        targetId: ENEMY_ID,
        value: ACTED_HP,
    });
    await Pause(1000);
    assert.equal((await EngineFight(page)).enemyHp, ACTED_HP, 'the action landed');
    await setHpAndWaitForAnswer(page, WATCHED_HP, ACTED_HP);
    assert.equal((await EngineFight(page)).enemyHp, WATCHED_HP, 'the edit landed');
    await revertAllInState(page);
    await Pause(1500);
    assert.equal((await EngineFight(page)).enemyHp, full, 'Revert all ends where it began');
    assert.deepEqual(errors, []);
    await page.close();
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        await assertKeepKeepsReplayBaseline(browser, server);
        await assertNewFightStartsNewJournal(browser, server);
        await assertLoadedReplayKeepsItsEdits(browser, server);
        await assertNewFightIsFresh(browser, server);
        await assertSavedReplayCarriesBaseline(browser, server);
        await assertShortenedReplayKeepsBaselines(browser, server);
        await assertRewoundMarkKeepsItsBefore(browser, server);
        await assertRestartCarriesEditsAtZero(browser, server);
        await assertAdoptedReplayRebuildsMarks(browser, server);
        await assertJournalHoldsOnlyConfirmedEdits(browser, server);
        await assertReplayLoadHoldsOpenDefEdits(browser, server);
        await assertReplayLoadHoldsOpenCardEdits(browser, server);
        await assertAbandonedLoadLeavesNextFightOrdinary(browser, server);
        await assertKeptEditKeepsApplyOrder(browser, server);
        await assertEditAfterLoadSortsLast(browser, server);
        await assertValueSetDuringLoadSurvives(browser, server);
        await assertAdoptedEditsRevert(browser, server);
        await assertReplayedActionReverts(browser, server);
        await assertUndoOrderIsApplyOrder(browser, server);
        await assertKeptActionStaysKept(browser, server);
        await assertActionThenEditRevertsInOrder(browser, server);
        await assertRevertAllAfterRewind(browser, server);
        await assertRejectedEditIsNotUndone(browser, server);
        await assertRejectedEditAfterSuccessReverts(browser, server);
        await assertCancelledEditNeverApplies(browser, server);
        await assertLateApplyIsRevertedAtOnce(browser, server);
        await assertCardRestorationSurvivesCancel(browser, server);
        await assertUnlandedRevertKeepsTheEdit(browser, server);
        await assertFailedRevertLeavesTheEditVisible(browser, server);
        await assertRevertAllClearsHeldEdits(browser, server);
        await assertRevertSurvivesSaveAndLoad(browser, server);
        await assertAdoptedCardShowsInStudio(browser, server);
        await assertUndoUsesTheGamesBefore(browser, server);
        await assertDeferredEditRevertsToWhatTheGameHeld(browser, server);
        console.log(PASS_MESSAGE);
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

await run();
