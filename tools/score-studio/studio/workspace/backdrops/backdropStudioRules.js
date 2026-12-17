// Map Act / Seat / Region / Node-Type / Multi-Node-Tag Background Generation Rules editor,
// Per-Rule Extra Layer attachments, and live deterministic Node Simulator with weighted % odds.
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import {
    AllBackdropAssets,
    AllBackdropScenes,
    SimulateMapNodeBackdrop,
} from './backdropCatalogModel.js';
import { AnalyzeBackdropRuleMatches } from './backdropStudioAnalysis.js';
import {
    CurrentBackdropOverrideTable,
    MutateBackdropRules,
    PatchBackdropUi,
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
    stackIds,
    motionIds,
    layerRoles,
    defaults,
    limits,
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
    const node = El(DomTag.Button, className, label);
    node.type = InputType.button;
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
    const wrap = El(DomTag.Div, classes.field);
    const select = El(DomTag.Select, classes.select);
    select.setAttribute(DomAttr.ariaLabel, labelText);
    for (const val of values)
    {
        const opt = El(DomTag.Option, strings.empty, val || textOf(rKeys.anyOption));
        opt.value = val;
        opt.selected = val === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), select);
    return wrap;
}

function buildSimulator(state, sceneIds)
{
    const box = El(DomTag.Div, classes.simBox);
    const sim = state.sim;
    const grid = El(DomTag.Div, classes.ruleGrid);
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
    const table = CurrentBackdropOverrideTable();
    const resolved = SimulateMapNodeBackdrop(sim, table);
    const allMatches = AnalyzeBackdropRuleMatches(sim, table);
    const resultRow = El(DomTag.Div, classes.simResult);
    const msg = resolved.matchedRule
        ? textOf(rKeys.simResolved, {
            scene: resolved.sceneId,
            rule: resolved.matchedRule.id,
        })
        : textOf(rKeys.simFallback, { scene: resolved.sceneId });
    resultRow.append(
        El(DomTag.Span, classes.badgeAccent, msg),
        btn(textOf(rKeys.loadResolved), classes.btn, () =>
        {
            if (sceneIds.includes(resolved.sceneId))
            {
                SelectBackdropScene(resolved.sceneId);
            }
        }),
    );
    box.append(El(DomTag.Div, classes.panelTitle, textOf(rKeys.simTitle)), grid, resultRow);
    if (allMatches.length > defaults.zero)
    {
        const oddsRow = El(DomTag.Div, classes.oddsList);
        for (const entry of allMatches)
        {
            oddsRow.append(
                El(DomTag.Span, classes.badge, textOf(rKeys.oddsEntry, {
                    rule: entry.rule.id,
                    scene: entry.sceneId,
                    pct: entry.percent,
                })),
            );
        }
        box.append(oddsRow);
    }
    return box;
}

