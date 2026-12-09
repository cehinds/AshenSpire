// tools/score-studio/studio/tagStanceBoard.js — drag-and-drop Tag -> Stance customization board.
// Dynamically reads active stances from the live gameProfile; supports drag-and-drop,
// multi-select, right-click context menus, search/family filters, raw JSON edit, and disk save.
import { tags as catalogTags } from '../../../src/content/generated/tags.js';
import { CARD_TYPES } from '../../../src/model/cardGenerator.js';
import { NormalisePercent } from '../../../src/model/cardPoolPlan.js';
import {
    ActiveGameStances,
    AvailableClassPresets,
    ClassPresetRules,
    DefaultTagTypeRules,
    HasExplicitWeights,
    InferTagRulesFromCards,
    NormalizeTagTypeRules,
    TAG_FAMILIES,
    TAG_TYPE_CONFIG_PATH,
    UNASSIGNED_COLUMN_ID,
} from '../../../src/model/cardPoolTagRules.js';
import contentApiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../contentEditor/contentApi.js';
import { studioRegistries } from './studioCore.js';
import { Notify, TextGroup } from './kit/text.js';
import { El, Pixels } from './workspace/kit/el.js';
import boardConfig from './tagStanceBoard.json' with { type: 'json' };
import {
    BuildSavedConfigJson,
    FilterRules,
    MoveTagsToStance,
    MoveTagsToTop,
    ParseTagRulesJson,
    RemoveTagRules,
    ResetTagsToDefault,
    RulesForStance,
    SerializeTagRulesJson,
    SetTagPoolCount,
    SetTagsLeading,
    SetTagsOverrideType,
    SetTagsTypeWeights,
    SortStanceColumn,
    UpdateStanceColumn,
    UpsertTagRule,
} from './tagStanceBoardModel.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
    KeyName,
} from './kit/dom.js';

const {
    classes: CLS,
    attrs: ATTR,
    domAttrs: DOM,
    actions: ACT,
    inputTypes: INPUT_TYPE,
    types: TYPE,
} = boardConfig;
const boardText = TextGroup(boardConfig.textGroup);
const contentApi = new ContentApi(contentApiConfig);

const ALL_CATALOG_TAG_IDS = Object.freeze([
    ...new Set(catalogTags.map(entry => entry.id)),
].sort((first, second) => first.localeCompare(second)));

function cap(text)
{
    const str = String(text || boardConfig.autoTypeValue);
    return str
        ? `${str.charAt(0).toUpperCase()}${str.slice(1)}`
        : boardConfig.autoTypeValue;
}

function classSelector(className)
{
    return `${boardConfig.dotPrefix}${className}`;
}

function attrSelector(attrName, value = null)
{
    if (value === null)
    {
        return `${DOM.openBracket}${attrName}${DOM.closeBracket}`;
    }
    return `${DOM.openBracket}${attrName}${DOM.equalsQuote}${value}${DOM.quoteClose}`;
}

function joinClasses(...names)
{
    return names.filter(Boolean).join(boardConfig.space);
}

function makeButton(className, text, attrs = {}, title = null)
{
    const btn = El(DomTag.Button, className, text);
    btn.type = InputType.button;
    if (title)
    {
        btn.title = title;
    }
    for (const [key, value] of Object.entries(attrs))
    {
        btn.setAttribute(key, value);
    }
    return btn;
}

function clampMenuPosition(x, y, width, height)
{
    const margin = boardConfig.menuEdgeMarginPx;
    const maxX = Math.max(margin, window.innerWidth - width - margin);
    const maxY = Math.max(margin, window.innerHeight - height - margin);
    return {
        left: Math.min(Math.max(margin, x), maxX),
        top: Math.min(Math.max(margin, y), maxY),
    };
}

