// A path field for any Studio form: a text input and a Browse button that opens the host's
// folder dialog (folderPicker.js) and fills the input with the chosen path. The caller owns the
// value; it hears each typed or browsed text and each commit (a change, or a finished browse).
import {
    DomEvent,
    DomTag,
} from '../../studio/kit/dom.js';
import { StudioText } from '../../studioText.js';
import {
    Button,
    El,
    TextInput,
} from '../dom.js';
import { ChooseFolder } from './folderPicker.js';
import words from './pathField.json' with { type: 'json' };

const { classes } = words;
const EMPTY_PATH = '';

function text(key)
{
    return StudioText([words.textBase, key].join(words.textSeparator));
}

function fillFrom(answer, input, handlers)
{
    if (!answer.ok)
    {
        handlers.onError?.(answer);
        return;
    }
    input.value = answer.path;
    handlers.onText?.(answer.path);
    handlers.onCommit?.(answer.path);
}

/**
 * Builds the field. options: value, placeholder, title, className (replaces the input class),
 * onText(text), onCommit(text), onError(answer), choose (replaces ChooseFolder, for tests).
 * Returns { element, input }.
 */
export function PathField(options = {})
{
    const handlers = options;
    const choose = options.choose ?? ChooseFolder;
    const input = TextInput(
        options.value ?? EMPTY_PATH,
        (value) => handlers.onText?.(value),
        { className: options.className ?? classes.input },
    );
    input.placeholder = options.placeholder ?? EMPTY_PATH;
    input.title = options.title ?? EMPTY_PATH;
    input.addEventListener(DomEvent.Change, () => handlers.onCommit?.(input.value));
    const browse = Button(
        text(words.words.browse),
        classes.browse,
        async () => fillFrom(await choose(input.value), input, handlers),
        text(words.words.browseHover),
    );
    const element = El(DomTag.Div, { className: classes.wrap }, [input, browse]);
    return {
        element,
        input,
    };
}
