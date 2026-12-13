import library from '../settingsLibrary/library.json' with { type: 'json' };
import { StudioActiveGame, WorldPresetSchema as schema } from '../../../engineAdapter.js';
import { ContentApi } from '../../../contentEditor/contentApi.js';
import routes from '../../../contentEditor/contentApi.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import config from './profiles.json' with { type: 'json' };
import surfaces from './documents.json' with { type: 'json' };
import {
    Button,
    CanDiscard,
    Feedback,
    Field,
    Group,
    Input,
    Report,
    Select,
} from '../authorControls.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { El } from '../kit/el.js';
import { ChoiceProblems, ProfileDiff, ProfileHistory } from './profileModel.js';

const {
    words,
    classes,
    options,
} = config;
const { attributes, types } = surfaces;

function gamePath(path)
{
    return library.game + StudioActiveGame.game + library.slash + path;
}

async function readSources(api)
{
    const files = Object.entries(config.sources);
    const read = async path => JSON.parse(await api.ReadFile(gamePath(path)));
    const [
        text,
        defaults,
        regions,
    ] = await Promise.all([
        api.ReadFile(gamePath(config.path)),
        Promise.all(files.map(async ([name, [file, key]]) =>
        {
            const value = await read(file);
            return [
                name,
                key
                    ? value[key]
                    : value,
            ];
        })),
        Promise.all(config.pools.map(read)),
    ]);
    const data = JSON.parse(text);
    const issues = ChoiceProblems(
        data,
        regions.flat().filter(row => config.allowedPools.includes(row.pool)),
        Object.fromEntries(defaults).lore,
    );
    if (issues.length)
    {
        throw new Error(issues.join(author.line));
    }
    return {
        api,
        text,
        history: new ProfileHistory(data),
        defaults: Object.fromEntries(defaults),
        encounters: regions.flat().filter(row => config.allowedPools.includes(row.pool)),
    };
}

function encounterList(
    view,
    field,
    selected,
    update,
)
{
    const section = El(config.details, classes.block);
    section.append(El(
        config.summary,
        '',
        [field.label, selected.length].join(schema.join),
    ));
    for (const row of view.encounters)
    {
        const check = Input(row.id, types.checkbox);
        check.checked = selected.includes(row.id);
        check.onchange = () =>
        {
            const excluded = [...section.querySelectorAll(types.input)].filter(node => node.checked)
                .map(node => node.value);
            update(
                excluded.length
                    ? excluded
                    : undefined,
            );
            section.firstChild.textContent = [field.label, excluded.length].join(schema.join);
        };
        section.append(Field(
            [
                row.seat,
                row.pool,
                row.id,
                row.enemies?.join(config.join),
            ].join(schema.join),
            check,
        ));
    }
    return section;
}

function overrideField(
    view,
    name,
    field,
)
{
    const { mode, key } = field;
    const value = view.history.value.profiles[mode][name][key];
    const base = view.defaults[field.table]?.[key];
    const update = writeOverride.bind(null, {
        view,
        mode,
        name,
        key,
    });
    if (field.type === schema.passages)
    {
        return passages({
            field,
            update,
            source: view.defaults[field.table],
            value,
        });
    }
    if (field.type === schema.ids)
    {
        return encounterList(
            view,
            field,
            value ?? [],
            update,
        );
    }
    return scalarField(
        field,
        base,
        value,
        update,
    );
}

function layer(
    view,
    mode,
    title,
)
{
    const node = El(types.section, classes.column);
    const { history } = view;
    const profiles = history.value.profiles[mode];
    const active = history.value.active[mode];
    const names = Object.keys(profiles).map(value => ({ label: value, value }));
    const picker = Select([{
        label: options.base,
        value: '',
    }, ...names], active);
    changeLayer(
        view,
        picker,
        mode,
    );

    layerTools(
        view,
        mode,
        active,
        profiles,
        node,
        title,
        picker,
    );
    layerBody(
        view,
        node,
        mode,
        active,
    );
    return node;
}

function status(view)
{
    const { history, busy } = view;
    const problems = ChoiceProblems(
        history.value,
        view.encounters,
        view.defaults.lore,
    );
    view.undo.disabled = busy || !history.past.length;
    view.redo.disabled = busy || !history.future.length;
    view.reset.disabled = busy || !history.dirty;
    view.save.disabled = busy || !history.dirty || problems.length > 0;
    const count = ProfileDiff(
        history.saved,
        history.value,
        view.defaults,
    ).length;
    const summary = count
        ? [words.changed, count].join(schema.join)
        : words.clean;
    Report(
        view.status,
        problems.join(schema.join) || summary,
        Boolean(problems.length),
    );
}

