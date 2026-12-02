import { RegisterComponentActions, RefreshComponentActions } from './componentActions.js';
import { CardArtCutout } from '../../../src/ui/cardStatusSymbols.js';
import { assetUrl } from '../../../src/ui/assetmap.js';
import { DesignDragPayload, WireDesignPointerDrag } from './designDrag.js';
import canvasConfig from './designCanvas.json' with { type: 'json' };
import apiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import uiConfig from '../contentEditor/contentEditorUi.json' with { type: 'json' };
import { AskConflictChoice } from '../contentEditor/conflictDialog.js';
import { OpenContentApi } from '../contentEditor/offlineContentApi.js';
import { ComponentDraft, ComponentProblem, DesignCatalogStore } from './designCatalogStore.js';
import { CatalogBalance, StageDesignComponent } from './designComponentPreview.js';
import { ComponentField, ComponentFields, ComponentSelect } from './designComponentFields.js';
import config from './designComponents.json' with { type: 'json' };

const words = config.text;
const edits = new Map();
let activeKind = Object.keys(config.kinds)[0];
let selected = null;
let repository;
let sequence = 0;
let activeSession = null;
let pendingAction = null;

async function catalogStore(services)
{
    repository ??= services.workspaceFiles().then(drafts => OpenContentApi(apiConfig, drafts,
        path => AskConflictChoice(uiConfig, path)))
        .then(api => new DesignCatalogStore(api))
        .catch(error =>
        {
            repository = null;
            throw error;
        });
    return repository;
}

function action(label, callback)
{
    const button = document.createElement('button');
    button.type = 'button';
    button.className = config.classes.action;
    button.textContent = label;
    button.addEventListener('click', callback);
    return button;
}

function block(className)
{
    const node = document.createElement('div');
    node.className = className;
    return node;
}

function cacheId(kind, id)
{
    return kind + '/' + id;
}

function remember(session)
{
    const { draft, kind, key } = session;
    if (!draft.originalId || JSON.stringify(draft.value) !== JSON.stringify(draft.original))
    {
        edits.set(cacheId(kind, key), draft);
    }
    else
    {
        edits.delete(cacheId(kind, key));
    }
}

function componentOptions(session)
{
    const { kind, entries, draft } = session;
    const title = config.kinds[kind].titleKey;
    const options = Object.entries(entries).map(([id, value]) => ({ id, label: value[title] }));
    for (const [key, pending] of edits)
    {
        if (key.startsWith(kind + '/') && !pending.originalId)
        {
            options.push({ id: key.slice(kind.length + 1), label: pending.value[title] });
        }
    }
    options.sort((left, right) => left.label.localeCompare(right.label));
    if (!options.some(option => option.id === session.key))
    {
        options.push({ id: session.key, label: draft.value[title] });
    }
    return options;
}

function choose(session, id, mode = 'edit')
{
    const { kind, entries } = session;
    const previous = mode === 'edit' && edits.get(cacheId(kind, id));
    const source = mode === 'copy'
        ? { ...entries, [id]: session.draft.value }
        : entries;
    const draft = previous || ComponentDraft(kind, id, source, mode);
    session.key = previous || mode === 'edit' ? id : draft.id;
    if (mode !== 'edit')
    {
        while (edits.has(cacheId(kind, session.key)))
        {
            session.key += words.nextId;
        }
        draft.id = session.key;
    }
    selected = session.key;
    session.draft = draft;
    remember(session);
    render(session);
}

function pickers(session)
{
    const types = Object.entries(config.kinds).map(([id, schema]) => ({ id, label: schema.label }));
    const type = ComponentSelect(types, session.kind, words.type, kind =>
    {
        activeKind = kind;
        selected = null;
        RenderDesignLibrary(session.host, session.def, session.services);
    });
    const picker = ComponentSelect(componentOptions(session), session.key, words.component,
        id => choose(session, id), id => entriesForSearch(session, id));
    return [ComponentField(words.type, type), ComponentField(words.component, picker)];
}

function entriesForSearch(session, id)
{
    const row = edits.get(cacheId(session.kind, id))?.value || session.entries[id];
    return row?.tags || [];
}

