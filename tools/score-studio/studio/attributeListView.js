// The Attributes list: one dense row per attribute (order, dot, name, rule count, then the hover
// buttons ✎ and ⋮), its ⋮ menu, and the click handling. State changes go out through `handlers`.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import COMPONENTS from './kit/components/components.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import { SystemsText } from './kit/systemsText.js';
import {
    BadgeHtml,
    ButtonHtml,
    DivHtml,
    JoinHtml,
    MutedTextHtml,
    SpanHtml,
    StrongHtml,
} from './kit/components/index.js';
import { DomEvent, KeyName } from './kit/dom.js';
import { RenderMenuItem, RenderMenuSeparator } from './kit/vsMenuParts.js';
import { CloseDeployPopover, OpenDeployPopover } from './deployPopover.js';
import { Modal } from './workspace/kit/modal.js';
import { EscapeHtml } from './studioCore.js';

const DEFAULTS = systemsConfig.attributeDefaults;
const LIST = DEFAULTS.listView;
const CLS = LIST.classes;
const DATA = LIST.dataKeys;
const ACTIONS = LIST.actions;
const SELECTORS = LIST.selectors;
const MENU_IDS = LIST.menuIds;
const NAMES = LIST.textNames;
const FIRST_INDEX = 0;
const NO_RULES = 0;
const ONE_STEP = 1;
const UP = -1;
const DOWN = 1;

function classes(...names)
{
    return names.filter(Boolean).join(LIST.classJoin);
}

function textKey(...names)
{
    return [LIST.textPath, ...names].join(LIST.pathJoin);
}

function listText(name, tokens = null)
{
    return SystemsText(textKey(name), tokens);
}

function iconButtonHtml(action, glyphName, tipName)
{
    return ButtonHtml({
        variant: LIST.iconVariant,
        label: listText(glyphName),
        title: listText(tipName),
        data: { [DATA.action]: action },
    });
}

function ruleBadgeHtml(attribute)
{
    const count = attribute.triggeredRules?.length ?? NO_RULES;
    if (count === NO_RULES)
    {
        return '';
    }
    const nameKey = count > attributeMigrationConfig.orderStep
        ? NAMES.rulePlural
        : NAMES.ruleSingular;
    return BadgeHtml({
        label: listText(nameKey, { count }),
        tone: DEFAULTS.chrome.badgeOkClass,
    });
}

function nameHtml(attribute)
{
    return SpanHtml({
        className: CLS.name,
        content: [
            StrongHtml({ text: attribute.label }),
            MutedTextHtml({
                text: listText(NAMES.shortLabel, { short: attribute.shortLabel }),
                inline: true,
            }),
        ],
    });
}

function rowHtml(attribute, isSelected, isOpen)
{
    return DivHtml({
        className: classes(CLS.row, isSelected && CLS.selected, isOpen && CLS.open),
        content: [
            SpanHtml({
                className: CLS.order,
                content: String(attribute.order),
            }),
            SpanHtml({
                className: COMPONENTS.classes.swatch,
                style: LIST.swatchStylePrefix
                    + EscapeHtml(attribute.color || DEFAULTS.defaultSwatchColor),
            }),
            nameHtml(attribute),
            SpanHtml({
                className: CLS.tail,
                content: [
                    ruleBadgeHtml(attribute),
                    iconButtonHtml(ACTIONS.edit, NAMES.editGlyph, NAMES.editTip),
                    iconButtonHtml(ACTIONS.menu, NAMES.menuGlyph, NAMES.menuTip),
                ],
            }),
        ],
    });
}

/** One list item: its row, and the editor html under the row while the attribute is open. */
export function AttributeItemHtml({
    attribute,
    isSelected,
    isOpen,
    editorHtml,
})
{
    return DivHtml({
        className: CLS.item,
        data: { [DATA.key]: attribute.id },
        content: JoinHtml([
            rowHtml(attribute, isSelected, isOpen),
            isOpen
                ? editorHtml
                : '',
        ]),
    });
}

function menuEntry(menuId, onPick, disabled = false)
{
    return RenderMenuItem({
        label: listText(LIST.menuTextName + LIST.pathJoin + menuId),
        disabled,
        onPick: () =>
        {
            CloseDeployPopover();
            onPick();
        },
    });
}

async function confirmRemove(attribute, onRemove)
{
    const tokens = { [LIST.nameToken]: attribute.label };
    const words = LIST.confirmParts;
    const answer = await Modal({
        title: SystemsText(textKey(LIST.confirmTextName, words.title), tokens),
        text: SystemsText(textKey(LIST.confirmTextName, words.text), tokens),
        confirm: SystemsText(textKey(LIST.confirmTextName, words.confirm)),
        danger: true,
    });
    if (answer)
    {
        onRemove(attribute.id);
    }
}

function menuEntries(attributes, attribute, handlers)
{
    const index = attributes.indexOf(attribute);
    const { id } = attribute;
    return [
        menuEntry(MENU_IDS.edit, () => handlers.onEdit(id)),
        menuEntry(MENU_IDS.duplicate, () => handlers.onDuplicate(id)),
        menuEntry(MENU_IDS.moveUp, () => handlers.onMove(id, UP), index <= FIRST_INDEX),
        menuEntry(
            MENU_IDS.moveDown,
            () => handlers.onMove(id, DOWN),
            index >= attributes.length - ONE_STEP,
        ),
        RenderMenuSeparator(),
        menuEntry(MENU_IDS.copyId, () => handlers.onCopyId(id)),
        menuEntry(
            MENU_IDS.remove,
            () => confirmRemove(attribute, handlers.onRemove),
            attributes.length <= attributeMigrationConfig.minMappingRows,
        ),
    ];
}

function runAction(button, attribute, context)
{
    const { attributes, handlers } = context;
    if (button.dataset[DATA.action] === ACTIONS.edit)
    {
        handlers.onEdit(attribute.id);
        return;
    }
    OpenDeployPopover(
        button,
        () => menuEntries(attributes, attribute, handlers),
        { alignRight: true },
    );
}

/** Clicks on a row select it; its ✎ and ⋮ buttons run their action; Escape closes the editor. */
export function BindAttributeList(host, context)
{
    host.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            context.handlers.onCloseEditor();
        }
    });
    host.addEventListener(DomEvent.Click, (event) =>
    {
        const item = event.target.closest(SELECTORS.item);
        if (!item || !event.target.closest(SELECTORS.row))
        {
            return;
        }
        const attribute = context.attributes.find(entry => entry.id === item.dataset[DATA.key]);
        const button = event.target.closest(SELECTORS.action);
        if (button)
        {
            runAction(button, attribute, context);
            return;
        }
        context.handlers.onSelect(attribute.id);
    });
}
