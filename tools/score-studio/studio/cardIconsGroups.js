// The Card icons view's Groups section: the groups in show order, each with its cap and the tag
// patterns it takes. Groups and patterns drag to reorder; a pattern drags into another group.
import viewTable from './cardIconsView.json' with { type: 'json' };
import {
    AddTagPattern,
    MoveItem,
    MoveTagPattern,
    RemoveTagPattern,
    SetAtPath,
} from './cardIconsModel.js';
import {
    EntryBox,
    GlyphElement,
    Make,
    MakeDraggable,
    MakeDropTarget,
    Section,
    SuggestionList,
} from './cardIconsParts.js';
import { RailTagCatalog } from './cardIconsCatalog.js';
import {
    iconIdFor,
    iconMarkup,
} from '../../../src/ui/components/cardIconGlyphs.js';
import { MatchesTagPattern } from '../../../src/model/cardIconRailConfig.js';
import { StudioText } from '../studioText.js';

const { classes } = viewTable;
const SUGGESTION_ID = 'card-icons-pattern-suggestions';
const KIND_GROUP = 'group';
const KIND_CHIP = 'chip';
const WILDCARD = '*';
const FAMILY_SEPARATOR = ':';
const HANDLE_MARK = '≡';
const KeyStep = Object.freeze({
    ArrowUp: -1,
    ArrowDown: 1,
});
const QUIET = Object.freeze({ structural: false });

function chipGlyph(pattern)
{
    const sample = RailTagCatalog().find(tag => MatchesTagPattern(pattern, tag.id));
    return sample ? GlyphElement(iconMarkup(iconIdFor(sample))) : null;
}

function removeButton(context, groupIndex, patternIndex, pattern)
{
    const remove = Make('button', classes.chipRemove, {
        type: 'button',
        textContent: StudioText('cardIcons.groups.removeMark'),
        title: StudioText('cardIcons.groups.removeTip', { pattern }),
    });
    remove.addEventListener('click', () =>
    {
        context.Edit(settings => RemoveTagPattern(settings, groupIndex, patternIndex));
    });
    return remove;
}

function dropOnChip(context, target)
{
    return payload =>
    {
        const sameGroup = payload.groupIndex === target.groupIndex;
        const movesDown = sameGroup && payload.patternIndex < target.patternIndex;
        context.Edit(settings => MoveTagPattern(settings, {
            fromGroup: payload.groupIndex,
            fromIndex: payload.patternIndex,
            toGroup: target.groupIndex,
            toIndex: movesDown ? target.patternIndex - 1 : target.patternIndex,
        }));
    };
}

function chipElement(context, groupIndex, patternIndex, pattern)
{
    const chip = Make('span', classes.chip, { title: StudioText('cardIcons.groups.chipTip') });
    chip.dataset.pattern = pattern;
    const glyph = chipGlyph(pattern);
    const label = Make('span', '', { textContent: pattern });
    const remove = removeButton(context, groupIndex, patternIndex, pattern);
    chip.append(...[glyph, label, remove].filter(Boolean));
    MakeDraggable(chip, {
        kind: KIND_CHIP,
        groupIndex,
        patternIndex,
    });
    MakeDropTarget(chip, KIND_CHIP, dropOnChip(context, {
        groupIndex,
        patternIndex,
    }));
    return chip;
}

function chipsElement(context, group, groupIndex)
{
    const chips = Make('div', classes.chips);
    group.tags.forEach((pattern, patternIndex) =>
    {
        chips.append(chipElement(context, groupIndex, patternIndex, pattern));
    });
    MakeDropTarget(chips, KIND_CHIP, payload =>
    {
        const sameGroup = payload.groupIndex === groupIndex;
        const lastIndex = sameGroup ? group.tags.length - 1 : group.tags.length;
        context.Edit(settings => MoveTagPattern(settings, {
            fromGroup: payload.groupIndex,
            fromIndex: payload.patternIndex,
            toGroup: groupIndex,
            toIndex: lastIndex,
        }));
    });
    return chips;
}

function handleElement(context, groupIndex, row)
{
    const handle = Make('span', classes.handle, {
        textContent: HANDLE_MARK,
        title: StudioText('cardIcons.groups.handleTip'),
        tabIndex: 0,
    });
    MakeDraggable(handle, {
        kind: KIND_GROUP,
        index: groupIndex,
    }, row);
    handle.addEventListener('keydown', event =>
    {
        const step = KeyStep[event.key];
        if (!event.altKey || !step)
        {
            return;
        }
        event.preventDefault();
        context.Edit(settings => MoveItem(settings.groups, groupIndex, groupIndex + step));
    });
    return handle;
}

function maxElement(context, group)
{
    const input = Make('input', classes.settingInput, {
        type: 'number',
        min: viewTable.groupMaxMin,
        max: viewTable.groupMaxMax,
        step: 1,
        value: context.Working().groupMax[group.id],
        title: StudioText('cardIcons.groups.maxTip'),
    });
    input.addEventListener('input', () =>
    {
        if (Number.isFinite(input.valueAsNumber))
        {
            const setMax = settings => SetAtPath(
                settings,
                `groupMax.${group.id}`,
                input.valueAsNumber,
            );
            context.Edit(setMax, QUIET);
        }
    });
    return input;
}

function nameElement(context, group, groupIndex)
{
    const input = Make('input', classes.groupName, {
        type: 'text',
        value: group.name,
    });
    input.addEventListener('input', () =>
    {
        const setName = settings => SetAtPath(settings, `groups.${groupIndex}.name`, input.value);
        context.Edit(setName, QUIET);
    });
    return input;
}

function groupRow(context, group, groupIndex)
{
    const row = Make('div', classes.group);
    row.dataset[viewTable.data.groupIndex] = String(groupIndex);
    const caption = Make('span', '', { textContent: StudioText('cardIcons.groups.max') });
    const head = Make('div', classes.groupHead);
    head.append(
        handleElement(context, groupIndex, row),
        nameElement(context, group, groupIndex),
        caption,
        maxElement(context, group),
    );
    const adder = EntryBox(
        StudioText('cardIcons.groups.addPlaceholder'),
        SUGGESTION_ID,
        pattern => context.Edit(settings => AddTagPattern(settings, groupIndex, pattern)),
    );
    adder.title = StudioText('cardIcons.groups.addTip');
    row.append(head, chipsElement(context, group, groupIndex), adder);
    MakeDropTarget(row, KIND_GROUP, payload =>
    {
        context.Edit(settings => MoveItem(settings.groups, payload.index, groupIndex));
    });
    return row;
}

function patternSuggestions()
{
    const tagIds = RailTagCatalog().map(tag => tag.id);
    const families = tagIds
        .filter(id => id.includes(FAMILY_SEPARATOR))
        .map(id => `${id.split(FAMILY_SEPARATOR)[0]}${FAMILY_SEPARATOR}${WILDCARD}`);
    return [...new Set(families), ...tagIds];
}

/** The Groups section for the working settings the context holds. */
export function RenderGroups(context)
{
    const section = Section(StudioText('cardIcons.view.groups'));
    section.append(SuggestionList(SUGGESTION_ID, patternSuggestions()));
    context.Working().groups.forEach((group, groupIndex) =>
    {
        section.append(groupRow(context, group, groupIndex));
    });
    return section;
}
