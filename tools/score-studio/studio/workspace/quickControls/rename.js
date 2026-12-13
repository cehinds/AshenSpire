import config from './config.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, InputType, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';

const { classes, rename: words } = config;
const localEvents = [
    DomEvent.Click,
    DomEvent.DoubleClick,
    DomEvent.PointerDown,
    DomEvent.MouseDown,
];
let active;

function command(
    name,
    symbol,
    run,
)
{
    const button = El(
        DomTag.Button,
        classes.button,
        symbol,
    );
    button.type = InputType.button;
    button.title = name;
    button.setAttribute(DomAttr.ariaLabel, name);
    button.onclick = run;
    return button;
}

function actions(
    anchor,
    field,
    editor,
    commit,
)
{
    function close(restore = true)
    {
        if (active !== close)
        {
            return;
        }
        active = null;
        editor.remove();
        anchor.classList.remove(classes.editing);
        if (restore)
        {
            anchor.focus({ preventScroll: true });
        }
    }
    function save()
    {
        const next = field.value.trim();
        if (!next)
        {
            field.setCustomValidity(words.missing);
            field.reportValidity();
            return;
        }
        if (active === close && anchor.isConnected)
        {
            close();
            commit(next);
        }
    }
    return { close, save };
}

function bindings(
    editor,
    field,
    commands,
)
{
    field.oninput = () => field.setCustomValidity('');
    editor.onkeydown = event =>
    {
        event.stopPropagation();
        if (event.isComposing)
        {
            return;
        }
        if (event.key === KeyName.Escape || event.key === KeyName.Enter && event.target === field)
        {
            event.preventDefault();
            (event.key === KeyName.Escape
                ? commands.close
                : commands.save)();
        }
    };
    editor.onfocusout = () => queueMicrotask(() =>
    {
        if (!editor.contains(document.activeElement))
        {
            commands.close(false);
        }
    });
    for (const type of localEvents)
    {
        editor.addEventListener(type, event => event.stopPropagation());
    }
}

/**
 * Rename a record where it was selected. Only explicit confirmation mutates the project.
 * @param {HTMLElement} anchor Gallery tile or Explorer row.
 * @param {string} initial Display name.
 * @param {Function} commit Native rename command bound to the target id.
 */
export function InlineName(
    anchor,
    initial,
    commit,
)
{
    active?.(false);
    const editor = El(DomTag.Div, classes.rename);
    const field = El(DomTag.Input, classes.value);
    field.setAttribute(DomAttr.ariaLabel, words.name);
    field.value = initial;
    const commands = actions(
        anchor,
        field,
        editor,
        commit,
    );
    active = commands.close;
    editor.append(field, ...buttons(commands));
    bindings(
        editor,
        field,
        commands,
    );
    anchor.classList.add(classes.editing);
    anchor.append(editor);
    field.focus();
    field.select();
}

function buttons(commands)
{
    return [
        command(
            words.confirm,
            words.save,
            commands.save,
        ),
        command(
            words.cancel,
            words.discard,
            commands.close,
        ),
    ];
}