export function CreateTagStanceBoard({ onChange = null, getCards = null } = {})
{
    const boardState = {
        enabled: true,
        rules: DefaultTagTypeRules(),
        query: boardConfig.autoTypeValue,
        family: boardConfig.allFamilyId,
        preset: boardConfig.defaultPresetId,
        selected: new Set(),
        jsonOpen: false,
        splitTargets: [],
        dragTags: [],
        host: null,
        menuEl: null,
        docBound: false,
    };

    function activeStances()
    {
        return ActiveGameStances(studioRegistries?.gameProfile);
    }

    function activeStanceIdSet(stances)
    {
        return new Set(stances.map(entry => entry.id));
    }

    function notifyChange()
    {
        if (typeof onChange === TYPE.function)
        {
            onChange(getState());
        }
    }

    function closeContextMenu()
    {
        if (boardState.menuEl)
        {
            boardState.menuEl.remove();
            boardState.menuEl = null;
        }
    }

    function buildFamilyPills()
    {
        const row = El(DomTag.Div, CLS.families);
        for (const family of TAG_FAMILIES)
        {
            const cls = joinClasses(
                CLS.familyBtn,
                boardState.family === family.id ? CLS.active : boardConfig.autoTypeValue,
            );
            row.appendChild(makeButton(cls, family.label, {
                [ATTR.action]: ACT.filterFamily,
                [ATTR.family]: family.id,
            }));
        }
        return row;
    }

    function buildAddRow(stances)
    {
        const row = El(DomTag.Div, CLS.addRow);
        const input = El(DomTag.Input, CLS.addInput);
        input.type = InputType.text;
        input.setAttribute(DOM.list, boardConfig.datalistId);
        input.placeholder = boardText.addPlaceholder();
        input.setAttribute(DomAttr.ariaLabel, boardText.addLabel());

        const datalist = El(DomTag.DataList);
        datalist.id = boardConfig.datalistId;
        for (const id of ALL_CATALOG_TAG_IDS)
        {
            const opt = El(DomTag.Option);
            opt.value = id;
            datalist.appendChild(opt);
        }

        const select = El(DomTag.Select, CLS.addSelect);
        select.setAttribute(DomAttr.ariaLabel, boardText.addStanceLabel());
        const options = [
            ...stances.map(entry => ({ id: entry.id, name: entry.name })),
            { id: UNASSIGNED_COLUMN_ID, name: boardText.unassignedTitle() },
        ];
        for (const item of options)
        {
            const opt = El(DomTag.Option, undefined, item.name);
            opt.value = item.id;
            select.appendChild(opt);
        }

        const addBtn = makeButton(CLS.btnSmall, boardText.addButton(), {
            [ATTR.action]: ACT.addTag,
        });
        row.append(input, datalist, select, addBtn);
        return row;
    }

    function buildChip(rule)
    {
        const hasWeights = HasExplicitWeights(rule);
        const chipCls = joinClasses(
            CLS.chip,
            rule.leading ? CLS.chipLeading : boardConfig.autoTypeValue,
            boardState.selected.has(rule.tag) ? CLS.chipSelected : boardConfig.autoTypeValue,
            rule.overrideType || hasWeights ? CLS.chipOverwritten : boardConfig.autoTypeValue,
        );
        const chip = El(DomTag.Div, chipCls);
        chip.setAttribute(DomAttr.draggable, DOM.trueStr);
        chip.setAttribute(ATTR.tag, rule.tag);

        const starBtn = makeButton(
            CLS.chipStar,
            rule.leading ? boardConfig.leadingGlyph : boardConfig.normalGlyph,
            {
                [ATTR.action]: ACT.toggleLeading,
                [ATTR.tag]: rule.tag,
            },
            rule.leading ? boardText.leadingTip() : boardText.notLeadingTip(),
        );
        const label = El(DomTag.Span, CLS.chipLabel, rule.tag);
        chip.append(starBtn, label);

        const metaParts = [];
        if (rule.overrideType)
        {
            metaParts.push(`${boardConfig.arrowPrefix}${cap(rule.overrideType)}`);
        }
        else if (hasWeights)
        {
            const vals = Object.values(rule.types).join(boardConfig.slashSep);
            metaParts.push(`${vals}${boardConfig.percentSuffix}`);
        }
        if (rule.count > boardConfig.minPoolCount)
        {
            metaParts.push(`${boardConfig.countPrefix}${rule.count}`);
        }
        if (metaParts.length)
        {
            chip.appendChild(El(DomTag.Span, CLS.chipMeta, metaParts.join(boardConfig.space)));
        }

        const menuBtn = makeButton(
            CLS.chipMenuBtn,
            boardConfig.menuGlyph,
            {
                [ATTR.action]: ACT.openChipMenu,
                [ATTR.tag]: rule.tag,
            },
            boardText.chipMenuTip(),
        );
        chip.appendChild(menuBtn);
        return chip;
    }

    function buildColumn(stanceEntry, allVisible, stanceIds, isUnassigned = false)
    {
        const colRules = RulesForStance(allVisible, stanceEntry.id, stanceIds);
        const col = El(
            DomTag.Div,
            joinClasses(CLS.column, isUnassigned ? CLS.columnUnassigned : boardConfig.autoTypeValue),
        );
        col.setAttribute(ATTR.stance, stanceEntry.id);

        const head = El(DomTag.Div, CLS.colHeader);
        head.setAttribute(ATTR.stance, stanceEntry.id);
        head.append(
            El(DomTag.Span, CLS.colTitle, stanceEntry.name),
            El(DomTag.Span, CLS.colCount, String(colRules.length)),
        );

        const body = El(DomTag.Div, CLS.colBody);
        body.setAttribute(ATTR.stance, stanceEntry.id);
        if (colRules.length)
        {
            for (const rule of colRules)
            {
                body.appendChild(buildChip(rule));
            }
        }
        else
        {
            body.appendChild(El(DomTag.Div, CLS.emptyHint, boardText.emptyColumn()));
        }
        col.append(head, body);
        return col;
    }

    function buildJsonDrawer()
    {
        const drawer = El(DomTag.Div, CLS.jsonDrawer);
        const area = El(DomTag.TextArea, CLS.jsonText);
        area.rows = boardConfig.jsonRows;
        area.spellcheck = false;
        area.value = SerializeTagRulesJson(boardState.rules);

        const actions = El(DomTag.Div, CLS.jsonActions);
        actions.append(
            makeButton(CLS.btnSmall, boardText.applyJsonButton(), {
                [ATTR.action]: ACT.applyJson,
            }),
            makeButton(CLS.btnSmall, boardText.copyJsonButton(), {
                [ATTR.action]: ACT.copyJson,
            }),
        );
        drawer.append(area, actions);
        return drawer;
    }

    function buildSplitDrawer()
    {
        const targetTag = boardState.splitTargets[0];
        const rule = boardState.rules.find(entry => entry.tag === targetTag);
        const weights = rule?.types || {};
        const drawer = El(DomTag.Div, CLS.splitDrawer);
        const splitTitle = boardText.splitTitle({ tag: targetTag });
        drawer.appendChild(El(DomTag.Div, CLS.splitTitle, splitTitle));

        const grid = El(DomTag.Div, CLS.splitGrid);
        for (const typeId of CARD_TYPES)
        {
            const field = El(DomTag.Label, CLS.splitField);
            field.appendChild(El(DomTag.Span, undefined, cap(typeId)));
            const input = El(DomTag.Input, CLS.splitInput);
            input.type = InputType.number;
            input.min = String(boardConfig.minPoolCount);
            input.max = String(boardConfig.fullPercent);
            input.value = String(weights[typeId] ?? boardConfig.minPoolCount);
            input.setAttribute(ATTR.splitType, typeId);
            field.appendChild(input);
            grid.appendChild(field);
        }

        const actions = El(DomTag.Div, CLS.splitActions);
        actions.append(
            makeButton(CLS.btnSmall, boardText.splitNormalise(), { [ATTR.action]: ACT.normaliseSplit }),
            makeButton(CLS.btnSmall, boardText.splitApply(), { [ATTR.action]: ACT.applySplit }),
            makeButton(CLS.btnSmall, boardText.splitClear(), { [ATTR.action]: ACT.clearSplit }),
            makeButton(CLS.btnSmall, boardText.splitCancel(), { [ATTR.action]: ACT.closeSplit }),
        );
        drawer.append(grid, actions);
        return drawer;
    }

    function buildPresetSelect()
    {
        const select = El(DomTag.Select, CLS.presetSelect);
        select.setAttribute(ATTR.action, ACT.selectPreset);
        select.setAttribute(DomAttr.ariaLabel, boardText.presetLabel());
        const defOpt = El(DomTag.Option, undefined, boardText.presetDefault());
        defOpt.value = boardConfig.defaultPresetId;
        defOpt.selected = boardState.preset === boardConfig.defaultPresetId;
        select.appendChild(defOpt);
        for (const presetId of AvailableClassPresets())
        {
            const presetName = boardText.presetNamed({ name: cap(presetId) });
            const opt = El(DomTag.Option, undefined, presetName);
            opt.value = presetId;
            opt.selected = boardState.preset === presetId;
            select.appendChild(opt);
        }
        return select;
    }

    function buildToolbar(stances)
    {
        const toolbar = El(DomTag.Div, CLS.toolbar);
        const row = El(DomTag.Div, CLS.toolbarRow);

        const toggleLabel = El(DomTag.Label, CLS.toggle);
        toggleLabel.title = boardText.enableTip();
        const checkbox = El(DomTag.Input);
        checkbox.type = InputType.checkbox;
        checkbox.checked = boardState.enabled;
        checkbox.setAttribute(ATTR.action, ACT.toggleEnabled);
        toggleLabel.append(checkbox, El(DomTag.Span, undefined, boardText.enableLabel()));

        const search = El(DomTag.Input, CLS.search);
        search.type = INPUT_TYPE.search;
        search.setAttribute(ATTR.action, ACT.search);
        search.value = boardState.query;
        search.placeholder = boardText.searchPlaceholder();
        search.setAttribute(DomAttr.ariaLabel, boardText.searchLabel());

        row.append(
            toggleLabel,
            search,
            buildPresetSelect(),
            makeButton(CLS.btnSmall, boardText.inferButton(), { [ATTR.action]: ACT.inferFromCards }, boardText.inferTip()),
            makeButton(CLS.btnSmall, boardText.jsonButton(), { [ATTR.action]: ACT.toggleJson }, boardText.jsonTip()),
            makeButton(CLS.btnSmall, boardText.saveJsonButton(), { [ATTR.action]: ACT.saveJson }, boardText.saveJsonTip()),
            makeButton(CLS.btnSmall, boardText.resetButton(), { [ATTR.action]: ACT.resetDefaults }, boardText.resetTip()),
        );
        toolbar.append(row, buildFamilyPills(), buildAddRow(stances));
        if (boardState.splitTargets.length)
        {
            toolbar.appendChild(buildSplitDrawer());
        }
        if (boardState.jsonOpen)
        {
            toolbar.appendChild(buildJsonDrawer());
        }
        return toolbar;
    }

    function render()
    {
        if (!boardState.host)
        {
            return;
        }
        const stances = activeStances();
        const stanceIds = activeStanceIdSet(stances);
        const visible = FilterRules(boardState.rules, {
            query: boardState.query,
            family: boardState.family,
        });
        const section = El(DomTag.FieldSet, CLS.section);
        const legend = El(DomTag.Legend, undefined, boardText.legend());
        legend.title = boardText.legendTitle();

        const columns = El(DomTag.Div, CLS.columns);
        for (const entry of stances)
        {
            columns.appendChild(buildColumn(entry, visible, stanceIds, false));
        }
        columns.appendChild(buildColumn(
            { id: UNASSIGNED_COLUMN_ID, name: boardText.unassignedTitle() },
            visible,
            stanceIds,
            true,
        ));
        section.append(legend, buildToolbar(stances), columns);
        boardState.host.replaceChildren(section);
    }

    function openContextMenu(x, y, nodes)
    {
        closeContextMenu();
        const menu = El(DomTag.Div, CLS.contextMenu);
        menu.id = boardConfig.menuId;
        menu.append(...nodes);
        document.body.appendChild(menu);
        const rect = menu.getBoundingClientRect();
        const pos = clampMenuPosition(x, y, rect.width, rect.height);
        menu.style.left = Pixels(pos.left);
        menu.style.top = Pixels(pos.top);
        menu.addEventListener(DomEvent.Click, handleContextMenuClick);
        boardState.menuEl = menu;
    }

    function menuItem(label, attrs, active = false)
    {
        return makeButton(
            joinClasses(CLS.contextItem, active ? CLS.contextItemActive : boardConfig.autoTypeValue),
            label,
            attrs,
        );
    }

    function openChipContextMenu(tagId, clientX, clientY)
    {
        const targets = boardState.selected.has(tagId)
            ? [...boardState.selected]
            : [tagId];
        if (!boardState.selected.has(tagId))
        {
            boardState.selected = new Set([tagId]);
        }
        const rule = boardState.rules.find(entry => entry.tag === tagId);
        if (!rule)
        {
            return;
        }
        const stances = activeStances();
        const header = targets.length > 1
            ? boardText.ctxTagHeader({ tag: tagId, count: targets.length })
            : boardText.ctxSingleTagHeader({ tag: tagId });
        const leadLabel = rule.leading
            ? boardText.ctxClearLeading()
            : boardText.ctxSetLeading();
        const currentStanceObj = stances.find(entry => entry.id === rule.stance);
        const autoLabel = boardText.ctxAutoType({
            type: cap(currentStanceObj?.defaultCardType || boardConfig.autoTypeValue),
        });
        const nodes = [
            El(DomTag.Div, CLS.contextTitle, header),
            menuItem(leadLabel, { [ATTR.menuAction]: ACT.toggleLeading, [ATTR.menuTag]: tagId }),
            menuItem(boardText.ctxMoveTop(), { [ATTR.menuAction]: ACT.moveToTop, [ATTR.menuTag]: tagId }),
            menuItem(boardText.ctxSetCount(), { [ATTR.menuAction]: ACT.setCount, [ATTR.menuTag]: tagId }),
            El(DomTag.Div, CLS.contextDivider),
            El(DomTag.Div, CLS.contextGroup, boardText.ctxMoveToGroup()),
            ...stances.map(entry => menuItem(
                entry.name,
                { [ATTR.menuAction]: ACT.moveToStance, [ATTR.menuTag]: tagId, [ATTR.menuValue]: entry.id },
                rule.stance === entry.id,
            )),
            menuItem(
                boardText.unassignedTitle(),
                { [ATTR.menuAction]: ACT.moveToStance, [ATTR.menuTag]: tagId, [ATTR.menuValue]: UNASSIGNED_COLUMN_ID },
                !rule.stance,
            ),
            El(DomTag.Div, CLS.contextDivider),
            El(DomTag.Div, CLS.contextGroup, boardText.ctxOverrideGroup()),
            menuItem(
                autoLabel,
                { [ATTR.menuAction]: ACT.overrideType, [ATTR.menuTag]: tagId, [ATTR.menuValue]: boardConfig.autoTypeValue },
                !rule.overrideType,
            ),
            ...CARD_TYPES.map(typeId => menuItem(
                cap(typeId),
                { [ATTR.menuAction]: ACT.overrideType, [ATTR.menuTag]: tagId, [ATTR.menuValue]: typeId },
                rule.overrideType === typeId,
            )),
            menuItem(
                boardText.ctxCustomSplit(),
                { [ATTR.menuAction]: ACT.openSplitEditor, [ATTR.menuTag]: tagId },
                HasExplicitWeights(rule),
            ),
            El(DomTag.Div, CLS.contextDivider),
            menuItem(boardText.ctxResetTag(), { [ATTR.menuAction]: ACT.resetTag, [ATTR.menuTag]: tagId }),
            menuItem(boardText.ctxRemoveTag(), { [ATTR.menuAction]: ACT.removeTag, [ATTR.menuTag]: tagId }),
        ];
        openContextMenu(clientX, clientY, nodes);
    }

    function openColumnContextMenu(stanceId, clientX, clientY)
    {
        const stances = activeStances();
        const found = stances.find(entry => entry.id === stanceId);
        const label = found ? found.name : boardText.unassignedTitle();
        const nodes = [
            El(DomTag.Div, CLS.contextTitle, boardText.ctxColumnHeader({ stance: label })),
            menuItem(boardText.ctxSortColumn(), { [ATTR.menuAction]: ACT.sortColumn, [ATTR.menuStance]: stanceId }),
            menuItem(boardText.ctxMarkColumnLeading(), { [ATTR.menuAction]: ACT.markColumnLeading, [ATTR.menuStance]: stanceId }),
            menuItem(boardText.ctxClearColumnOverrides(), { [ATTR.menuAction]: ACT.clearColumnOverrides, [ATTR.menuStance]: stanceId }),
        ];
        if (stanceId !== UNASSIGNED_COLUMN_ID)
        {
            nodes.push(menuItem(
                boardText.ctxUnassignColumn(),
                { [ATTR.menuAction]: ACT.unassignColumn, [ATTR.menuStance]: stanceId },
            ));
        }
        openContextMenu(clientX, clientY, nodes);
    }

    function applyRulesUpdate(nextRules)
    {
        boardState.rules = nextRules;
        render();
        notifyChange();
    }

    function handleContextMenuClick(event)
    {
        const btn = event.target.closest(attrSelector(ATTR.menuAction));
        if (!btn)
        {
            return;
        }
        const action = btn.getAttribute(ATTR.menuAction);
        const tagId = btn.getAttribute(ATTR.menuTag);
        const stanceId = btn.getAttribute(ATTR.menuStance);
        const value = btn.getAttribute(ATTR.menuValue);
        const targets = tagId
            ? (boardState.selected.has(tagId) ? [...boardState.selected] : [tagId])
            : [];
        const stanceIds = activeStanceIdSet(activeStances());
        closeContextMenu();

        if (action === ACT.toggleLeading && targets.length)
        {
            const first = boardState.rules.find(entry => entry.tag === targets[0]);
            applyRulesUpdate(SetTagsLeading(boardState.rules, targets, !first?.leading));
        }
        else if (action === ACT.moveToTop && targets.length)
        {
            applyRulesUpdate(MoveTagsToTop(boardState.rules, targets));
        }
        else if (action === ACT.moveToStance && targets.length)
        {
            applyRulesUpdate(MoveTagsToStance(boardState.rules, targets, value));
        }
        else if (action === ACT.overrideType && targets.length)
        {
            boardState.splitTargets = [];
            applyRulesUpdate(SetTagsOverrideType(boardState.rules, targets, value));
        }
        else if (action === ACT.openSplitEditor && targets.length)
        {
            boardState.splitTargets = targets;
            render();
        }
        else if (action === ACT.setCount && targets.length)
        {
            const current = boardState.rules.find(entry => entry.tag === targets[0])?.count || 0;
            const raw = window.prompt(boardText.ctxCountPrompt({ tag: targets[0] }), String(current));
            if (raw !== null)
            {
                applyRulesUpdate(SetTagPoolCount(boardState.rules, targets, raw));
            }
        }
        else if (action === ACT.resetTag && targets.length)
        {
            applyRulesUpdate(ResetTagsToDefault(boardState.rules, targets));
        }
        else if (action === ACT.removeTag && targets.length)
        {
            for (const id of targets)
            {
                boardState.selected.delete(id);
            }
            applyRulesUpdate(RemoveTagRules(boardState.rules, targets));
        }
        else if (action === ACT.sortColumn && stanceId)
        {
            applyRulesUpdate(SortStanceColumn(boardState.rules, stanceId, stanceIds));
        }
        else if (action === ACT.markColumnLeading && stanceId)
        {
            applyRulesUpdate(UpdateStanceColumn(
                boardState.rules,
                stanceId,
                stanceIds,
                rule => ({ ...rule, leading: true }),
            ));
        }
        else if (action === ACT.clearColumnOverrides && stanceId)
        {
            applyRulesUpdate(UpdateStanceColumn(
                boardState.rules,
                stanceId,
                stanceIds,
                rule => ({ ...rule, overrideType: boardConfig.autoTypeValue, types: {} }),
            ));
        }
        else if (action === ACT.unassignColumn && stanceId)
        {
            applyRulesUpdate(UpdateStanceColumn(
                boardState.rules,
                stanceId,
                stanceIds,
                rule => ({ ...rule, stance: boardConfig.autoTypeValue }),
            ));
        }
    }

    async function saveDefaultsToJson()
    {
        const text = BuildSavedConfigJson(boardState.rules);
        try
        {
            const existing = await contentApi.ReadFile(TAG_TYPE_CONFIG_PATH);
            await contentApi.SaveFile(TAG_TYPE_CONFIG_PATH, text, existing);
            Notify(boardText.toastSaved);
        }
        catch
        {
            Notify(boardText.toastSaveOffline);
        }
    }

    function handleClick(event)
    {
        const actionEl = event.target.closest(attrSelector(ATTR.action));
        if (actionEl)
        {
            const action = actionEl.getAttribute(ATTR.action);
            if (action === ACT.filterFamily)
            {
                boardState.family = actionEl.getAttribute(ATTR.family) || boardConfig.allFamilyId;
                render();
                return;
            }
            if (action === ACT.addTag)
            {
                const input = boardState.host.querySelector(classSelector(CLS.addInput));
                const select = boardState.host.querySelector(classSelector(CLS.addSelect));
                const rawTag = input?.value?.trim();
                if (!rawTag)
                {
                    return;
                }
                const targetStance = select?.value || UNASSIGNED_COLUMN_ID;
                applyRulesUpdate(UpsertTagRule(boardState.rules, rawTag, targetStance));
                Notify(boardText.toastTagAdded, { tag: rawTag, stance: targetStance });
                return;
            }
            if (action === ACT.toggleJson)
            {
                boardState.jsonOpen = !boardState.jsonOpen;
                render();
                return;
            }
            if (action === ACT.applyJson)
            {
                const area = boardState.host.querySelector(classSelector(CLS.jsonText));
                try
                {
                    const parsed = ParseTagRulesJson(area?.value || boardConfig.autoTypeValue);
                    applyRulesUpdate(parsed);
                    Notify(boardText.toastJsonApplied, { count: parsed.length });
                }
                catch (error)
                {
                    Notify(boardText.toastJsonInvalid, { message: error.message });
                }
                return;
            }
            if (action === ACT.copyJson)
            {
                const text = SerializeTagRulesJson(boardState.rules);
                navigator.clipboard?.writeText?.(text);
                Notify(boardText.toastJsonCopied);
                return;
            }
            if (action === ACT.saveJson)
            {
                saveDefaultsToJson();
                return;
            }
            if (action === ACT.resetDefaults)
            {
                boardState.selected.clear();
                boardState.splitTargets = [];
                boardState.preset = boardConfig.defaultPresetId;
                applyRulesUpdate(DefaultTagTypeRules());
                return;
            }
            if (action === ACT.inferFromCards)
            {
                const cards = typeof getCards === TYPE.function ? getCards() : [];
                const { rules: inferred, updatedCount } = InferTagRulesFromCards(
                    cards,
                    boardState.rules,
                    activeStances(),
                );
                applyRulesUpdate(inferred);
                Notify(boardText.toastInferred, { count: updatedCount });
                return;
            }
            if (action === ACT.normaliseSplit)
            {
                const inputs = [...boardState.host.querySelectorAll(attrSelector(ATTR.splitType))];
                const raw = Object.fromEntries(inputs.map(el => [
                    el.getAttribute(ATTR.splitType),
                    Number(el.value) || 0,
                ]));
                const scaled = NormalisePercent(raw, CARD_TYPES);
                for (const el of inputs)
                {
                    el.value = String(scaled[el.getAttribute(ATTR.splitType)] ?? 0);
                }
                return;
            }
            if (action === ACT.applySplit)
            {
                const inputs = [...boardState.host.querySelectorAll(attrSelector(ATTR.splitType))];
                const weights = Object.fromEntries(inputs.map(el => [
                    el.getAttribute(ATTR.splitType),
                    Number(el.value) || 0,
                ]));
                const targets = [...boardState.splitTargets];
                boardState.splitTargets = [];
                applyRulesUpdate(SetTagsTypeWeights(boardState.rules, targets, weights));
                Notify(boardText.toastSplitApplied, { tag: targets[0] });
                return;
            }
            if (action === ACT.clearSplit)
            {
                const targets = [...boardState.splitTargets];
                boardState.splitTargets = [];
                applyRulesUpdate(SetTagsTypeWeights(boardState.rules, targets, {}));
                return;
            }
            if (action === ACT.closeSplit)
            {
                boardState.splitTargets = [];
                render();
                return;
            }
            if (action === ACT.toggleLeading)
            {
                const tagId = actionEl.getAttribute(ATTR.tag);
                const rule = boardState.rules.find(entry => entry.tag === tagId);
                if (rule)
                {
                    applyRulesUpdate(SetTagsLeading(boardState.rules, [tagId], !rule.leading));
                }
                return;
            }
            if (action === ACT.openChipMenu)
            {
                event.stopPropagation();
                const tagId = actionEl.getAttribute(ATTR.tag);
                const rect = actionEl.getBoundingClientRect();
                openChipContextMenu(tagId, rect.right, rect.bottom);
                return;
            }
        }
        const chip = event.target.closest(classSelector(CLS.chip));
        if (chip)
        {
            const tagId = chip.getAttribute(ATTR.tag);
            if (event.ctrlKey || event.metaKey || event.shiftKey)
            {
                if (boardState.selected.has(tagId))
                {
                    boardState.selected.delete(tagId);
                }
                else
                {
                    boardState.selected.add(tagId);
                }
            }
            else
            {
                boardState.selected = new Set([tagId]);
            }
            render();
        }
    }

    function handleInput(event)
    {
        const target = event.target;
        const action = target?.getAttribute?.(ATTR.action);
        if (action === ACT.search)
        {
            boardState.query = target.value || boardConfig.autoTypeValue;
            const pos = target.selectionStart ?? boardState.query.length;
            render();
            const restored = boardState.host.querySelector(attrSelector(ATTR.action, ACT.search));
            if (restored)
            {
                restored.focus();
                restored.setSelectionRange(pos, pos);
            }
        }
        else if (action === ACT.toggleEnabled)
        {
            boardState.enabled = Boolean(target.checked);
            notifyChange();
        }
        else if (action === ACT.selectPreset)
        {
            const presetId = target.value || boardConfig.defaultPresetId;
            boardState.preset = presetId;
            boardState.splitTargets = [];
            const next = presetId === boardConfig.defaultPresetId
                ? DefaultTagTypeRules()
                : ClassPresetRules(presetId);
            applyRulesUpdate(next);
            Notify(boardText.toastPresetApplied, { name: cap(presetId) });
        }
    }

    function handleContextMenu(event)
    {
        const chip = event.target.closest(classSelector(CLS.chip));
        if (chip)
        {
            event.preventDefault();
            openChipContextMenu(chip.getAttribute(ATTR.tag), event.clientX, event.clientY);
            return;
        }
        const header = event.target.closest(classSelector(CLS.colHeader));
        if (header)
        {
            event.preventDefault();
            openColumnContextMenu(header.getAttribute(ATTR.stance), event.clientX, event.clientY);
        }
    }

    function handleDragStart(event)
    {
        const chip = event.target.closest(classSelector(CLS.chip));
        if (!chip)
        {
            return;
        }
        const tagId = chip.getAttribute(ATTR.tag);
        boardState.dragTags = boardState.selected.has(tagId)
            ? [...boardState.selected]
            : [tagId];
        chip.classList.add(CLS.chipDragging);
        event.dataTransfer?.setData(boardConfig.dragMime, JSON.stringify(boardState.dragTags));
        if (event.dataTransfer)
        {
            event.dataTransfer.effectAllowed = boardConfig.dropEffect;
        }
    }

    function clearDropHighlights()
    {
        if (!boardState.host)
        {
            return;
        }
        const selector = [
            classSelector(CLS.columnOver),
            classSelector(CLS.chipDropTarget),
        ].join(boardConfig.commaSpace);
        for (const el of boardState.host.querySelectorAll(selector))
        {
            el.classList.remove(CLS.columnOver, CLS.chipDropTarget);
        }
    }

    function handleDragOver(event)
    {
        const col = event.target.closest(classSelector(CLS.column));
        if (!col)
        {
            return;
        }
        event.preventDefault();
        if (event.dataTransfer)
        {
            event.dataTransfer.dropEffect = boardConfig.dropEffect;
        }
        clearDropHighlights();
        col.classList.add(CLS.columnOver);
        const targetChip = event.target.closest(classSelector(CLS.chip));
        if (targetChip)
        {
            targetChip.classList.add(CLS.chipDropTarget);
        }
    }

    function handleDrop(event)
    {
        const col = event.target.closest(classSelector(CLS.column));
        if (!col)
        {
            return;
        }
        event.preventDefault();
        clearDropHighlights();
        let tags = boardState.dragTags;
        if (!tags.length)
        {
            try
            {
                const raw = event.dataTransfer?.getData(boardConfig.dragMime);
                tags = JSON.parse(raw || boardConfig.emptyArrayJson);
            }
            catch
            {
                tags = [];
            }
        }
        if (!tags.length)
        {
            return;
        }
        const targetStance = col.getAttribute(ATTR.stance);
        const beforeTag = event.target.closest(classSelector(CLS.chip))?.getAttribute(ATTR.tag) || null;
        boardState.dragTags = [];
        applyRulesUpdate(MoveTagsToStance(boardState.rules, tags, targetStance, beforeTag));
    }

    function handleDragEnd()
    {
        boardState.dragTags = [];
        clearDropHighlights();
        if (boardState.host)
        {
            for (const el of boardState.host.querySelectorAll(classSelector(CLS.chipDragging)))
            {
                el.classList.remove(CLS.chipDragging);
            }
        }
    }

    function handleDocumentDismiss(event)
    {
        if (boardState.menuEl && !boardState.menuEl.contains(event.target))
        {
            closeContextMenu();
        }
    }

    function handleDocumentKeydown(event)
    {
        if (event.key === KeyName.Escape)
        {
            closeContextMenu();
        }
    }

    function bindHost(host)
    {
        if (boardState.host === host)
        {
            return;
        }
        boardState.host = host;
        host.addEventListener(DomEvent.Click, handleClick);
        host.addEventListener(DomEvent.Input, handleInput);
        host.addEventListener(DomEvent.Change, handleInput);
        host.addEventListener(DomEvent.ContextMenu, handleContextMenu);
        host.addEventListener(DomEvent.DragStart, handleDragStart);
        host.addEventListener(DomEvent.DragOver, handleDragOver);
        host.addEventListener(DomEvent.Drop, handleDrop);
        host.addEventListener(DomEvent.DragEnd, handleDragEnd);
        if (!boardState.docBound)
        {
            document.addEventListener(DomEvent.Click, handleDocumentDismiss);
            document.addEventListener(DomEvent.KeyDown, handleDocumentKeydown);
            boardState.docBound = true;
        }
    }

    function mount(host, { enabled = true, rules = null } = {})
    {
        boardState.enabled = enabled !== false;
        boardState.rules = Array.isArray(rules) && rules.length
            ? NormalizeTagTypeRules(rules)
            : DefaultTagTypeRules();
        boardState.selected.clear();
        bindHost(host);
        render();
    }

    function getState()
    {
        return {
            useTagTypeDefaults: boardState.enabled,
            tagTypeDefaults: NormalizeTagTypeRules(boardState.rules),
        };
    }

    return {
        mount,
        getState,
        closeContextMenu,
    };
}
