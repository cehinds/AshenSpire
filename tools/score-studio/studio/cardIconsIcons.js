// The Card icons view's Icons section: one dense row per icon with the tags it stands for and
// its own glyph, asset, colors, outline, label and hide switch.
import viewTable from './cardIconsView.json' with { type: 'json' };
import {
    AssignedTags,
    SetAssignedTags,
    SetIconHidden,
    SetIconOverride,
} from './cardIconsModel.js';
import {
    EntryBox,
    GlyphElement,
    Make,
    Section,
    SuggestionList,
} from './cardIconsParts.js';
import {
    RailTagCatalog,
    TagsByBuiltInIcon,
} from './cardIconsCatalog.js';
import {
    BuiltInIcons,
    IconMarkup,
} from '../../../src/ui/components/cardIconGlyphs.js';
import { StudioText } from '../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const { classes } = viewTable;
const keys = viewTable.iconOverrideKeys;
const TAG_SUGGESTION_ID = 'card-icons-tag-suggestions';
const DEFAULT_CHIP_LIMIT = 4;
const REMOVE_MARK = '×';
const MORE_MARK = '+';
const QUIET = Object.freeze({ structural: false });

function iconIds(working)
{
    const builtIn = [...TagsByBuiltInIcon().keys()];
    const custom = [
        ...Object.keys(working.icons),
        ...working.assign.map(entry => entry.icon),
    ].filter(id => !builtIn.includes(id));
    return [...new Set([...builtIn, ...custom])];
}

function overrideValue(working, iconId, key)
{
    return working.icons[iconId]?.[key];
}

function textField(context, iconId, key, textKey)
{
    const input = Make(DomTag.Input, classes.iconField, {
        type: InputType.text,
        value: overrideValue(context.Working(), iconId, key) ?? '',
        placeholder: StudioText(`cardIcons.icons.${textKey}`),
        title: StudioText(`cardIcons.icons.${textKey}Tip`),
    });
    input.addEventListener(DomEvent.Input, () =>
    {
        context.Edit(settings => SetIconOverride(settings, iconId, key, input.value), QUIET);
    });
    return input;
}

function colorField(context, iconId, key, textKey)
{
    const current = overrideValue(context.Working(), iconId, key);
    const input = Make(DomTag.Input, classes.iconField, {
        type: InputType.color,
        value: current || context.Working().baseColor,
        title: StudioText(`cardIcons.icons.${textKey}Tip`),
    });
    input.dataset.overridden = String(Boolean(current));
    input.addEventListener(DomEvent.Input, () =>
    {
        context.Edit(settings => SetIconOverride(settings, iconId, key, input.value), QUIET);
    });
    return input;
}

function clearButton(context, iconId, overrideKeys)
{
    const button = Make(DomTag.Button, classes.chipRemove, {
        type: InputType.button,
        textContent: REMOVE_MARK,
        title: StudioText('cardIcons.icons.clearTip'),
    });
    button.addEventListener(DomEvent.Click, () =>
    {
        context.Edit(settings =>
        {
            overrideKeys.forEach(key => SetIconOverride(settings, iconId, key, ''));
        });
    });
    return button;
}

function widthField(context, iconId)
{
    const value = overrideValue(context.Working(), iconId, keys.outlineWidth);
    const input = Make(DomTag.Input, classes.iconField, {
        type: InputType.number,
        min: 0,
        max: 6,
        step: 0.5,
        value: value ?? '',
        placeholder: StudioText('cardIcons.icons.outlineWidth'),
        title: StudioText('cardIcons.icons.outlineWidthTip'),
    });
    input.addEventListener(DomEvent.Input, () =>
    {
        const next = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : '';
        context.Edit(
            settings => SetIconOverride(settings, iconId, keys.outlineWidth, next),
            QUIET,
        );
    });
    return input;
}

function glyphSelect(context, iconId)
{
    const select = Make(DomTag.Select, classes.iconField, {
        title: StudioText('cardIcons.icons.glyphTip'),
    });
    select.append(Make(DomTag.Option, '', {
        value: '',
        textContent: StudioText('cardIcons.icons.glyphSame'),
    }));
    for (const builtIn of BuiltInIcons())
    {
        select.append(Make(DomTag.Option, '', {
            value: builtIn,
            textContent: builtIn,
        }));
    }
    select.value = overrideValue(context.Working(), iconId, keys.glyph) ?? '';
    select.addEventListener(DomEvent.Change, () =>
    {
        context.Edit(settings => SetIconOverride(settings, iconId, keys.glyph, select.value));
    });
    return select;
}

