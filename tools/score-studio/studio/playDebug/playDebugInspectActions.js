// What each inspect menu entry does in Studio: select the record, show it in Code, list the
// records that name it, or copy its label. They read Studio's live records and write to Output.
import config from './playDebugInspect.json' with { type: 'json' };
import hosted from '../workspace/config/hosted.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { DocumentOf } from '../workspace/code/codeDocuments.js';
import { OpenTab } from '../workspace/code/codeState.js';
import { CurrentExplorerFiles } from '../workspace/explorer/explorerSource.js';
import { SelectEntry } from '../workspace/gallery/galleryActions.js';
import { CopyToClipboard } from '../workspace/hosted/outputClipboard.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { OutputIsShown } from '../workspace/hosted/outputReveal.js';
import { RevealPane } from '../workspace/hosted/revealPane.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import { FileOf, ReferencesTo } from './playDebugInspectModel.js';

const { panes, references } = config;
const TEXT_ROOT = 'workspaceHosted.inspect';
const NO_ACTION = null;
const NO_COUNT = 0;

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function selectRecord(file)
{
    SelectEntry({
        kind: file.kind,
        id: file.ref,
    });
}

function openInInspector(hit)
{
    const file = FileOf(hit, CurrentExplorerFiles());
    selectRecord(file);
    RevealPane(panes.inspector);
}

function openInCode(hit)
{
    const file = FileOf(hit, CurrentExplorerFiles());
    selectRecord(file);
    OpenTab(file);
    RevealPane(panes.code);
}

function referenceRow(hit, file, time)
{
    return {
        level: references.level,
        source: references.source,
        message: words('references.row', {
            kind: file.kind,
            name: file.label || file.name,
        }),
        detail: file.path,
        time,
        unique: true,
    };
}

function note(message, time)
{
    return {
        level: references.level,
        source: references.source,
        message,
        time,
        unique: true,
    };
}

function findReferences(hit)
{
    const time = Date.now();
    const found = ReferencesTo(hit, CurrentExplorerFiles(), (file) => DocumentOf(file).text);
    const tokens = {
        kind: hit.kind,
        id: hit.id,
        count: found.total,
    };
    OutputLog.Add(note(words('references.head', tokens), time));
    found.rows.forEach((file) => OutputLog.Add(referenceRow(hit, file, time)));
    if (found.total > found.rows.length)
    {
        const hidden = found.total - found.rows.length;
        OutputLog.Add(note(words('references.more', { count: hidden }), time));
    }
    if (found.total === NO_COUNT)
    {
        OutputLog.Add(note(words('references.none', tokens), time));
    }
    if (!OutputIsShown())
    {
        RevealPane(hosted.output.pane);
    }
}

/** The words that name a hit as one label, for Copy label. */
export function LabelOf(hit)
{
    return words('label', {
        name: hit.name ?? hit.id,
        kind: hit.kind,
        id: hit.id ?? NO_ACTION,
    });
}

async function copyLabel(hit)
{
    const label = LabelOf(hit);
    if (await CopyToClipboard(label))
    {
        WorkspaceToast(words('copied', { label }), NO_ACTION);
    }
}

/** The function each menu entry id runs for a hit. */
export const InspectActions = Object.freeze({
    openInspector: openInInspector,
    openCode: openInCode,
    findReferences,
    copyLabel,
});