function idField(session)
{
    const input = document.createElement('input');
    input.type = config.inputTypes.text;
    input.value = session.draft.id;
    input.readOnly = Boolean(session.draft.originalId);
    input.setAttribute('aria-label', words.id);
    input.addEventListener('input', () =>
    {
        session.draft.id = input.value.trim();
        update(session);
    });
    return ComponentField(words.id, input);
}

function slotField(session)
{
    const slots = session.services.slots(session.def);
    session.slot = slots.some(option => option.id === session.slot) ? session.slot : slots[0]?.id;
    return ComponentField(words.slot, ComponentSelect(slots, session.slot, words.slot, id =>
    {
        session.slot = id;
        update(session);
    }));
}

function stage(session)
{
    StageDesignComponent(session.host, session.def.id, session.kind, session.draft, session.slot);
    if (session.frame)
    {
        cancelAnimationFrame(session.frame);
    }
    session.frame = requestAnimationFrame(() =>
    {
        if (session.host.isConnected)
        {
            session.services.refreshFace();
        }
    });
}

function update(session)
{
    const { draft, kind, entries } = session;
    const problem = ComponentProblem(kind, draft, entries, session.services.registries.balance.cardArt);
    const changed = !draft.originalId || JSON.stringify(draft.value) !== JSON.stringify(draft.original);
    session.save.disabled = Boolean(problem) || !changed || session.busy;
    const applicable = !problem && !changed && (!config.kinds[kind].layers || session.slot);
    session.apply.disabled = !applicable || session.busy;
    session.share.disabled = Boolean(problem) || changed || session.busy;
    session.message.textContent = problem || session.receipt || (changed ? words.pending : '');
    remember(session);
    stage(session);
    RefreshComponentActions();
    if (session.drag?.isConnected)
    {
        const next = dragSource(session);
        session.drag.replaceWith(next);
        session.drag = next;
    }
}

function canReport(session)
{
    return session.host.isConnected && session.token === sequence && session.host.contains(session.form);
}

async function save(session)
{
    session.busy = true;
    session.form.disabled = true;
    const store = await catalogStore(session.services);
    try
    {
        const { entries, rebuildError } = await store.Save(session.kind, session.draft);
        session.services.registries.balance = CatalogBalance(
            session.services.registries.balance,
            session.kind,
            entries,
        );
        edits.delete(cacheId(session.kind, session.key));
        session.entries = entries;
        session.receipt = rebuildError || (store.offline ? words.draftSaved : words.saved);
        if (canReport(session))
        {
            choose(session, session.draft.id);
        }
    }
    catch (error)
    {
        session.receipt = error.message;
        session.entries = await store.Load(session.kind).catch(() => session.entries);
    }
    finally
    {
        session.busy = false;
        if (canReport(session))
        {
            session.form.disabled = false;
            update(session);
        }
    }
}

function cancel(session)
{
    edits.delete(cacheId(session.kind, session.key));
    selected = session.draft.originalId || null;
    session.services.close();
}

function actions(session)
{
    const bar = block(config.classes.actions);
    session.save = action(words.save, () => save(session));
    session.apply = action(words.apply, () =>
    {
        session.services.apply(session.kind, session.draft.id, session.slot);
        session.receipt = words.applied;
        update(session);
    });
    session.share = action(words.shared, () => session.services.rule({
        target: session.kind,
        id: session.draft.id,
        label: session.draft.value[config.kinds[session.kind].titleKey],
    }));
    bar.append(session.save, session.apply, session.share, action(words.cancel, () => cancel(session)));
    return bar;
}