function render(view)
{
    view.layers.replaceChildren(
        ...Object.entries(schema.modes).map(([key, title]) =>
            layer(
                view,
                key,
                title,
            )
        ),
    );
    status(view);
}

async function save(view)
{
    const changes = ProfileDiff(
        view.history.saved,
        view.history.value,
        view.defaults,
    );
    if (
        !changes.length || view.busy
        || ChoiceProblems(
            view.history.value,
            view.encounters,
            view.defaults.lore,
        ).length
    )
    {
        return;
    }
    const confirm = await Modal({
        title: words.changes,
        text: changes.map(([
            key,
            old,
            next,
        ]) => [key, [old, next].join(config.arrow)].join(schema.join)).join(author.line),
        confirm: words.save,
    });
    if (!confirm)
    {
        return;
    }
    await persist(view);
}

function fill(box, source)
{
    const view = {
        ...source,
        status: Feedback(),
        layers: El(types.div, classes.tiles),
    };
    controls(view);
    box.append(view.body);
    render(view);
    const guard = event =>
    {
        if (view.history.dirty || view.busy)
        {
            event.preventDefault();
        }
    };
    window.addEventListener(DomEvent.BeforeUnload, guard);
    return {
        read: () => null,
        actions: view.save,
        feedback: view.status,
        dispose: () => window.removeEventListener(DomEvent.BeforeUnload, guard),
        canClose: () => !view.busy && CanDiscard(view, view.history.dirty),
        focus(button, cancel)
        {
            view.cancel = cancel;
            view.layers.querySelector(types.select).focus();
        },
    };
}

/**
 * Load the active game’s world preset editor.
 * @returns {Promise} Editor completion.
 */
export async function OpenPresets()
{
    try
    {
        const source = await readSources(new ContentApi(routes));
        return await CustomModal({
            documentKey: surfaces.ids.profiles,
            title: surfaces.words.profiles,
            text: words.intro,
            confirm: author.words.close,
            cancelLabel: '',
            fill: box => fill(box, source),
        });
    }
    catch (error)
    {
        return Modal({ title: surfaces.words.profiles, text: error.message });
    }
}

function controls(view)
{
    const step = undo =>
    {
        view.history.Step(undo);
        render(view);
    };
    view.undo = Button(author.words.undo, () => step(true));
    view.redo = Button(author.words.redo, () => step(false));
    view.reset = Button(words.restore, () =>
    {
        view.history.Update(data => Object.assign(data, structuredClone(view.history.saved)));
        render(view);
    });
    view.save = Button(
        words.review,
        () => save(view),
        author.classes.primary,
    );
    const style = Button(
        words.style,
        async () => (await import('../worldStyles.js')).OpenWorldStyles(),
    );
    view.body = El(types.div, surfaces.classes.settings);
    view.body.append(
        Group(
            view.undo,
            view.redo,
            view.reset,
            style,
        ),
        view.layers,
    );
}

async function persist(view)
{
    const text = JSON.stringify(
        view.history.value,
        null,
        author.indent,
    ) + author.line;
    view.busy = view.body.inert = true;
    status(view);
    let error;
    try
    {
        await view.api.SaveFile(
            gamePath(config.path),
            text,
            view.text,
        );
        view.text = text;
        view.history.saved = view.history.value;
    }
    catch (problem)
    {
        error = problem.message;
    }
    finally
    {
        view.busy = view.body.inert = false;
        status(view);
        Report(
            view.status,
            error || words.saved,
            Boolean(error),
        );
    }
}

function layerBody(
    view,
    node,
    mode,
    active,
)
{
    const { history } = view;
    if (active)
    {
        for (const field of schema.fields.filter(row => row.mode === mode))
        {
            node.append(overrideField(
                view,
                active,
                field,
            ));
        }
        removeLayer(
            view,
            mode,
            node,
            active,
        );
    }
    else
    {
        node.append(El(
            DomTag.Span,
            author.classes.hint,
            words.explain,
        ));
    }
}

function layerTools(
    view,
    mode,
    active,
    profiles,
    node,
    title,
    picker,
)
{
    const { input, create } = newLayer(
        view,
        mode,
        active,
        profiles,
    );
    const add = El(config.details, classes.block);
    add.append(
        El(
            config.summary,
            '',
            words.new,
        ),
        Field(words.name, input),
        Button(words.create, () => create(false)),
    );
    if (active)
    {
        add.append(Button(words.copy, () => create(true)));
    }
    node.append(
        El(
            DomTag.Strong,
            classes.head,
            title,
        ),
        Field(words.current, picker),
        add,
    );
}

