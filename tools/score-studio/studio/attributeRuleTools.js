// The tools on a triggered rule's row: a dirty mark or Saved flash, a Save split button (Save, and
// a menu to export or import the rule) and a ⋮ menu (Copy, Remove, Copy JSON). The page says what
// each does through `context`; the rule builder puts the html on the row and sends the clicks.
import config from './attributeRuleTools.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import { Toast } from './toast.js';
import { EscapeHtml } from './studioCore.js';
import { ButtonHtml } from './kit/components/button.js';
import { SpanHtml } from './kit/components/pane.js';
import {
    OpenSaveSplitMenu,
    SaveSplitButtonHtml,
} from './kit/components/saveSplitButton.js';
import {
    DownloadJson,
    PickTextFile,
} from './attributeSaveUi.js';

const WORDS = config.words;
const ACTIONS = config.actions;
const DATA_KEY = config.dataKeys.action;

function text(name, group = null, tokens = undefined)
{
    const parts = [config.textPath];
    if (group)
    {
        parts.push(group);
    }
    parts.push(name);
    return SystemsText(parts.join(config.pathJoin), tokens);
}

function markTexts(flags)
{
    return {
        mark: flags.isDirty
            ? text(WORDS.dirtyMark)
            : '',
        saved: flags.isSaved
            ? text(WORDS.savedFlash)
            : '',
    };
}

function toolHtml(flags)
{
    const marks = markTexts(flags);
    return [
        SpanHtml({
            className: config.classes.mark,
            content: EscapeHtml(marks.mark),
        }),
        SpanHtml({
            className: config.classes.saved,
            content: EscapeHtml(marks.saved),
        }),
        SaveSplitButtonHtml({
            label: text(WORDS.saveLabel),
            menuLabel: text(WORDS.saveMenuGlyph),
            saveTip: text(WORDS.saveTip),
            menuTip: text(WORDS.saveMenuTip),
            mainData: { [DATA_KEY]: ACTIONS.save },
            menuData: { [DATA_KEY]: ACTIONS.saveMenu },
            mainDisabled: !flags.isDirty || flags.isSaving,
        }),
        ButtonHtml({
            variant: config.variant,
            label: text(WORDS.menuGlyph),
            title: text(WORDS.menuTip),
            data: { [DATA_KEY]: ACTIONS.menu },
        }),
    ].join('');
}

function setText(element, value)
{
    if (element && element.textContent !== value)
    {
        element.textContent = value;
    }
}

function updateCard(card, flags)
{
    const marks = markTexts(flags);
    setText(card.querySelector(config.selectors.mark), marks.mark);
    setText(card.querySelector(config.selectors.saved), marks.saved);
    const save = card.querySelector(config.selectors.save);
    if (save)
    {
        save.disabled = !flags.isDirty || flags.isSaving;
    }
}

/**
 * context: flags(ruleId) gives { isDirty, isSaved, isSaving }; saveRule(rule); copyJson(rule);
 * saveTemplate(rule) keeps the rule's sentence as a template; importRule(rule, fileText) checks
 * and replaces the rule.
 */
export function CreateRuleTools(context)
{
    const saveEntries = rule => () => [
        {
            label: text(config.entries.exportRule, config.groups.saveMenu),
            onPick: () => DownloadJson(rule.id + config.fileSuffix, rule),
        },
        {
            label: text(config.entries.importRule, config.groups.saveMenu),
            onPick: () => PickTextFile(fileText => context.importRule(rule, fileText)),
        },
    ];
    const menuEntries = (rule, rowActions) => () => [
        ...Object.values(rowActions).map(action => (
            {
                label: action.label,
                onPick: action.run,
            }
        )),
        {
            label: text(config.entries.copyJson, config.groups.menu),
            onPick: () => context.copyJson(rule),
        },
        {
            label: text(config.entries.saveTemplate, config.groups.menu),
            onPick: () => context.saveTemplate(rule),
        },
    ];
    return {
        html: rule => toolHtml(context.flags(rule.id)),
        onClick: (event, { rule, rowActions }) =>
        {
            const button = event.target.closest(config.selectors.action);
            const run = {
                [ACTIONS.save]: () => context.saveRule(rule),
                [ACTIONS.saveMenu]: () => OpenSaveSplitMenu(button, saveEntries(rule)),
                [ACTIONS.menu]: () => OpenSaveSplitMenu(button, menuEntries(rule, rowActions)),
            }[button?.dataset[config.datasetNames.action]];
            run?.();
        },
        updateMarks: (root) =>
        {
            root.querySelectorAll(config.selectors.card).forEach(card => updateCard(
                card,
                context.flags(card.dataset[config.idAttribute]),
            ));
        },
    };
}

/** Tells the owner what happened to a rule: a toast name from config.toastNames. */
export function ToastRule(name, tokens)
{
    Toast(text(name, config.toastGroup, tokens));
}

/** The words for a problem code ReadRuleImport answered with. */
export function RuleImportError(code)
{
    return text(code, config.errorGroup);
}
