// The template button beside a rule's text line: a list of whole rule sentences to start from.
// The list holds the shipped templates, the ones saved from a rule menu, and every other rule's
// sentence, ordered by recent and frequent use. Picking one reads it as a rule sentence and
// applies it as one change; a sentence that does not read changes nothing and says why.
import config from './attributeRuleTemplates.json' with { type: 'json' };
import templateConfig from './triggerRuleTemplates.json' with { type: 'json' };
import {
    FormatRuleText,
    ParseRuleText,
    TriggerRuleVocab,
} from '../../../src/model/triggerRuleText.js';
import {
    BlockingGaps,
    MergeParsedRule,
} from './attributeRuleTextLine.js';
import {
    ConfiguredTemplates,
    RankTemplates,
    RuleTemplate,
    WithTemplate,
    WithUsage,
} from './triggerRuleTemplateModel.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import {
    DomEvent,
    DomTag,
} from './kit/dom.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';
import { StorageKey } from './kit/storage.js';
import { SystemsText } from './kit/systemsText.js';
import { Toast } from './toast.js';

const STORAGE = templateConfig.storage;
const NONE = 0;

function templateText(word, tokens)
{
    return SystemsText([config.textPath, word].join(config.pathJoin), tokens);
}

// The config list as the page loaded it, kept current as templates are saved.
let configured = structuredClone(templateConfig.triggerRuleTemplates);

function readUsage()
{
    return ReadStoredJson(StorageKey(STORAGE.usage), {});
}

function otherRuleItems(attributes, vocab, rule)
{
    return attributes.flatMap(attribute => (attribute.triggeredRules || [])
        .filter(other => other.id !== rule.id || attribute.id !== vocab.attribute.id)
        .filter(other => BlockingGaps(other, vocab).length === NONE)
        .map(other => RuleTemplate(attribute, other, FormatRuleText(other, vocab))));
}

function listItems(context)
{
    const { attributes, vocab, rule } = context;
    const items = [
        ...ConfiguredTemplates(configured),
        ...otherRuleItems(attributes(), vocab, rule),
    ];
    return RankTemplates(items, readUsage()).map(item => (
        {
            id: item.id,
            label: item.label,
            meta: item.text,
            badge: item.used > NONE
                ? templateText(config.words.usedBadge, { count: item.used })
                : '',
            searchText: item.text,
            text: item.text,
        }
    ));
}

function pick(context, item)
{
    const parsed = ParseRuleText(item.text, context.vocab);
    if (!parsed.ok)
    {
        context.showError(parsed.message);
        return;
    }
    WriteStoredJson(StorageKey(STORAGE.usage), WithUsage(readUsage(), item.id, Date.now()));
    context.commit(MergeParsedRule(context.rule, parsed.rule));
}

// The panel hangs under the button with its right edge on the button's, so it stays on screen.
function placePanel(button, panel)
{
    const box = button.getBoundingClientRect();
    const left = Math.max(config.panelOffsetPx, box.right - panel.offsetWidth);
    panel.style.left = left + config.pixelUnit;
    panel.style.top = box.bottom + config.panelOffsetPx + config.pixelUnit;
}

function openPanel(context, button, panel)
{
    const items = listItems(context);
    const dropdown = CreateSearchableDropdown({
        doc: context.doc,
        items,
        texts: {
            searchPlaceholder: templateText(config.words.searchPlaceholder),
            emptyText: templateText(config.words.emptyText),
        },
        config: config.singleSelect,
        onSelectionChange: ids =>
        {
            panel.hidePopover();
            const item = items.find(entry => entry.id === ids[NONE]);
            if (item)
            {
                pick(context, item);
            }
        },
    });
    panel.replaceChildren(dropdown.node);
    panel.showPopover();
    placePanel(button, panel);
    dropdown.input.focus();
}

function buildButton(context)
{
    const { doc } = context;
    const button = doc.createElement(DomTag.Button);
    button.type = config.buttonType;
    button.className = config.classes.button;
    button.textContent = config.glyph;
    button.title = templateText(config.words.button);
    const panel = doc.createElement(DomTag.Div);
    panel.className = config.classes.panel;
    panel.popover = config.popover;
    // A press on the button light-dismisses an open list first, so the click must not reopen it.
    let wasOpenAtPress = false;
    button.addEventListener(DomEvent.PointerDown, () =>
    {
        wasOpenAtPress = panel.matches(config.openSelector);
    });
    button.addEventListener(DomEvent.Click, () =>
    {
        if (wasOpenAtPress)
        {
            wasOpenAtPress = false;
            panel.hidePopover?.();
            return;
        }
        openPanel(context, button, panel);
    });
    const holder = doc.createElement(DomTag.Span);
    holder.append(button, panel);
    return holder;
}

/**
 * The template list for the attributes: { build({ doc, rule, vocab, commit, showError }),
 * SaveAsTemplate(rule, attribute) }. attributes() lists the attributes whose rules are offered;
 * saveList(list) writes the config list to its file and answers a promise.
 */
export function CreateRuleTemplates(attributes, saveList)
{
    return {
        build: options => buildButton({
            ...options,
            attributes,
        }),
        SaveAsTemplate: async (rule, attribute) =>
        {
            const vocab = TriggerRuleVocab(attribute, attributes());
            if (BlockingGaps(rule, vocab).length > NONE)
            {
                Toast(templateText(config.words.savedFailed));
                return;
            }
            const next = WithTemplate(configured, {
                label: rule.name,
                text: FormatRuleText(rule, vocab),
            }, Date.now());
            try
            {
                await saveList(next);
            }
            catch (error)
            {
                Toast(templateText(config.words.writeFailed, { message: error.message }));
                return;
            }
            configured = next;
            Toast(templateText(config.words.saved, { name: rule.name }));
        },
    };
}
