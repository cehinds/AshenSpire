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

function titleHtml({ title, flags, text })
{
    return [
        EscapeHtml(title),
        flags.isDirty
            ? SpanHtml({
                className: CLASSES.mark,
                content: EscapeHtml(text.dirtyMark),
            })
            : '',
        flags.isSaved
            ? SpanHtml({
                className: CLASSES.saved,
                content: EscapeHtml(text.savedFlash),
            })
            : '',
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
