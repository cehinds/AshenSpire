import config from './triggerBuilder.json' with { type: 'json' };
import apiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../contentEditor/contentApi.js';
import { ContentStore } from '../contentEditor/contentStore.js';
import { ComponentField } from './designComponentFields.js';
import { TriggerButton, TriggerChoice, TriggerNumber, TriggerRows } from './triggerBuilderRows.js';
import {
    ReactionProblems,
    ReactionSourcePredicate,
    ReactionVisualEvents,
} from './triggerBuilderModel.js';
import { Toast } from './toast.js';
import { RegisterComponentActions, RefreshComponentActions } from './componentActions.js';

const words = config.text;
const codes = config.codes;
const api = new ContentApi(apiConfig);
const host = document.createElement(codes.div);
let session = null;
let loading = null;

function text(value)
{
    const node = document.createElement(codes.p);
    node.className = config.classes.note;
    node.textContent = value;
    return node;
}

function choiceOptions(catalog, event)
{
    const options = [
        { id: codes.any, label: words.anySource },
    ];
    if (config.ownerSourceEvents.includes(event))
    {
        options.push({ id: codes.owner, label: words.ownerSource });
    }
    for (const [kind, rows] of Object.entries(catalog.references))
    {
        if (!config.originEvents[kind]?.includes(event))
        {
            continue;
        }
        options.push(...rows.map((row) =>
        {
            return { id: [kind, row.id].join(codes.colon), label: [kind, row.label].join(codes.separator) };
        }));
    }
    return options;
}

function chosenSource(value)
{
    if (value === codes.owner || value === codes.any)
    {
        return value;
    }
    const colon = value.indexOf(codes.colon);
    return { kind: value.slice(0, colon), id: value.slice(colon + 1) };
}

function selectRule(index)
{
    const selected = session.owner;
    const existing = selected.rules[index];
    const trigger = structuredClone(existing || {
        on: config.defaults.on,
        do: [config.defaults.effect],
    });
    if (selected.kind === codes.enemy && !existing)
    {
        trigger.once = true;
    }
    let source = codes.any;
    let baseIf = trigger.if;
    if (baseIf?.p === codes.eventSourceIsOwner)
    {
        source = codes.owner;
        baseIf = null;
    }
    if (baseIf?.p === codes.eventOriginIs)
    {
        source = [baseIf.kind, baseIf.id].join(codes.colon);
        baseIf = null;
    }
    const binding = session.catalog.visuals.find((row) =>
    {
        return row.reactionId && row.reactionId === trigger.reactionId
            && row.origin.kind === selected.kind && row.origin.id === selected.id
            && (!row.profileCore || row.profileCore === session.catalog.profileCore);
    });
    session.draft = {
        index,
        trigger,
        source,
        baseIf,
        visuals: structuredClone(binding?.visuals || []),
        visualEvent: binding?.on || ReactionVisualEvents(trigger)[0],
    };
    draw();
}

function chooseOwner(key)
{
    session.owner = session.catalog.owners.find((entry) => entry.key === key);
    if (session.owner)
    {
        selectRule(session.owner.rules.length);
    }
    else
    {
        draw();
    }
}

function preparedTrigger()
{
    const { draft, owner } = session;
    const trigger = structuredClone(draft.trigger);
    const predicates = [draft.baseIf,
        ReactionSourcePredicate(owner, chosenSource(draft.source))].filter(Boolean);
    delete trigger.if;
    if (predicates.length)
    {
        trigger.if = predicates.length === 1 ? predicates[0] : { p: codes.all, preds: predicates };
    }
    return trigger;
}

async function save(remove = false)
{
    const current = session;
    const trigger = preparedTrigger();
    const problems = ReactionProblems(current.owner, trigger,
        chosenSource(current.draft.source), current.catalog.references);
    if (problems.length && !remove)
    {
        Toast(problems.join(codes.space), config.toast.error);
        return;
    }
    current.saving = true;
    draw();
    try
    {
        const baseHashes = {};
        for (const path of [current.owner.path, config.paths.visuals])
        {
            baseHashes[path] = await api.Hash(current.store.File(path).text);
        }
        await api.Request(config.route, {
            method: codes.post,
            headers: { [codes.contentType]: codes.jsonMime },
            body: JSON.stringify({
                ownerKey: current.owner.key,
                ...current.draft,
                trigger,
                source: chosenSource(current.draft.source),
                baseHashes,
                remove,
            }),
        });
        await load(current.owner.key, remove ? undefined : current.draft.index);
        Toast(words.saved, config.toast.success);
    }
    catch (error)
    {
        Toast(error.message, config.toast.error);
    }
    finally
    {
        current.saving = false;
        draw();
    }
}

function ownerChooser(form)
{
    const { owner, catalog } = session;
    const choices = catalog.owners.map((entry) =>
    {
        return { id: entry.key, label: [entry.kind, entry.label].join(codes.separator) };
    });
    choices.unshift({ id: codes.blank, label: words.chooseOwner });
    const chooser = TriggerChoice(words.owner, choices, owner?.key || codes.blank, chooseOwner);
    chooser.title = owner ? owner.path : words.ownerTitle;
    form.append(chooser);
}

