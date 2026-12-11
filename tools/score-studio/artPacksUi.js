// File > Art packs…: choose where the art packs come from and fetch them. One dense row per pack
// (checkbox, name, state chip, tag), a source picker, and a Fetch button in the head. Progress and
// the result go to the console, which the Output pane collects. Words: studioText/artPacks.json.
import ui from './artPacksUi.json' with { type: 'json' };
import sources from './studio/artSources.json' with { type: 'json' };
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
} from './studio/kit/dom.js';
import { ChoiceChip } from './studio/workspace/inspector/choiceChip.js';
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
    };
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

function renderPackRow(pack, session)
{
    const label = sources.packs.find((entry) => entry.id === pack.id).label;
    const state = sources.states[pack.state];
    const box = Render({
        tag: DomTag.Input,
        type: InputType.checkbox,
        checked: session.selected.has(pack.id),
        title: text(words.packHover, { label }),
    });
    box.addEventListener(DomEvent.Change, () =>
    {
        if (box.checked)
        {
            session.selected.add(pack.id);
            return;
        }
        session.selected.delete(pack.id);
    });
    return Render({
        tag: DomTag.Div,
        className: classes.row,
    }, [
        box,
        Render({
            tag: DomTag.Span,
            className: classes.name,
            textContent: label,
        }),
        Render({
            tag: DomTag.Span,
            className: [classes.state, classes.stateIs + pack.state].join(ui.classSeparator),
            textContent: state.label,
            title: text(words.stateHover, {
                hint: state.hint,
                dir: pack.dir,
            }),
        }),
        Render({
            tag: DomTag.Span,
            className: classes.tag,
            textContent: pack.tag,
        }),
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
            session.source = value;
            redraw();
        },
    });
    chip.type = InputType.button;
    return Render({
        tag: DomTag.Div,
        className: classes.row,
    }, [
        Render({
            tag: DomTag.Span,
            className: classes.name,
            textContent: text(words.sourceLabel),
        }),
        chip,
        Render({
            tag: DomTag.Span,
            className: classes.tag,
            textContent: text(words.release, session.states),
        }),
    ]);
}

function renderFieldRow(field, session)
{
    const input = Render({
        tag: DomTag.Input,
        type: InputType.text,
        className: classes.input,
        placeholder: field.placeholder,
        value: session.fields[field.id] ?? '',
        title: field.label,
    });
    input.addEventListener(DomEvent.Input, () =>
    {
        session.fields[field.id] = input.value;
    });
    return Render({
        tag: DomTag.Div,
        className: classes.row,
    }, [
        Render({
            tag: DomTag.Span,
            className: classes.name,
            textContent: field.label,
        }),
        input,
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
    const fetchButton = RenderButton({
        label: text(words.fetch),
        value: DialogValues.ok,
        primary: true,
    });
    fetchButton.title = text(words.fetchHover);
    return Render({
        tag: DomTag.Div,
        className: classes.head,
    }, [
        RenderHeading(text(words.heading)),
        fetchButton,
    ]);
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

function logLines(lines, level)
{
    lines.forEach((line) => console[level](line));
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
        const redraw = () => body.replaceChildren(...renderBody(session, redraw));
        redraw();
        const dialog = RenderDialog([
            renderHead(),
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
}