function dragSource(session)
{
    const { draft, kind, services } = session;
    const source = document.createElement(canvasConfig.tokens.div);
    source.className = canvasConfig.classes.source;
    const saved = draft.originalId && JSON.stringify(draft.value) === JSON.stringify(draft.original);
    source.draggable = Boolean(saved);
    source.title = saved
        ? kind === canvasConfig.dragKinds.trim ? canvasConfig.dragTrim : canvasConfig.dragArt
        : canvasConfig.draft;
    const assetId = draft.value.focal?.assetId;
    const asset = CardArtCutout(services.registries.balance.cardArt, assetId);
    if (asset?.path)
    {
        const image = document.createElement(canvasConfig.tokens.img);
        image.src = assetUrl(asset.path);
        image.alt = '';
        source.append(image);
    }
    if (kind === canvasConfig.dragKinds.trim)
    {
        const sample = document.createElement(canvasConfig.tokens.span);
        sample.className = canvasConfig.classes.trimSample;
        sample.style.borderColor = draft.value.metal || '';
        sample.style.backgroundColor = draft.value.enamel || '';
        source.append(sample);
    }
    const name = document.createElement(canvasConfig.tokens.span);
    name.textContent = draft.value[config.kinds[kind].titleKey] || draft.id;
    source.append(name);
    WireDesignPointerDrag(source, () => ({ kind, id: draft.originalId }));
    source.addEventListener(canvasConfig.tokens.dragstart, event =>
    {
        if (!draft.originalId || JSON.stringify(draft.value) !== JSON.stringify(draft.original))
        {
            event.preventDefault();
            session.receipt = canvasConfig.draft;
            update(session);
            return;
        }
        event.dataTransfer.setData(canvasConfig.mime, DesignDragPayload(kind, draft.originalId));
        event.dataTransfer.effectAllowed = canvasConfig.tokens.copy;
    });
    return source;
}

function render(session)
{
    const { kind, draft, services } = session;
    const form = document.createElement('fieldset');
    form.className = config.classes.form;
    session.form = form;
    const start = block(config.classes.actions);
    start.append(action(words.new, () => choose(session, null, 'new')),
        action(words.copy, () => choose(session, session.key, 'copy')));
    const fields = ComponentFields(kind, draft.value, services.registries.balance, () =>
    {
        session.receipt = '';
        update(session);
    });
    session.message = block(config.classes.message);
    session.message.setAttribute('role', 'status');
    session.drag = dragSource(session);
    form.append(...pickers(session), session.drag, start, idField(session), ...fields);
    if (config.kinds[kind].layers)
    {
        form.append(slotField(session));
    }
    form.append(actions(session), session.message);
    session.host.replaceChildren(form);
    activeSession = session;
    update(session);

}

export async function RenderDesignLibrary(host, def, services)
{
    const token = ++sequence;
    host.textContent = words.loading;
    try
    {
        const kind = activeKind;
        const store = await catalogStore(services);
        const entries = await store.Load(kind);
        if (token !== sequence || !host.isConnected)
        {
            return;
        }
        services.registries.balance = CatalogBalance(services.registries.balance, kind, entries);
        const preferred = kind === 'trim' ? def.art?.trim : null;
        const available = selected && (Object.hasOwn(entries, selected)
            || edits.has(cacheId(kind, selected)));
        const id = (available && selected) || (Object.hasOwn(entries, preferred) && preferred)
            || Object.keys(entries)[0];
        const session = { host, def, services, kind, entries, token };
        choose(session, id, id ? 'edit' : 'new');
        if (pendingAction)
        {
            const command = pendingAction;
            pendingAction = null;
            OpenDesignLibraryAction(command);
        }
    }
    catch (error)
    {
        if (token === sequence && host.isConnected)
        {
            host.textContent = error.message;
        }
    }
}

/** Runs the quick menu action after the library has mounted. */
export function OpenDesignLibraryAction(command)
{
    const session = activeSession;
    if (!session?.host.isConnected || !canReport(session))
    {
        pendingAction = command;
        return;
    }
    if (command === config.commands.new)
    {
        choose(session, null, config.commands.new);
    }
    else if (command === config.commands.save && !session.save.disabled)
    {
        return save(session);
    }
}

RegisterComponentActions(config.classes.host, () =>
{
    const session = activeSession;
    if (!session?.host.isConnected || session.host.closest(config.hiddenSelector))
    {
        return null;
    }
    return {
        label: config.kinds[session.kind].label,
        new: { enabled: !session.busy, run: () => choose(session, null, config.commands.new) },
        save: { enabled: !session.busy && !session.save.disabled, run: () => save(session) },
        saveAs: { enabled: !session.busy,
            run: () => choose(session, session.key, config.commands.copy) },
    };
});