function buildRuleRow(rule, index, sceneIds)
{
    const card = El(DomTag.Div, classes.ruleCard);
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
    };
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.badge, rule.id),
        btn(textOf(rKeys.addExtraLayer), classes.btn, () =>
        {
            const firstAsset = AllBackdropAssets()[defaults.zero]?.asset || strings.empty;
            updateRule((r) =>
            {
                r.extraLayers = Array.isArray(r.extraLayers) ? r.extraLayers : [];
                const nextNum = r.extraLayers.length + defaults.one;
                r.extraLayers.push({
                    id: [strings.defaultExtraPrefix, nextNum].join(strings.empty),
                    label: [strings.defaultExtraPrefix, nextNum].join(strings.empty),
                    asset: firstAsset,
                    role: layerRoles[defaults.zero],
                    stack: stackIds.foreground,
                    motionMode: motionIds.loop,
                    visible: defaults.visible,
                    opacity: defaults.opacity,
                    scale: defaults.scale,
                    loop: {
                        durationMs: limits.defaultDuration,
                        speedX: limits.defaultLoopSpeedX,
                        speedY: defaults.zero,
                        repeatX: defaults.repeatX,
                        repeatY: defaults.repeatY,
                        tileSize: limits.defaultTileSize,
                    },
                });
            });
        }),
        btn(glyphs.remove, classes.iconBtn, () =>
        {
            MutateBackdropRules((list) => list.splice(index, defaults.one));
        }),
    );
    const grid = El(DomTag.Div, classes.ruleGrid);
    const weightField = El(DomTag.Div, classes.field);
    const wInput = El(DomTag.Input, classes.input);
    wInput.type = InputType.number;
    wInput.min = String(limits.defaultWeight);
    wInput.value = String(rule.weight || limits.defaultWeight);
    wInput.addEventListener(DomEvent.Change, () => updateRule((r) =>
    {
        r.weight = Math.max(limits.defaultWeight, Number(wInput.value) || limits.defaultWeight);
    }));
    weightField.append(El(DomTag.Label, classes.fieldLabel, textOf(rKeys.weight)), wInput);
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
        makeSelect(textOf(rKeys.scene), sceneIds, rule.sceneId || sceneIds[defaults.zero], (val) => updateRule((r) =>
        {
            r.sceneId = val;
        })),
        weightField,
    );

    const activeTags = new Set(Array.isArray(rule.nodeTags) ? rule.nodeTags : []);
    const tagRow = El(DomTag.Div, classes.tagChips);
    for (const tag of nodeTags)
    {
        const chip = btn(tag, classes.pillBtn, () => updateRule((r) =>
        {
            const set = new Set(Array.isArray(r.nodeTags) ? r.nodeTags : []);
            if (set.has(tag))
            {
                set.delete(tag);
            }
            else
            {
                set.add(tag);
            }
            r.nodeTags = [...set];
        }));
        chip.dataset[attributes.nodeTag] = tag;
        chip.classList.toggle(classes.active, activeTags.has(tag));
        tagRow.append(chip);
    }

    card.append(
        head,
        grid,
        El(DomTag.Div, classes.fieldLabel, textOf(rKeys.nodeTagsMulti)),
        tagRow,
    );

    const extras = Array.isArray(rule.extraLayers) ? rule.extraLayers : [];
    if (extras.length > defaults.zero)
    {
        const extraList = El(DomTag.Div, classes.extraLayerList);
        extras.forEach((extra, extraIdx) =>
        {
            const row = El(DomTag.Div, classes.panelHead);
            row.append(
                El(
                    DomTag.Span,
                    classes.badgeAccent,
                    [extra.id, extra.motionMode].join(separators.colon),
                ),
                btn(glyphs.remove, classes.iconBtn, () => updateRule((r) =>
                {
                    r.extraLayers.splice(extraIdx, defaults.one);
                })),
            );
            extraList.append(row);
        });
        card.append(
            El(DomTag.Div, classes.fieldLabel, textOf(rKeys.extraLayersTitle)),
            extraList,
        );
    }
    return card;
}

/** Builds the Map Act/Seat/Multi-Node-Tag Generation Rules block + live Node Simulator. */
export function BuildBackdropRulesBlock(state)
{
    const block = El(DomTag.Div, classes.block);
    const sceneIds = AllBackdropScenes().map((scene) => scene.id);
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(rKeys.title)),
        btn(textOf(rKeys.addRule), classes.btn, () =>
        {
            MutateBackdropRules((list) =>
            {
                list.push({
                    id: [strings.defaultRulePrefix, list.length + defaults.one].join(strings.empty),
                    seatId: state.sim.seatId || strings.empty,
                    regionId: state.sim.regionId || strings.empty,
                    nodeType: state.sim.nodeType || strings.empty,
                    nodeTags: state.sim.nodeTag ? [state.sim.nodeTag] : [],
                    timeId: strings.empty,
                    weatherId: strings.empty,
                    sceneId: state.sceneId || sceneIds[defaults.zero] || strings.defaultSceneId,
                    weight: limits.defaultWeight,
                    extraLayers: [],
                });
            });
        }),
    );
    block.append(head, buildSimulator(state, sceneIds));
    if (!state.rules.length)
    {
        block.append(El(DomTag.Div, classes.muted, textOf(rKeys.empty)));
    }
    else
    {
        state.rules.forEach((rule, idx) => block.append(buildRuleRow(rule, idx, sceneIds)));
    }
    return block;
}
