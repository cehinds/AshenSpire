// File > Art packs…: choose where the art packs come from and fetch them. One dense row per pack
// (choice, name, state chip, tag), a source picker, and a Fetch button in the head. Progress and
// the result go to the console, which the Output pane collects. Words: studioText/artPacks.json.
import ui from './artPacksUi.json' with { type: 'json' };
import sources from './studio/artSources.json' with { type: 'json' };
import kit from './studio/workspace/config/kit.json' with { type: 'json' };
import {
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNote,
    ShowDialog,
} from './dialogKit.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './studio/kit/dom.js';
import { PathField } from './contentEditor/formKit/pathField.js';
import { ChoiceChip } from './studio/workspace/inspector/choiceChip.js';
import {
    CloseMenu,
    OpenMenuAnchor,
} from './studio/workspace/kit/menu.js';
import { StudioText } from './studioText.js';

const { http } = sources;
const {
    classes,
    words,
} = ui;
const [verifiedState] = Object.keys(sources.states);
const sourceChoices = sources.kinds.map((kind) => (
    {
        value: kind.id,
        label: kind.label,
        tip: kind.hint,
    }
));

function text(key, tokens)
{
    return StudioText([ui.textBase, key].join(ui.textSeparator), tokens);
}

function postOptions(body)
{
    return {
        method: http.post,
        headers: { [http.typeHeader]: http.jsonType },
        body: JSON.stringify(body),
    };
}

async function requestJson(path, options = {})
{
    const response = await fetch(path, options);
    return {
        status: response.status,
        body: await response.json(),
    };
}

function kindOf(session)
{
    return sources.kinds.find((kind) => kind.id === session.source);
}

function newSession(states)
{
    const unfetched = states.packs
        .filter((pack) => pack.state !== verifiedState)
        .map((pack) => pack.id);
    const wanted = unfetched.length
        ? unfetched
        : states.packs.map((pack) => pack.id);
    return {
        states,
        source: sources.defaultSource,
        fields: {},
        selected: new Set(wanted),
        found: null,
        onChange: () => undefined,
        onCommit: () => undefined,
        onBrowseError: () => undefined,
    };
}

// A source that edits the pin starts from it.
function applySource(session, source)
{
    session.source = source;
    const kind = kindOf(session);
    if (kind.prefillPin)
    {
        kind.fields.forEach((field) =>
        {
            session.fields[field.id] ??= session.states[field.id];
        });
    }
}

function canFetch(session)
{
    const kind = kindOf(session);
    const packsReady = session.selected.size > 0;
    const fieldsReady = kind.fields.every(
        (field) => (session.fields[field.id] ?? '').trim() !== '',
    );
    return packsReady && fieldsReady;
}

function buildRequest(session)
{
    const fieldValues = Object.fromEntries(kindOf(session).fields.map((field) => [
        field.id,
        session.fields[field.id] ?? '',
    ]));
    return {
        [ui.request.source]: session.source,
        [ui.request.packs]: [...session.selected],
        ...fieldValues,
    };
}

function selectPack(session, packId, checked)
{
    if (checked)
    {
        session.selected.add(packId);
        return;
    }
    session.selected.delete(packId);
}

// A span whose full text shows on hover when the row cuts it short.
function textSpan(className, content)
{
    return Render({
        tag: DomTag.Span,
        className,
        textContent: content,
        title: content,
    });
}

// The chip a pack row shows: its fetched state, or that the chosen folder lacks its zip.
function stateChipOf(pack, session)
{
    const absent = kindOf(session).listsFolder && session.found?.[pack.id]?.inFolder === false;
    if (absent)
    {
        return {
            id: sources.folderChip.stateId,
            label: sources.folderChip.label,
            hint: sources.folderChip.hint.replace(
                sources.folderChip.zipToken,
                session.found[pack.id].zip,
            ),
        };
    }
    return {
        id: pack.state,
        label: sources.states[pack.state].label,
        hint: sources.states[pack.state].hint,
    };
}

