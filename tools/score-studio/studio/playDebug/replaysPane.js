// The Replays pane: Save replay keeps the fight on screen (seed, setup, every command), and each
// saved replay can be played to a step, renamed, copied as text for feedback or deleted.
import config from './playWatch.json' with { type: 'json' };
import { El } from '../workspace/kit/el.js';
import { BindMenu } from '../workspace/kit/menu.js';
import { FormModal, Modal } from '../workspace/kit/modal.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import { CopyToClipboard } from '../workspace/hosted/outputClipboard.js';
import {
    PaneButton,
    PaneNote,
    PaneRoot,
} from './paneKit.js';
import { ReplayWords } from './playWatchWords.js';
import { PlayReplay } from './replayPlayer.js';
import { ReplayRecordOf } from './replayStream.js';
import { BaselineValueOf, LiveJournal } from './liveEditState.js';
import { BaselineLookup, BaselinesOf } from './liveEditModel.js';
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import {
    CurrentRecording,
    HasRecording,
    RecordedCount,
    SubscribeRecording,
} from './replayRecorder.js';
import {
    AddReplay,
    RemoveReplay,
    ReplayAsText,
    Replays,
    SubscribeReplays,
    UpdateReplay,
} from './replayStore.js';

const { classes, tags, glyphs } = config;
const NO_TEXT = '';
const NO_ITEMS = 0;
const TEXT_ROW = 'text';
const AREA_ROW = 'textarea';
const LINE_BREAK = '\n';
const MIN_STEP = 1;
const NUMBER_TYPE = 'number';
const NO_ACTION = null;

function toast(key, tokens)
{
    WorkspaceToast(ReplayWords(key, tokens), NO_ACTION);
}

async function askDetails(titleKey, confirmKey, values)
{
    return FormModal({
        title: ReplayWords(titleKey),
        text: ReplayWords('saveText', { count: values.count }),
        confirm: ReplayWords(confirmKey),
        rows: [
            {
                key: 'name',
                label: ReplayWords('nameLabel'),
                type: TEXT_ROW,
                value: values.name,
            },
            {
                key: 'notes',
                label: ReplayWords('notesLabel'),
                type: AREA_ROW,
                value: values.notes,
            },
        ],
    });
}

async function saveRecording()
{
    const recording = CurrentRecording();
    if (!recording || !HasRecording())
    {
        toast('nothing');
        return;
    }
    const answer = await askDetails('saveTitle', 'saveConfirm', {
        count: recording.commands.length,
        name: ReplayWords('defaultName', { count: Replays().length + MIN_STEP }),
        notes: NO_TEXT,
    });
    if (!answer?.name.trim())
    {
        return;
    }
    AddReplay(ReplayRecordOf(
        {
            name: answer.name.trim(),
            notes: answer.notes.trim(),
            created: new Date().toISOString(),
        },
        recording,
        LiveJournal(),
        BaselinesOf(LiveJournal(), protocol.patch.kinds.record, BaselineValueOf),
    ));
    toast('saved', { name: answer.name.trim() });
}

async function renameReplay(record)
{
    const answer = await askDetails('renameTitle', 'saveConfirm', {
        count: record.commands.length,
        name: record.name,
        notes: record.notes ?? NO_TEXT,
    });
    if (answer?.name.trim())
    {
        UpdateReplay(record.id, {
            name: answer.name.trim(),
            notes: answer.notes.trim(),
        });
    }
}

async function deleteReplay(record)
{
    const confirmed = await Modal({
        title: ReplayWords('removeTitle'),
        text: ReplayWords('removeText', { name: record.name }),
        confirm: ReplayWords('remove'),
        danger: true,
    });
    if (confirmed)
    {
        RemoveReplay(record.id);
    }
}

async function copyReplay(record)
{
    await CopyToClipboard(ReplayAsText(record));
    toast('copied', { name: record.name });
}

function menuEntries(record)
{
    return [
        {
            label: ReplayWords('rename'),
            tip: ReplayWords('renameTip'),
            run: () => renameReplay(record),
        },
        {
            label: ReplayWords('copy'),
            tip: ReplayWords('copyTip'),
            run: () => copyReplay(record),
        },
        {
            label: ReplayWords('remove'),
            tip: ReplayWords('removeTip'),
            run: () => deleteReplay(record),
        },
    ];
}

function stepBox(record)
{
    const box = El(tags.input, classes.input);
    box.type = NUMBER_TYPE;
    box.min = String(MIN_STEP);
    box.max = String(record.commands.length);
    box.value = String(record.commands.length);
    box.title = ReplayWords('stepTip');
    return box;
}

function replayRow(record)
{
    const row = El(tags.div, classes.row);
    const label = El(tags.span, classes.label, record.name);
    row.title = [
        ReplayWords('summary', {
            count: record.commands.length,
            seed: record.seed,
        }),
        record.notes,
    ].filter(Boolean).join(LINE_BREAK);
    const step = stepBox(record);
    const menu = PaneButton(glyphs.menu, ReplayWords('moreTip'), () => undefined);
    BindMenu(menu, () => menuEntries(record));
    row.append(
        label,
        step,
        El(tags.span, classes.value, `${glyphs.of} ${record.commands.length}`),
        PaneButton(glyphs.play, ReplayWords('playTip'), () => PlayReplay(record, step.value)),
        menu,
    );
    return row;
}

function drawList(list)
{
    const records = Replays();
    list.replaceChildren(...(records.length === NO_ITEMS
        ? [PaneNote(ReplayWords('empty'), classes.empty)]
        : records.map(replayRow)));
}

function drawStatus(status, save)
{
    const count = RecordedCount();
    status.textContent = ReplayWords('recording', { count });
    save.disabled = count === NO_ITEMS;
}

/** The Replays pane's content. */
export function CreateReplaysPane()
{
    const list = El(tags.div, classes.list);
    const status = El(tags.span, classes.muted);
    const save = PaneButton(ReplayWords('save'), ReplayWords('saveTip'), saveRecording);
    const forgets = [
        SubscribeReplays(() => drawList(list)),
        SubscribeRecording(() => drawStatus(status, save)),
    ];
    const root = PaneRoot(() => forgets.forEach((forget) => forget()));
    const head = El(tags.div, classes.head);
    head.append(save, status);
    root.append(head, list);
    drawList(list);
    drawStatus(status, save);
    return root;
}

