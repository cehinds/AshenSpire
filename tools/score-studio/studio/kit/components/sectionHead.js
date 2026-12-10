// One row for the top of a section: the title with a dirty mark or a Saved flash after it, and
// on the right the code toggle, a Save split button, a + and a ⋮. The caller passes the words and
// binds what each control does.
import config from './sectionHead.json' with { type: 'json' };
import { EscapeHtml } from '../../studioCore.js';
import { ButtonHtml } from './button.js';
import { PaneHeadHtml, SpanHtml } from './pane.js';
import { SaveSplitButtonHtml, OpenSaveSplitMenu } from './saveSplitButton.js';
import { DomEvent } from '../dom.js';

const CLASSES = config.classes;
const DATA = config.dataKeys;
const ACTIONS = config.actions;
const SELECTORS = config.selectors;

function markTexts({ flags, text })
{
    return {
        mark: flags.isDirty
            ? text.dirtyMark
            : '',
        saved: flags.isSaved
            ? text.savedFlash
            : '',
    };
}

// The mark and the Saved flash are always drawn, empty when not shown, so a refresh only sets text.
function titleHtml({ title, flags, text })
{
    const marks = markTexts({
        flags,
        text,
    });
    return [
        SpanHtml({
            className: CLASSES.title,
            content: EscapeHtml(title),
        }),
        SpanHtml({
            className: CLASSES.mark,
            content: EscapeHtml(marks.mark),
        }),
        SpanHtml({
            className: CLASSES.saved,
            content: EscapeHtml(marks.saved),
        }),
    ].join('');
}

function toolButtonHtml(action, glyph, tip)
{
    return ButtonHtml({
        variant: config.variant,
        label: glyph,
        title: tip,
        data: { [DATA.headAction]: action },
    });
}

function saveHtml(save, flags)
{
    if (!save)
    {
        return '';
    }
    return SaveSplitButtonHtml({
        label: save.label,
        menuLabel: save.menuLabel,
        saveTip: save.saveTip,
        menuTip: save.menuTip,
        mainData: { [DATA.headAction]: ACTIONS.save },
        menuData: { [DATA.headAction]: ACTIONS.saveMenu },
        mainDisabled: !flags.isDirty || flags.isSaving,
    });
}

/**
 * The head row. flags: isDirty, isSaved, isSaving. save, add and menu are { label/glyph, tip }
 * objects or null to leave that control out; codeHtml is the section's </> toggle.
 */
export function SectionHeadHtml({
    id,
    title,
    text,
    flags,
    codeHtml = '',
    save = null,
    add = null,
    menu = null,
})
{
    return PaneHeadHtml({
        className: CLASSES.head,
        headingHtml: titleHtml({
            title,
            flags,
            text,
        }),
        actions: SpanHtml({
            className: CLASSES.tools,
            content: [
                codeHtml,
                saveHtml(save, flags),
                add
                    ? toolButtonHtml(ACTIONS.add, add.glyph, add.tip)
                    : '',
                menu
                    ? toolButtonHtml(ACTIONS.menu, menu.glyph, menu.tip)
                    : '',
            ],
        }),
        data: { [DATA.headId]: id },
    });
}

function setText(element, text)
{
    if (element && element.textContent !== text)
    {
        element.textContent = text;
    }
}

/**
 * Brings a head already on the page up to date in place: the title, the dirty mark, the Saved
 * flash and whether Save can be pressed. No node is replaced, so nothing needs binding again.
 */
export function UpdateSectionHead(head, { title, flags, text })
{
    const marks = markTexts({
        flags,
        text,
    });
    setText(head.querySelector(SELECTORS.title), title);
    setText(head.querySelector(SELECTORS.mark), marks.mark);
    setText(head.querySelector(SELECTORS.saved), marks.saved);
    const save = head.querySelector(SELECTORS.save);
    if (save)
    {
        save.disabled = !flags.isDirty || flags.isSaving;
    }
}

/**
 * Binds the head of section `id` under host. handlers: onSave(), saveEntries(), onAdd(),
 * menuEntries(); a control with no handler does nothing.
 */
export function BindSectionHead(host, id, handlers)
{
    const head = host.querySelector(SELECTORS.headTemplate.replace(SELECTORS.idToken, id));
    head?.addEventListener(DomEvent.Click, (event) =>
    {
        const button = event.target.closest(SELECTORS.action);
        const action = button?.dataset[config.datasetNames.headAction];
        const run = {
            [ACTIONS.save]: () => handlers.onSave?.(),
            [ACTIONS.saveMenu]: () => OpenSaveSplitMenu(button, handlers.saveEntries),
            [ACTIONS.add]: () => handlers.onAdd?.(),
            [ACTIONS.menu]: () => OpenSaveSplitMenu(button, handlers.menuEntries),
        }[action];
        run?.();
    });
}
