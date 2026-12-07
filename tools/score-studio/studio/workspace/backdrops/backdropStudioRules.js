// Map Act / Seat / Region / Node-Type / Node-Tag Background Generation Rules editor and live
// deterministic Node Simulator inside Backdrop Studio.
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import {
    AllBackdropScenes,
    SimulateMapNodeBackdrop,
} from './backdropCatalogModel.js';
import {
    CurrentBackdropOverrideTable,
    MutateBackdropRules,
    PatchBackdropUi,
    PushBackdropLive,
    SelectBackdropScene,
} from './backdropStudioStore.js';
import config from './backdropStudioConfig.json' with { type: 'json' };
import textKeys from './backdropStudioTextKeys.json' with { type: 'json' };

const {
    seats,
    regions,
    nodeTypes,
    nodeTags,
    times,
    weathers,
    limits,
    tags,
    inputTypes,
    attributes,
    classes,
    glyphs,
    separators,
    strings,
} = config;
const { rules: rKeys } = textKeys;

function textOf(subKey, tokens)
{
    return StudioText([config.textPrefix, subKey].join(separators.dot), tokens);
}

function btn(label, className, onClick, title = strings.empty)
{
    const node = El(tags.button, className, label);
    node.type = inputTypes.button;
    if (title)
    {
        node.title = title;
    }
    node.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick(event);
    });
    return node;
}

function makeSelect(labelText, values, current, onChange)
{
    const wrap = El(tags.div, classes.field);
    const select = El(tags.select, classes.select);
    select.setAttribute(attributes.ariaLabel, labelText);
    for (const val of values)
    {
        const opt = El(tags.option, strings.empty, val || textOf(rKeys.anyOption));
        opt.value = val;
        opt.selected = val === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    wrap.append(El(tags.label, classes.fieldLabel, labelText), select);
    return wrap;
}

function buildSimulator(state, sceneIds)
{
    const box = El(tags.div, classes.simBox);
    const sim = state.sim;
    const grid = El(tags.div, classes.ruleGrid);
    const setSim = (patch) => PatchBackdropUi({
        sim: {
            ...sim,
            ...patch,
        },
    });
    grid.append(
        makeSelect(textOf(rKeys.seat), seats, sim.seatId, (seatId) => setSim({ seatId })),
        makeSelect(textOf(rKeys.region), regions, sim.regionId, (regionId) => setSim({ regionId })),
        makeSelect(textOf(rKeys.nodeType), nodeTypes, sim.nodeType, (nodeType) => setSim({ nodeType })),
        makeSelect(textOf(rKeys.nodeTag), [strings.empty, ...nodeTags], sim.nodeTag, (nodeTag) => setSim({ nodeTag })),
        makeSelect(textOf(rKeys.time), times, sim.timeId, (timeId) => setSim({ timeId })),
        makeSelect(textOf(rKeys.weather), weathers, sim.weatherId, (weatherId) => setSim({ weatherId })),
    );
    const resolved = SimulateMapNodeBackdrop(sim, CurrentBackdropOverrideTable());
    const resultRow = El(tags.div, classes.simResult);
    const msg = resolved.matchedRule
        ? textOf(rKeys.simResolved, {
            scene: resolved.sceneId,
            rule: resolved.matchedRule.id,
        })
        : textOf(rKeys.simFallback, { scene: resolved.sceneId });
    resultRow.append(
        El(tags.span, classes.badgeAccent, msg),
        btn(textOf(rKeys.loadResolved), classes.btn, () =>
        {
            if (sceneIds.includes(resolved.sceneId))
            {
                SelectBackdropScene(resolved.sceneId);
            }
        }),
    );
    box.append(El(tags.div, classes.panelTitle, textOf(rKeys.simTitle)), grid, resultRow);
    return box;
}

function buildRuleRow(rule, index, sceneIds)
{
    const card = El(tags.div, classes.ruleCard);
    card.dataset[attributes.ruleId] = rule.id;
    const updateRule = (mutator) =>
    {
        MutateBackdropRules((list) =>
        {
            if (list[index])
            {
                mutator(list[index]);
            }
        });
        PushBackdropLive();
    };
    const head = El(tags.div, classes.panelHead);
    head.append(
        El(tags.span, classes.badge, rule.id),
        btn(glyphs.remove, classes.iconBtn, () =>
        {
            MutateBackdropRules((list) => list.splice(index, 1));
            PushBackdropLive();
        }),
    );
    const grid = El(tags.div, classes.ruleGrid);
    const weightField = El(tags.div, classes.field);
    const wInput = El(tags.input, classes.input);
    wInput.type = inputTypes.number;
    wInput.min = String(limits.defaultWeight);
    wInput.value = String(rule.weight || limits.defaultWeight);
    wInput.addEventListener(DomEvent.Change, () => updateRule((r) =>
    {
        r.weight = Math.max(limits.defaultWeight, Number(wInput.value) || limits.defaultWeight);
    }));
    weightField.append(El(tags.label, classes.fieldLabel, textOf(rKeys.weight)), wInput);
    const currentTag = rule.nodeTags?.[0] || strings.empty;
    grid.append(
        makeSelect(textOf(rKeys.seat), seats, rule.seatId || strings.empty, (val) => updateRule((r) =>
        {
            r.seatId = val;
        })),
        makeSelect(textOf(rKeys.region), regions, rule.regionId || strings.empty, (val) => updateRule((r) =>
        {
            r.regionId = val;
        })),
        makeSelect(textOf(rKeys.nodeType), nodeTypes, rule.nodeType || strings.empty, (val) => updateRule((r) =>
        {
            r.nodeType = val;
        })),
        makeSelect(textOf(rKeys.nodeTag), [strings.empty, ...nodeTags], currentTag, (val) => updateRule((r) =>
        {
            r.nodeTags = val ? [val] : [];
        })),
        makeSelect(textOf(rKeys.scene), sceneIds, rule.sceneId || sceneIds[0], (val) => updateRule((r) =>
        {
            r.sceneId = val;
        })),
        weightField,
    );
    card.append(head, grid);
    return card;
}

/** Builds the Map Act/Seat/Node-Tag Background Generation Rules block + live Node Simulator. */
export function BuildBackdropRulesBlock(state)
{
    const block = El(tags.div, classes.block);
    const sceneIds = AllBackdropScenes().map((scene) => scene.id);
    const head = El(tags.div, classes.panelHead);
    head.append(
        El(tags.span, classes.panelTitle, textOf(rKeys.title)),
        btn(textOf(rKeys.addRule), classes.btn, () =>
        {
            MutateBackdropRules((list) =>
            {
                list.push({
                    id: [strings.defaultRulePrefix, list.length + 1].join(strings.empty),
                    seatId: state.sim.seatId || strings.empty,
                    regionId: state.sim.regionId || strings.empty,
                    nodeType: state.sim.nodeType || strings.empty,
                    nodeTags: state.sim.nodeTag ? [state.sim.nodeTag] : [],
                    timeId: strings.empty,
                    weatherId: strings.empty,
                    sceneId: state.sceneId || sceneIds[0] || strings.defaultSceneId,
                    weight: limits.defaultWeight,
                    extraLayers: [],
                });
            });
            PushBackdropLive();
        }),
    );
    block.append(head, buildSimulator(state, sceneIds));
    if (!state.rules.length)
    {
        block.append(El(tags.div, classes.muted, textOf(rKeys.empty)));
    }
    else
    {
        state.rules.forEach((rule, idx) => block.append(buildRuleRow(rule, idx, sceneIds)));
    }
    return block;
}
