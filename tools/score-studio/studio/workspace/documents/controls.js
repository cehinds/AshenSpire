import config from './documents.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { Preferences } from './model.js';

const {
    attributes,
    classes,
    defaults,
    events,
    labels,
    props,
    symbols,
    types,
    words,
} = config;

/**
 * Build a keyboard accessible button with a descriptive name.
 * @param {string} label Accessible control name.
 * @param {Function} run Click handler.
 * @param {string} text Short caption.
 * @returns {HTMLElement} Button element.
 */
export function Control(
    label,
    run,
    text = label,
)
{
    const node = El(
        types.button,
        classes.button,
        text,
    );
    node.type = types.button;
    node.title = label;
    node.setAttribute(attributes.label, label);
    node.addEventListener(events.click, run);
    return node;
}

/**
 * Create a named selector with stable option identifiers.
 * @param {string} label Accessible selector name.
 * @param {object} options Available options.
 * @param {string} value Selected identifier.
 * @param {Function} run Handles the new value.
 * @returns {HTMLSelectElement} Populated selector.
 */
export function Choices(
    label,
    options,
    value,
    run,
)
{
    const node = El(types.select, classes.mode);
    node.setAttribute(attributes.label, label);
    node.title = label;
    for (const [key, name] of Object.entries(options))
    {
        const option = El(
            types.option,
            '',
            name,
        );
        option.value = key;
        node.append(option);
    }
    node.value = value;
    node.addEventListener(events.change, () => run(node.value));
    return node;
}

/**
 * Recover valid stored settings or the application defaults.
 * @returns {object} Resolved settings or editor callbacks.
 */
export function ReadPreferences()
{
    try
    {
        return Preferences(JSON.parse(localStorage.getItem(config.storage)));
    }
    catch
    {
        return Preferences();
    }
}

/**
 * Preview the workspace style and optionally persist the settings.
 * @param {HTMLElement} frame Workspace container.
 * @param {object} prefs Validated settings.
 * @param {boolean} persist Save after applying.
 */
export function Appearance(
    frame,
    prefs,
    persist = false,
)
{
    const {
        density,
        theme,
        scale,
        contrast,
        motion,
    } = prefs;
    const shape = config.density[density];
    frame.setAttribute(props.density, density);
    frame.style.setProperty(props.text, scale + symbols.pixel);
    frame.style.setProperty(props.height, shape.height + symbols.pixel);
    frame.style.setProperty(props.indent, shape.gap + symbols.pixel);
    frame.style.setProperty(props.accent, theme);
    frame.classList.toggle(props.reduce, motion);
    frame.classList.toggle(classes.section, contrast);
    if (persist)
    {
        try
        {
            localStorage.setItem(config.storage, JSON.stringify(prefs));
        }
        catch
        {
            // Storage may be blocked. Keep the active workspace usable.
        }
    }
}

function field(
    parent,
    label,
    control,
)
{
    const row = El(types.label);
    row.append(
        El(
            types.div,
            '',
            label,
        ),
        control,
    );
    parent.append(row);
}

function optionField(
    parent,
    label,
    type,
    value,
    update,
    bounds,
)
{
    const node = El(types.input);
    node.type = type;
    const check = type === types.checkbox;
    if (bounds)
    {
        node.min = bounds.min;
        node.max = bounds.max;
    }
    node.value = value;
    node.checked = Boolean(value);
    node.oninput = () =>
    {
        const value = type === types.range
            ? node.valueAsNumber
            : node.value;
        update(
            check
                ? node.checked
                : value,
        );
    };
    field(
        parent,
        label,
        node,
    );
    return node;
}

/**
 * Restore saved values when a preview closes without confirmation.
 * @param {HTMLElement} frame Workspace container.
 * @param {HTMLElement} box Settings form.
 * @param {Function} apply Commit preferences.
 * @returns {object} Resolved settings or editor callbacks.
 */
export function EditPreferences(
    frame,
    box,
    apply,
)
{
    const form = El(types.section, classes.settings);
    box.append(form);
    let saved = false;
    let draft = ReadPreferences();
    const preview = () => Appearance(frame, draft);
    const render = () =>
    {
        renderPreferences(
            form,
            draft,
            preview,
        );
        form.append(Control(words.defaults, () =>
        {
            draft = { ...defaults };
            render();
            preview();
        }));
    };
    render();
    return {
        read()
        {
            saved = true;
            apply(draft);
            return draft;
        },
        canClose: () => saved || restoreAppearance(frame),
        focus: () => form.querySelector(types.select).focus(),
    };
}

function restoreAppearance(frame)
{
    Appearance(frame, ReadPreferences());
    return true;
}
function preferenceFields(
    form,
    draft,
    preview,
)
{
    const densities = Object.fromEntries(
        Object.entries(config.density).map(([key, shape]) => [key, shape.name]),
    );
    const scale = El(types.div);
    scale.textContent = draft.scale + symbols.pixel;
    function setter(key)
    {
        return value =>
        {
            draft[key] = value;
            scale.textContent = draft.scale + symbols.pixel;
            preview();
        };
    }
    for (const [key, values] of Object.entries({ density: densities, placement: config.modes }))
    {
        field(
            form,
            labels[key],
            Choices(
                labels[key],
                values,
                draft[key],
                setter(key),
            ),
        );
    }
    visualOptions(
        form,
        draft,
        setter,
        scale,
    );
}

function visualOptions(
    form,
    draft,
    setter,
    scale,
)
{
    const controls = {
        scale: types.range,
        theme: types.color,
        contrast: types.checkbox,
        motion: types.checkbox,
    };
    for (const [key, type] of Object.entries(controls))
    {
        const bounds = type === types.range
            ? config.bounds
            : undefined;
        optionField(
            form,
            labels[key],
            type,
            draft[key],
            setter(key),
            bounds,
        );
        if (bounds)
        {
            form.lastChild.append(scale);
        }
    }
}

function renderPreferences(
    form,
    draft,
    preview,
)
{
    form.replaceChildren(El(
        types.div,
        '',
        labels.help,
    ));
    preferenceFields(
        form,
        draft,
        preview,
    );
}