function hideBox(context, iconId)
{
    const box = Make(DomTag.Input, classes.iconField, {
        type: InputType.checkbox,
        checked: context.Working().hide.icons.includes(iconId),
        title: StudioText('cardIcons.icons.hideTip'),
    });
    box.addEventListener(DomEvent.Change, () =>
    {
        context.Edit(settings => SetIconHidden(settings, iconId, box.checked));
    });
    return box;
}

function assignedChip(context, iconId, tag)
{
    const chip = Make(DomTag.Span, classes.chip, { textContent: tag });
    chip.dataset.tag = tag;
    const remove = Make(DomTag.Button, classes.chipRemove, {
        type: InputType.button,
        textContent: REMOVE_MARK,
        title: StudioText('cardIcons.groups.removeTip', { pattern: tag }),
    });
    remove.addEventListener(DomEvent.Click, () =>
    {
        context.Edit(settings =>
        {
            const left = AssignedTags(settings, iconId).filter(other => other !== tag);
            SetAssignedTags(settings, iconId, left);
        });
    });
    chip.append(remove);
    return chip;
}

function defaultChips(iconId)
{
    const tags = TagsByBuiltInIcon().get(iconId) || [];
    const shown = tags.slice(0, DEFAULT_CHIP_LIMIT).map(tag => Make(DomTag.Span, classes.chip, {
        textContent: tag.id,
        title: tag.label,
    }));
    const hidden = tags.length - shown.length;
    if (hidden > 0)
    {
        shown.push(Make(DomTag.Span, classes.chip, { textContent: `${MORE_MARK}${hidden}` }));
    }
    return shown;
}

function tagsCell(context, iconId)
{
    const cell = Make(DomTag.Div, classes.chips, { title: StudioText('cardIcons.icons.tagsTip') });
    for (const tag of AssignedTags(context.Working(), iconId))
    {
        cell.append(assignedChip(context, iconId, tag));
    }
    cell.append(...defaultChips(iconId));
    cell.append(EntryBox(
        StudioText('cardIcons.icons.addTagPlaceholder'),
        TAG_SUGGESTION_ID,
        tag => context.Edit(settings =>
        {
            const assigned = AssignedTags(settings, iconId);
            SetAssignedTags(settings, iconId, [...new Set([...assigned, tag])]);
        }),
    ));
    return cell;
}

function iconRow(context, iconId)
{
    const working = context.Working();
    const drawn = overrideValue(working, iconId, keys.glyph) || iconId;
    const row = Make(DomTag.Div, classes.icon);
    row.dataset[viewTable.data.iconId] = iconId;
    row.classList.toggle(classes.iconHidden, working.hide.icons.includes(iconId));
    const name = Make(DomTag.Span, classes.iconName, {
        textContent: iconId,
        title: iconId,
    });
    row.append(
        GlyphElement(IconMarkup(drawn)),
        name,
        tagsCell(context, iconId),
        glyphSelect(context, iconId),
        textField(context, iconId, keys.asset, 'asset'),
        colorField(context, iconId, keys.color, 'color'),
        clearButton(context, iconId, [keys.color]),
        colorField(context, iconId, keys.outlineColor, 'outline'),
        widthField(context, iconId),
        clearButton(context, iconId, [keys.outlineColor, keys.outlineWidth]),
        textField(context, iconId, keys.label, 'label'),
        hideBox(context, iconId),
    );
    return row;
}

/** The Icons section for the working settings the context holds. */
export function RenderIcons(context)
{
    const section = Section(StudioText('cardIcons.view.icons'));
    const tagIds = RailTagCatalog().map(tag => tag.id);
    section.append(SuggestionList(TAG_SUGGESTION_ID, tagIds));
    const ids = iconIds(context.Working());
    for (const iconId of ids.slice(0, viewTable.iconListLimit))
    {
        section.append(iconRow(context, iconId));
    }
    if (ids.length > viewTable.iconListLimit)
    {
        section.append(Make(DomTag.Paragraph, classes.status, {
            textContent: StudioText('cardIcons.icons.listNote', {
                shown: viewTable.iconListLimit,
                total: ids.length,
            }),
        }));
    }
    return section;
}