function renderPackRow(pack, session)
{
    const label = sources.packs.find((entry) => entry.id === pack.id).label;
    const chip = stateChipOf(pack, session);
    const isAbsent = chip.id === sources.folderChip.stateId;
    const box = Render({
        tag: DomTag.Input,
        type: InputType.checkbox,
        name: ui.choiceName,
        checked: session.selected.has(pack.id) && !isAbsent,
        disabled: isAbsent,
        title: text(words.packHover, { label }),
    });
    box.addEventListener(DomEvent.Change, () =>
    {
        selectPack(session, pack.id, box.checked);
        session.onChange();
    });
    return Render({
        tag: DomTag.Div,
        className: classes.row,
    }, [
        box,
        textSpan(classes.name, label),
        Render({
            tag: DomTag.Span,
            className: [classes.state, classes.stateIs + chip.id].join(ui.classSeparator),
            textContent: chip.label,
            title: text(words.stateHover, {
                hint: chip.hint,
                dir: pack.dir,
            }),
        }),
        textSpan(classes.tag, pack.tag),
    ]);
}

function renderSourceRow(session, redraw)
{
    const chip = ChoiceChip({
        choices: sourceChoices,
        current: session.source,
        tip: text(words.sourceHover),
        onPick: (value) =>
        {
            applySource(session, value);
            redraw();
        },
    });
    chip.type = InputType.button;
    const cells = [
        textSpan(classes.name, text(words.sourceLabel)),
        chip,
    ];
    if (kindOf(session).showsPin)
    {
        cells.push(textSpan(classes.tag, text(words.release, session.states)));
    }
    return Render({
        tag: DomTag.Div,
        className: classes.row,
    }, cells);
}

function renderFieldControl(field, session)
{
    const options = {
        className: classes.input,
        placeholder: field.placeholder,
        title: field.label,
        value: session.fields[field.id] ?? '',
        onText: (value) =>
        {
            session.fields[field.id] = value;
            session.onChange();
        },
        onCommit: () => session.onCommit(),
        onError: (answer) => session.onBrowseError(answer),
    };
    if (field.path)
    {
        return PathField(options).element;
    }
    const input = Render({
        tag: DomTag.Input,
        type: InputType.text,
        className: classes.input,
        placeholder: field.placeholder,
        value: options.value,
        title: field.label,
    });
    input.addEventListener(DomEvent.Input, () => options.onText(input.value));
    input.addEventListener(DomEvent.Change, options.onCommit);
    return input;
}

function renderFieldRow(field, session)
{
    return Render({
        tag: DomTag.Div,
        className: classes.row,
    }, [
        textSpan(classes.name, field.label),
        renderFieldControl(field, session),
    ]);
}

function renderBody(session, redraw)
{
    return [
        renderSourceRow(session, redraw),
        ...kindOf(session).fields.map((field) => renderFieldRow(field, session)),
        ...session.states.packs.map((pack) => renderPackRow(pack, session)),
    ];
}

function renderHead()
{
    const button = RenderButton({
        label: text(words.fetch),
        value: DialogValues.ok,
        primary: true,
    });
    button.title = text(words.fetchHover);
    const head = Render({
        tag: DomTag.Div,
        className: classes.head,
    }, [
        RenderHeading(text(words.heading)),
        button,
    ]);
    return {
        head,
        button,
    };
}

function showRefusal(message)
{
    return ShowDialog(RenderDialog([
        RenderHeading(text(words.refusedHeading)),
        RenderNote(message),
        RenderActions([
            RenderButton({
                label: text(words.ok),
                value: DialogValues.ok,
                primary: true,
            }),
        ]),
    ]));
}

// Asks the server which pinned zips the folder holds; the packs it lacks are left unticked.
async function readFolder(session)
{
    session.found = null;
    const [folderField] = kindOf(session).fields;
    const folder = (session.fields[folderField.id] ?? '').trim();
    if (folder === '')
    {
        return;
    }
    const query = new URLSearchParams({ [sources.http.folderParam]: folder }).toString();
    const { body } = await requestJson([http.endpoint, query].join(http.queryMarker));
    if (!body.ok)
    {
        return;
    }
    session.found = Object.fromEntries(body.packs.map((pack) => [pack.id, pack]));
    session.selected = new Set(body.packs.filter((pack) => pack.inFolder).map((pack) => pack.id));
}

