// The icon strip of an entry's head: Load, Export and the </> menu (edit the JSON here, open it in
// Code, or open the code that reads it). Words, glyphs and the code places come from config.
import names from './domNames.json' with { type: 'json' };
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { BindMenu } from '../studio/workspace/kit/menu.js';
import { Button } from './dom.js';

const ARIA_LABEL = names.ariaLabel;
const ARIA_HAS_POPUP = names.ariaHasPopup;
const NO_ACTION = () => undefined;
const PATH_SEPARATOR = names.pathSeparator;
const LAST = -1;
const NO_PLACES = [];

function fileName(path)
{
    return path.split(PATH_SEPARATOR).at(LAST);
}

/** A small icon button: the glyph shows, the word names it for hover and screen readers. */
export function IconButton(className, glyph, word, onClick = NO_ACTION, title = word)
{
    const button = Button(
        glyph,
        className,
        onClick,
        title,
    );
    button.setAttribute(ARIA_LABEL, word);
    return button;
}

function fileRow({
    ui,
    config,
    entry,
    setStatus,
})
{
    const { text, glyphs } = ui;
    const file = entry.file ?? config.file;
    return {
        icon: glyphs.file,
        label: [text.codeOpenFile, fileName(file)].join(names.fileTitleJoin),
        tip: FillTemplate(text.codeOpenFileTitle, { file }),
        run: async () =>
        {
            const { OpenFileInCode } = await import('./entryCodeOpen.js');
            const opened = await OpenFileInCode(file, entry.jsonKeys);
            if (!opened)
            {
                setStatus?.(FillTemplate(text.codeMissing, { file }), true);
            }
        },
    };
}

function readerRow({
    ui,
    place,
    setStatus,
})
{
    const { text, glyphs } = ui;
    return {
        icon: glyphs.reader,
        label: place.label ?? place.find,
        hint: fileName(place.file),
        tip: FillTemplate(text.codeReaderTitle, place),
        run: async () =>
        {
            const { OpenSourceAt } = await import('../studio/workspace/nav/navCode.js');
            const result = await OpenSourceAt({
                file: place.file,
                anchor: {
                    mode: names.symbolMode,
                    name: place.find,
                },
            });
            if (!result.opened)
            {
                setStatus?.(FillTemplate(text.codeMissing, { file: place.file }), true);
            }
        },
    };
}

/** The rows of the </> menu for an entry: its JSON here, its file in Code, and its readers. */
export function CodeMenuEntries(context)
{
    const {
        ui,
        config,
        isJsonShown,
        onToggleJson,
        setStatus,
    } = context;
    const { text, glyphs } = ui;
    const places = config.code ?? NO_PLACES;
    const readers = places.length
        ? places.map((place) => readerRow({
            ui,
            place,
            setStatus,
        }))
        : [{ head: text.codeNoneMapped }];
    return [
        {
            icon: isJsonShown
                ? glyphs.checked
                : glyphs.unchecked,
            label: text.codeEditHere,
            tip: text.codeEditHereTitle,
            run: onToggleJson,
        },
        fileRow(context),
        { head: text.codeReadersHead },
        ...readers,
    ];
}

/** The </> button; it opens the menu of CodeMenuEntries, built fresh on each press. */
export function CodeMenuButton(context)
{
    const { ui, isJsonShown } = context;
    const button = IconButton(
        ui.classes.codeButton,
        ui.glyphs.code,
        ui.text.codeMenu,
        NO_ACTION,
        ui.text.codeMenuTitle,
    );
    button.setAttribute(ARIA_HAS_POPUP, names.trueText);
    BindMenu(button, () => CodeMenuEntries({
        ...context,
        isJsonShown: isJsonShown(),
    }));
    return button;
}