function newLayer(
    view,
    mode,
    active,
    profiles,
)
{
    const { history } = view;
    const input = Input('');
    input.maxLength = config.maxTitle;
    input.placeholder = words.name;
    function create(copy)
    {
        const name = input.value.trim();
        if (!name || config.forbidden.includes(name) || Object.hasOwn(profiles, name))
        {
            Report(
                view.status,
                schema.errors.name,
                true,
            );
            input.focus();
            return;
        }
        history.Update(data =>
        {
            data.profiles[mode][name] = copy
                ? structuredClone(profiles[active])
                : {};
            data.active[mode] = name;
        });
        render(view);
    }
    return { input, create };
}

function numeric(
    field,
    base,
    value,
    update,
)
{
    const { label } = field;
    const input = Input(value ?? '', config.numeric);
    input.min = field.min;
    input.max = field.max;
    input.placeholder = [options.original, base].join(schema.join);
    input.title = [field.min, field.max].join(config.dash);
    input.oninput = () =>
        update(
            input.value
                ? input.valueAsNumber
                : undefined,
        );
    return Field(label, input);
}

function yesNo(
    label,
    base,
    value,
    update,
)
{
    const inherited = inheritedLabel(base);
    const input = Select(
        [
            {
                label: inherited,
                value: '',
            },
            {
                label: options.yes,
                value: attributes.true,
            },
            {
                label: options.no,
                value: attributes.false,
            },
        ],
        value === undefined
            ? ''
            : String(value),
    );
    input.onchange = () =>
        update(
            input.value
                ? input.value === attributes.true
                : undefined,
        );
    return Field(label, input);
}

function writeOverride({
    view,
    mode,
    name,
    key,
}, value)
{
    view.history.Update(data =>
    {
        const profile = data.profiles[mode][name];
        if (value === undefined)
        {
            delete profile[key];
        }
        else
        {
            profile[key] = value;
        }
    });
    status(view);
}

function inheritedLabel(base)
{
    const inherited = base === undefined
        ? options.original
        : [
            options.original,
            base
                ? options.yes
                : options.no,
        ].join(schema.join);
    return inherited;
}

function removeLayer(
    view,
    mode,
    node,
    active,
)
{
    const { history } = view;
    node.append(Button(words.remove, async () =>
    {
        if (
            await Modal({
                title: words.delete,
                text: active,
                danger: true,
            })
        )
        {
            history.Update(data =>
            {
                delete data.profiles[mode][active];
                data.active[mode] = '';
            });
            render(view);
        }
    }));
}

function changeLayer(
    view,
    picker,
    mode,
)
{
    const { history } = view;
    picker.onchange = () =>
    {
        history.Update(data =>
        {
            data.active[mode] = picker.value;
        });
        render(view);
    };
}

function scalarField(
    field,
    base,
    value,
    update,
)
{
    const { label } = field;
    if (field.type === schema.boolean)
    {
        return yesNo(
            label,
            base,
            value,
            update,
        );
    }
    return numeric(
        field,
        base,
        value,
        update,
    );
}

function passages(options)
{
    const { field, source } = options;
    const section = El(config.details, classes.block);
    const title = El(config.summary);
    const ids = Object.keys(source);
    const overrides = { ...options.value };
    const picker = Select(
        ids.map(id => ({ label: id, value: id })),
        Object.keys(overrides)[0] ?? ids[0],
    );
    const area = El(config.textarea, classes.line);
    area.maxLength = field.max;
    const draw = () =>
    {
        area.value = overrides[picker.value] ?? source[picker.value];
        title.textContent = [field.label, Object.keys(overrides).length].join(schema.join);
    };
    const commit = wirePassage({
        overrides,
        ...options,
        picker,
        area,
        draw,
    });
    const revert = Button(words.revert, () => commit(source[picker.value]));
    section.append(
        title,
        Field(words.passage, picker),
        Field(words.prose, area),
        revert,
    );
    draw();
    return section;
}

function editPassage({
    overrides,
    source,
    id,
    text,
    update,
})
{
    if (text === source[id])
    {
        delete overrides[id];
    }
    else
    {
        overrides[id] = text;
    }
    update(
        Object.keys(overrides).length
            ? { ...overrides }
            : undefined,
    );
}

function wirePassage(context)
{
    const {
        picker,
        area,
        draw,
    } = context;

    const commit = text =>
    {
        editPassage({
            ...context,
            id: picker.value,
            text,
        });
        draw();
    };
    picker.onchange = draw;
    area.onchange = () => commit(area.value);
    return commit;
}