function selectors(form)
{
    const { owner, catalog, draft } = session;
    ownerChooser(form);
    const options = owner.rules.map((rule, index) =>
    {
        return { id: String(index), label: [index + 1, rule.on].join(codes.separator) };
    });
    options.push({ id: String(owner.rules.length), label: words.new });
    form.append(TriggerChoice(words.reaction, options, String(draft.index), (index) =>
    {
        selectRule(Number(index));
    }));
    const events = [...config.events, ...(owner.kind === codes.status ? config.statusEvents : [])];
    form.append(TriggerChoice(words.trigger, events, draft.trigger.on, (on) =>
    {
        draft.trigger.on = on;
        draft.source = codes.any;
        draw();
    }));
    form.append(TriggerChoice(words.source, choiceOptions(catalog, draft.trigger.on), draft.source,
        (source) => { draft.source = source; draw(); }));
}

function gates(form)
{
    const { trigger } = session.draft;
    const once = document.createElement(codes.input);
    once.type = codes.checkbox;
    once.checked = trigger.once === true;
    once.addEventListener(codes.change, () =>
    {
        trigger.once = once.checked;
    });
    form.append(ComponentField(words.once, once));
    if (session.owner.kind === codes.enemy)
    {
        return;
    }
    form.append(TriggerNumber(words.limit, trigger.limitPerTurn || 0, (value) =>
    {
        if (value > 0)
        {
            trigger.limitPerTurn = value;
        }
        else
        {
            delete trigger.limitPerTurn;
        }
    }));
}

function effects(form)
{
    const { draft, catalog, owner } = session;
    form.append(text(words.gameplay));
    form.append(TriggerRows(draft.trigger.do || [], (rows) =>
    {
        draft.trigger.do = rows;
        draw();
    }, { references: catalog.references }));
    form.append(text(words.visuals), text(words.visualHint));
    const events = ReactionVisualEvents(draft.trigger);
    form.append(TriggerChoice(words.visualEvent, events, draft.visualEvent, (event) =>
    {
        draft.visualEvent = event;
        draw();
    }));
    form.append(TriggerRows(draft.visuals, (rows) =>
    {
        draft.visuals = rows;
        draw();
    }, { visual: true, event: draft.visualEvent }));
}

function draw()
{
    if (!session?.catalog)
    {
        return;
    }
    const form = document.createElement(codes.div);
    form.className = config.classes.form;
    if (!session.owner)
    {
        ownerChooser(form);
        session.host.replaceChildren(form);
        RefreshComponentActions();
        return;
    }
    selectors(form);
    if (session.owner.sharing.length)
    {
        const sharing = session.owner.sharing;
        const note = text(sharing.length === 1 ? words.sharedSingle
            : [sharing.length, words.sharedCount].join(codes.space));
        note.title = sharing.join(codes.comma);
        form.append(note);
    }
    form.append(text(words.externalHint));
    const problems = ReactionProblems(session.owner, preparedTrigger(),
        chosenSource(session.draft.source), session.catalog.references);
    if (problems.length)
    {
        form.append(text(problems.join(codes.space)));
    }
    gates(form);
    effects(form);
    const button = TriggerButton(session.saving ? words.saving : words.save, () => save());
    button.disabled = session.saving === true;
    form.append(button, TriggerButton(words.reload, () => load(session.owner.key)));
    if (session.draft.index < session.owner.rules.length)
    {
        const remove = TriggerButton(words.delete, () => save(true));
        remove.disabled = session.saving === true;
        form.append(remove);
    }
    session.host.replaceChildren(form);
    RefreshComponentActions();
}

async function load(key, index)
{
    const catalog = await api.Request(config.route);
    const store = new ContentStore(api, config.defaults.indent, () => {});
    for (const [path, value] of Object.entries(catalog.sources))
    {
        store.File(path).Reset(value);
    }
    session.catalog = catalog;
    session.store = store;
    session.owner = catalog.owners.find((entry) => entry.key === key) || null;
    if (!catalog.owners.length)
    {
        session.host.textContent = words.noOwners;
        return;
    }
    if (session.owner)
    {
        selectRule(index ?? session.owner.rules.length);
    }
    else
    {
        draw();
    }
}

export function TriggerBuilderHost()
{
    return host;
}

export async function RenderTriggerBuilder(container = host)
{
    if (session?.host === container && session.catalog)
    {
        draw();
        return;
    }
    session = { host: container };
    container.textContent = words.loading;
    loading ??= load().finally(() => { loading = null; });
    try
    {
        await loading;
    }
    catch (error)
    {
        container.textContent = error.message;
    }
}

export function TriggerBuilderActions()
{
    const active = session?.host.isConnected
        && !session.host.closest(codes.hiddenAncestor);
    if (!active)
    {
        return null;
    }
    const enabled = Boolean(session.owner) && !session.saving;
    return {
        label: session.owner?.label || words.title,
        new: {
            enabled,
            run: () => selectRule(session.owner.rules.length),
        },
        save: { enabled, run: () => save() },
    };
}

RegisterComponentActions(config.paneView, TriggerBuilderActions);