function logLines(lines, level)
{
    lines.forEach((line) => console[level](line));
}

function focusablesOf(dialog)
{
    return [...dialog.querySelectorAll(kit.modal.focusableSelector)]
        .filter((node) => !node.disabled);
}

// Tab wraps at either end, so the focus stays in the dialog.
function wrapTab(dialog, event)
{
    const focusables = focusablesOf(dialog);
    if (focusables.length === 0)
    {
        return;
    }
    const first = focusables[0];
    const last = focusables.at(-1);
    const leaving = event.shiftKey
        ? document.activeElement === first
        : document.activeElement === last;
    if (!leaving)
    {
        return;
    }
    event.preventDefault();
    const target = event.shiftKey
        ? last
        : first;
    target.focus();
}

// Escape closes an open picker first, then the dialog.
function onDialogKey(dialog, event)
{
    if (event.key === KeyName.Escape)
    {
        event.preventDefault();
        if (OpenMenuAnchor())
        {
            CloseMenu();
            return;
        }
        dialog.close(DialogValues.cancel);
        return;
    }
    if (event.key === KeyName.Tab)
    {
        wrapTab(dialog, event);
    }
}

export class ArtPacksUi
{
    #toast;

    // toast shows one short line.
    constructor({ toast })
    {
        this.#toast = toast;
    }

    async Open()
    {
        const states = await this.#loadStates();
        if (!states)
        {
            return;
        }
        const session = newSession(states);
        const body = Render({ tag: DomTag.Div });
        const { head, button } = renderHead();
        const sync = () =>
        {
            button.disabled = !canFetch(session);
        };
        const redraw = () =>
        {
            body.replaceChildren(...renderBody(session, redraw));
            sync();
        };
        session.onChange = sync;
        session.onBrowseError = (answer) => this.#reportBrowse(answer);
        session.onCommit = async () =>
        {
            if (kindOf(session).listsFolder)
            {
                await readFolder(session).catch(() => undefined);
                redraw();
            }
        };
        redraw();
        const dialog = RenderDialog([
            head,
            body,
            RenderActions([
                RenderButton({
                    label: text(words.close),
                    value: DialogValues.cancel,
                    validates: false,
                }),
            ]),
        ]);
        dialog.classList.add(classes.dialog);
        dialog.addEventListener(DomEvent.KeyDown, (event) => onDialogKey(dialog, event));
        const result = await ShowDialog(dialog);
        if (result.value === DialogValues.ok)
        {
            await this.#fetch(session);
        }
    }

    async #loadStates()
    {
        try
        {
            const { body } = await requestJson(http.endpoint);
            if (!body.ok)
            {
                throw new Error(body.error);
            }
            return body;
        }
        catch (error)
        {
            this.#toast(text(words.loadFailed, { message: error.message }));
            return null;
        }
    }

    async #fetch(session)
    {
        const request = buildRequest(session);
        console[ui.logLevels.info](text(words.started, {
            packs: request[ui.request.packs].join(sources.limits.packSeparator),
            source: kindOf(session).label,
        }));
        try
        {
            const { body } = await requestJson(http.fetchEndpoint, postOptions(request));
            await this.#report(body);
        }
        catch (error)
        {
            await this.#fail(error.message);
        }
    }

    async #report(body)
    {
        if (body.error)
        {
            await this.#fail(body.error);
            return;
        }
        logLines(body.lines, body.ok
            ? ui.logLevels.info
            : ui.logLevels.error);
        console[ui.logLevels.info](text(words.finished, { summary: body.summary }));
        this.#toast(text(body.ok
            ? words.doneToast
            : words.failedToast));
    }

    async #fail(message)
    {
        console[ui.logLevels.error](text(words.failed, { message }));
        this.#toast(text(words.failedToast));
        await showRefusal(message);
    }

    #reportBrowse(answer)
    {
        if (answer.cancelled)
        {
            return;
        }
        this.#toast(text(words.browseFailed, { message: answer.error }));
    }
}
