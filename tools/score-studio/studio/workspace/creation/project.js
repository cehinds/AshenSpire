import config from './creation.json' with { type: 'json' };
import { AddRecord, UpdateRecord } from '../kinds/kindRecords.js';
import { state } from '../../studioState.js';
import { SaveDraft } from '../../draft.js';
import { PushHistory } from '../../history.js';
import { NormalizeStudioCard, RefreshDerivedTags } from '../../cardModel.js';
import { TemplateCardProblem } from '../../cardJsonDialog.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { SyncAllViews } from '../../views.js';
import { WorkspaceToast } from '../kit/toast.js';
import { Chains, Link, Properties, Propagation } from './inheritance.js';
import { SourceRecords } from './records.js';

const { keys, words } = config;
const equal = (first, second) => JSON.stringify(first) === JSON.stringify(second);
let installed;

function prepared(type, record)
{
    if (type.kind === keys.card)
    {
        record._edited = true;
        if (TemplateCardProblem(record))
        {
            return null;
        }
        NormalizeStudioCard(record);
        RefreshDerivedTags(record);
    }
    return record;
}

function capture()
{
    const result = new Map();
    for (const type of config.types)
    {
        const chain = Chains(type, state.creationLinks);
        if (!chain.length)
        {
            continue;
        }
        const ids = new Set(chain.flatMap(link => [link.parent, link.child]));
        const held = SourceRecords(type).filter(row => ids.has(row.id));
        result.set(type, structuredClone(held));
    }
    return result;
}

/** Settles inherited values once inside the parent edit, before the draft snapshot is written. */
export function SettleLinks(before)
{
    const affected = [];
    for (const [type, originals] of before)
    {
        const changes = Propagation(
            type,
            state.creationLinks,
            originals,
            SourceRecords(type),
            record => prepared(type, record),
        );
        for (const { link, inherited, record, changed, unset } of changes)
        {
            link.inherited = inherited;
            link.unset = unset;
            if (changed.length)
            {
                UpdateRecord(type.kind, record.id, () => record);
                affected.push(record.name || record.id);
            }
        }
    }
    return affected;
}

function afterChange()
{
    SaveDraft({ autoName: false });
    SyncAllViews();
}

function announce(names)
{
    WorkspaceToast([words.changed, names.join(config.list)].join(config.split), null);
    queueMicrotask(SyncAllViews);
}

/** Captures the pre-edit graph only when an undo point was made, never during load or undo. */
export function InstallCreationLinks(onPropagation = announce)
{
    if (installed)
    {
        return installed;
    }
    let before;
    let restoring = false;
    const clear = OnStudioEvent(StudioEventNames.historyStep, () =>
    {
        restoring = true;
        before = null;
    });
    const arm = OnStudioEvent(StudioEventNames.history, () =>
    {
        before = !restoring && state.creationLinks?.length
            ? { snapshot: state.undoStack.at(-1), records: capture() }
            : null;
        restoring = false;
    });
    const settle = OnStudioEvent(StudioEventNames.content, () =>
    {
        const pending = before;
        before = null;
        if (!pending?.snapshot || pending.snapshot !== state.undoStack.at(-1))
        {
            return;
        }
        const names = SettleLinks(pending.records);
        if (names.length)
        {
            onPropagation(names);
        }
    });
    installed = () =>
    {
        clear();
        arm();
        settle();
        installed = null;
    };
    return installed;
}

/** Adds a gallery-native definition and optional relationship in one history entry. */
export function CommitRecord(type, record, source)
{
    const records = SourceRecords(type);
    if (records.some(row => row.id === record.id))
    {
        throw new Error(words.exists);
    }
    if (source)
    {
        const parent = records.find(row => row.id === source.id);
        if (!parent || !equal(Properties(type, parent), Properties(type, source)))
        {
            throw new Error(words.stale);
        }
    }
    PushHistory();
    if (source)
    {
        state.creationLinks = [...state.creationLinks, Link(type, source, record)];
    }
    AddRecord(type.kind, record);
    afterChange();
}

/** Detaching freezes the current child values and keeps its downstream links. */
export function Detach(link)
{
    if (!state.creationLinks.includes(link))
    {
        throw new Error(words.stale);
    }
    PushHistory();
    state.creationLinks = state.creationLinks.filter(other => other !== link);
    afterChange();
}

/** Removes a single local override and immediately restores the parent's live value. */
export function Follow(type, link, key)
{
    const records = SourceRecords(type);
    const child = records.find(row => row.id === link.child);
    const parent = records.find(row => row.id === link.parent);
    if (!Chains(type, state.creationLinks).includes(link)
        || !type.keys.includes(key) || !child || child.builtin
        || (type.kind === keys.card && !child._custom)
        || !parent || !Object.hasOwn(parent, key))
    {
        throw new Error(words.stale);
    }
    const record = prepared(type, { ...child, [key]: structuredClone(parent[key]) });
    if (!record || !equal(record[key], parent[key]))
    {
        throw new Error(words.invalid);
    }
    PushHistory();
    link.inherited[key] = structuredClone(parent[key]);
    if (link.unset)
    {
        link.unset = link.unset.filter(id => id !== key);
    }
    UpdateRecord(type.kind, child.id, () => record);
    afterChange();
}
