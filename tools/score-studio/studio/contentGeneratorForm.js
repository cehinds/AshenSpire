// Builds per-tab form fields and reads generator criteria for Tools > Generate content.
import { StudioText } from '../studioText.js';
import { ListLoadouts } from '../loadoutStore.js';
import { GEAR_TYPES } from '../studioToolsModal.js';
import { state } from './studioState.js';
import { registries } from './studioCore.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import modelConfig from './contentGeneratorModel.json' with { type: 'json' };
import config from './contentGenerator.json' with { type: 'json' };

const { defaults, itemKinds, limits, roles, sources } = modelConfig;
const {
    defaultCountsByTab,
    dom,
    equipmentTabKinds,
    initialChecks,
    options,
    tabIds,
    text,
} = config;
const { classes, empty } = dom;
const AUTO_VALUE = defaults.auto;

function makeNode(
    tag,
    className = empty,
    content = empty,
)
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (content)
    {
        node.textContent = content;
    }
    return node;
}

function buildNumberField(
    labelKey,
    value,
    min,
    max,
    onChange,
)
{
    const label = makeNode(DomTag.Label, classes.field, StudioText(labelKey));
    const input = makeNode(DomTag.Input);
    input.type = InputType.number;
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    input.addEventListener(DomEvent.Input, onChange);
    input.addEventListener(DomEvent.Change, onChange);
    label.append(input);
    return {
        node: label,
        read: () => Number(input.value),
    };
}

function buildSeedField(initialSeed, onChange)
{
    const label = makeNode(DomTag.Label, classes.field, StudioText(text.seedLabel));
    const row = makeNode(DomTag.Div, classes.seedRow);
    const input = makeNode(DomTag.Input);
    input.type = InputType.text;
    input.value = String(initialSeed);
    input.addEventListener(DomEvent.Input, onChange);
    const dice = makeNode(DomTag.Button, classes.diceBtn, StudioText(text.diceIcon));
    dice.type = InputType.button;
    dice.title = StudioText(text.diceTip);
    dice.addEventListener(DomEvent.Click, () =>
    {
        const nextSeed = Math.floor(Math.random() * config.diceRange).toString(config.diceRadix);
        input.value = nextSeed;
        onChange();
    });
    row.append(input, dice);
    label.append(row);
    return {
        node: label,
        read: () => input.value.trim() || defaults.seed,
    };
}

function buildSelectField(
    labelKey,
    choiceList,
    initialValue,
    onChange,
)
{
    const label = makeNode(DomTag.Label, classes.field, StudioText(labelKey));
    const select = makeNode(DomTag.Select);
    for (const choice of choiceList)
    {
        const option = makeNode(
            DomTag.Option,
            empty,
            choice.label ?? StudioText(choice.labelKey),
        );
        option.value = choice.value;
        select.append(option);
    }
    if (initialValue !== undefined)
    {
        select.value = String(initialValue);
    }
    select.addEventListener(DomEvent.Change, onChange);
    label.append(select);
    return {
        node: label,
        read: () => select.value,
    };
}

function buildCheckField(labelKey, checked, onChange)
{
    const label = makeNode(DomTag.Label, classes.check);
    const input = makeNode(DomTag.Input);
    input.type = InputType.checkbox;
    input.checked = Boolean(checked);
    input.addEventListener(DomEvent.Change, onChange);
    label.append(input, StudioText(labelKey));
    return {
        node: label,
        read: () => input.checked,
    };
}

function classChoiceOptions()
{
    const builtIn = (registries.classes?.all?.() || []).map(entry => ({
        value: entry.id,
        label: entry.name || entry.id,
    }));
    const custom = (state.customClasses || []).map(entry => ({
        value: entry.id,
        label: entry.name || entry.id,
    }));
    return [
        { value: AUTO_VALUE, labelKey: text.classAuto },
        { value: empty, labelKey: text.classNone },
        ...builtIn,
        ...custom,
    ];
}

function loadoutChoiceOptions()
{
    const list = ListLoadouts().map(entry => ({
        value: entry.id,
        label: entry.name || entry.id,
    }));
    return [
        { value: empty, labelKey: text.noLoadout },
        ...list,
    ];
}

function weaponTypeChoiceOptions()
{
    const types = Object.entries(GEAR_TYPES.weaponTypes || {}).map(([id, entry]) => ({
        value: id,
        label: entry?.label || id,
    }));
    return [
        { value: AUTO_VALUE, labelKey: text.auto },
        ...types,
    ];
}

function defaultCountFor(tabId)
{
    return defaultCountsByTab[tabId] ?? defaults.deckCount;
}

function appendGridAndChecks(container, fields, checks)
{
    const grid = makeNode(DomTag.Div, classes.grid);
    for (const field of fields)
    {
        grid.append(field.node);
    }
    container.append(grid);
    if (checks.length)
    {
        const row = makeNode(DomTag.Div, classes.checksRow);
        for (const check of checks)
        {
            row.append(check.node);
        }
        container.append(row);
    }
}

function buildDecksFields(common, onChange)
{
    const classField = buildSelectField(text.classLabel, classChoiceOptions(), AUTO_VALUE, onChange);
    const archetype = buildSelectField(
        text.archetypeLabel,
        options.deckArchetypes,
        AUTO_VALUE,
        onChange,
    );
    const deckSize = buildNumberField(
        text.deckSizeLabel,
        defaults.deckSize,
        limits.minDeckSize,
        limits.maxDeckSize,
        onChange,
    );
    const maxCopies = buildNumberField(
        text.maxCopiesLabel,
        defaults.maxCopies,
        limits.minCopies,
        limits.maxCopies,
        onChange,
    );
    const cardSource = buildSelectField(
        text.cardSourceLabel,
        options.sources,
        sources.existingOrGenerate,
        onChange,
    );
    const rank = buildSelectField(text.rankLabel, options.ranks, AUTO_VALUE, onChange);
    const setActiveFirst = buildCheckField(
        text.setActiveFirstLabel,
        initialChecks.setActiveFirst,
        onChange,
    );
    return {
        fields: [
            common.count,
            common.seed,
            classField,
            archetype,
            deckSize,
            maxCopies,
            cardSource,
            rank,
        ],
        checks: [setActiveFirst],
        read: () => ({
            count: common.count.read(),
            seed: common.seed.read(),
            classId: classField.read(),
            archetype: archetype.read(),
            deckSize: deckSize.read(),
            maxCopies: maxCopies.read(),
            cardSource: cardSource.read(),
            rank: rank.read() === AUTO_VALUE
                ? AUTO_VALUE
                : Number(rank.read()),
            setActiveFirst: setActiveFirst.read(),
        }),
    };
}

function buildLoadoutsFields(common, onChange)
{
    const classField = buildSelectField(text.classLabel, classChoiceOptions(), AUTO_VALUE, onChange);
    const weaponCount = buildNumberField(
        text.weaponCountLabel,
        defaults.weaponCount,
        limits.minEquipmentCount,
        limits.maxWeapons,
        onChange,
    );
    const armourCount = buildNumberField(
        text.armourCountLabel,
        defaults.armourCount,
        limits.minEquipmentCount,
        limits.maxArmours,
        onChange,
    );
    const relicCount = buildNumberField(
        text.relicCountLabel,
        defaults.relicCount,
        limits.minEquipmentCount,
        limits.maxRelics,
        onChange,
    );
    const itemSource = buildSelectField(
        text.itemSourceLabel,
        options.sources,
        sources.existingOrGenerate,
        onChange,
    );
    const rank = buildSelectField(text.rankLabel, options.ranks, AUTO_VALUE, onChange);
    const rarity = buildSelectField(text.rarityLabel, options.rarities, AUTO_VALUE, onChange);
    return {
        fields: [
            common.count,
            common.seed,
            classField,
            weaponCount,
            armourCount,
            relicCount,
            itemSource,
            rank,
            rarity,
        ],
        checks: [],
        read: () => ({
            count: common.count.read(),
            seed: common.seed.read(),
            classId: classField.read(),
            weaponCount: weaponCount.read(),
            armourCount: armourCount.read(),
            relicCount: relicCount.read(),
            itemSource: itemSource.read(),
            rank: rank.read() === AUTO_VALUE
                ? AUTO_VALUE
                : Number(rank.read()),
            rarity: rarity.read(),
        }),
    };
}

function buildClassesFields(common, onChange)
{
    const archetype = buildSelectField(
        text.archetypeLabel,
        options.classArchetypes,
        AUTO_VALUE,
        onChange,
    );
    const minHp = buildNumberField(
        text.minHpLabel,
        defaults.classMinHp,
        limits.minHp,
        limits.maxHp,
        onChange,
    );
    const maxHp = buildNumberField(
        text.maxHpLabel,
        defaults.classMaxHp,
        limits.minHp,
        limits.maxHp,
        onChange,
    );
    const includeStarterKit = buildCheckField(
        text.includeStarterKitLabel,
        initialChecks.includeStarterKit,
        onChange,
    );
    return {
        fields: [
            common.count,
            common.seed,
            archetype,
            minHp,
            maxHp,
        ],
        checks: [includeStarterKit],
        read: () => ({
            count: common.count.read(),
            seed: common.seed.read(),
            archetype: archetype.read(),
            minHp: minHp.read(),
            maxHp: maxHp.read(),
            includeStarterKit: includeStarterKit.read(),
        }),
    };
}

function buildEnemiesFields(common, onChange)
{
    const role = buildSelectField(text.roleLabel, options.roles, roles.enemy, onChange);
    const tier = buildSelectField(text.tierLabel, options.enemyTiers, AUTO_VALUE, onChange);
    const archetype = buildSelectField(
        text.archetypeLabel,
        options.enemyArchetypes,
        AUTO_VALUE,
        onChange,
    );
    const minLevel = buildNumberField(
        text.minLevelLabel,
        defaults.enemyMinLevel,
        limits.minLevel,
        limits.maxLevel,
        onChange,
    );
    const maxLevel = buildNumberField(
        text.maxLevelLabel,
        defaults.enemyMaxLevel,
        limits.minLevel,
        limits.maxLevel,
        onChange,
    );
    const deckSize = buildNumberField(
        text.movesCountLabel,
        defaults.enemyDeckSize,
        limits.minCopies,
        limits.maxDeckSize,
        onChange,
    );
    const equipFromPool = buildCheckField(
        text.equipFromPoolLabel,
        initialChecks.equipFromPool,
        onChange,
    );
    return {
        fields: [
            common.count,
            common.seed,
            role,
            tier,
            archetype,
            minLevel,
            maxLevel,
            deckSize,
        ],
        checks: [equipFromPool],
        read: () => ({
            count: common.count.read(),
            seed: common.seed.read(),
            role: role.read(),
            tier: tier.read(),
            archetype: archetype.read(),
            minLevel: minLevel.read(),
            maxLevel: maxLevel.read(),
            deckSize: deckSize.read(),
            equipFromPool: equipFromPool.read(),
        }),
    };
}

function buildTagsFields(common, onChange)
{
    const theme = buildSelectField(text.themeLabel, options.tagThemes, AUTO_VALUE, onChange);
    const includeMembers = buildCheckField(
        text.includeMembersLabel,
        initialChecks.includeMembers,
        onChange,
    );
    const includeEffects = buildCheckField(
        text.includeEffectsLabel,
        initialChecks.includeEffects,
        onChange,
    );
    const includeTriggers = buildCheckField(
        text.includeTriggersLabel,
        initialChecks.includeTriggers,
        onChange,
    );
    return {
        fields: [
            common.count,
            common.seed,
            theme,
        ],
        checks: [
            includeMembers,
            includeEffects,
            includeTriggers,
        ],
        read: () => ({
            count: common.count.read(),
            seed: common.seed.read(),
            theme: theme.read(),
            includeMembers: includeMembers.read(),
            includeEffects: includeEffects.read(),
            includeTriggers: includeTriggers.read(),
        }),
    };
}

function buildEquipmentFields(tabId, common, onChange)
{
    const itemKind = equipmentTabKinds[tabId];
    const rarity = buildSelectField(text.rarityLabel, options.rarities, AUTO_VALUE, onChange);
    const rank = buildSelectField(text.rankLabel, options.ranks, AUTO_VALUE, onChange);
    const element = buildSelectField(text.elementLabel, options.elements, AUTO_VALUE, onChange);
    const targetLoadout = buildSelectField(
        text.targetLoadoutLabel,
        loadoutChoiceOptions(),
        empty,
        onChange,
    );
    const extraFields = [];
    let readWeaponType = () => AUTO_VALUE;
    let readRange = () => AUTO_VALUE;
    let readArmourGroup = () => AUTO_VALUE;
    let readTraitCount = () => AUTO_VALUE;
    let readRelicMode = () => AUTO_VALUE;

    if (itemKind === itemKinds.weapon)
    {
        const weaponType = buildSelectField(
            text.weaponTypeLabel,
            weaponTypeChoiceOptions(),
            AUTO_VALUE,
            onChange,
        );
        const range = buildSelectField(text.rangeLabel, options.ranges, AUTO_VALUE, onChange);
        const traits = buildSelectField(
            text.traitCountLabel,
            options.traitCounts,
            AUTO_VALUE,
            onChange,
        );
        extraFields.push(weaponType, range, traits);
        readWeaponType = weaponType.read;
        readRange = range.read;
        readTraitCount = traits.read;
    }
    else if (itemKind === itemKinds.armour)
    {
        const armourGroup = buildSelectField(
            text.armourGroupLabel,
            options.armourGroups,
            AUTO_VALUE,
            onChange,
        );
        const traits = buildSelectField(
            text.traitCountLabel,
            options.traitCounts,
            AUTO_VALUE,
            onChange,
        );
        extraFields.push(armourGroup, traits);
        readArmourGroup = armourGroup.read;
        readTraitCount = traits.read;
    }
    else
    {
        const relicMode = buildSelectField(
            text.relicModeLabel,
            options.relicModes,
            AUTO_VALUE,
            onChange,
        );
        extraFields.push(relicMode);
        readRelicMode = relicMode.read;
    }

    const aimMaxCp = buildCheckField(text.aimMaxCpLabel, initialChecks.aimMaxCp, onChange);
    const applyNaming = buildCheckField(text.applyNamingLabel, initialChecks.applyNaming, onChange);
    return {
        fields: [
            common.count,
            common.seed,
            rarity,
            rank,
            ...extraFields,
            element,
            targetLoadout,
        ],
        checks: [
            aimMaxCp,
            applyNaming,
        ],
        read: () => ({
            count: common.count.read(),
            seed: common.seed.read(),
            kind: itemKind,
            rarity: rarity.read(),
            rank: rank.read() === AUTO_VALUE
                ? AUTO_VALUE
                : Number(rank.read()),
            gearType: readWeaponType(),
            gearGroup: readArmourGroup(),
            range: readRange(),
            element: element.read(),
            traitCount: readTraitCount() === AUTO_VALUE
                ? AUTO_VALUE
                : Number(readTraitCount()),
            relicMode: readRelicMode(),
            targetLoadoutId: targetLoadout.read(),
            aimMaxCp: aimMaxCp.read(),
            applyNaming: applyNaming.read(),
        }),
    };
}

/** Builds the form fields for the active generator tab and returns a criteria reader. */
export function MountTabForm(container, tabId, seed, onChange)
{
    container.replaceChildren();
    const common = {
        count: buildNumberField(
            text.countLabel,
            defaultCountFor(tabId),
            limits.minCount,
            limits.maxCount,
            onChange,
        ),
        seed: buildSeedField(seed, onChange),
    };
    const builders = {
        [tabIds.decks]: () => buildDecksFields(common, onChange),
        [tabIds.loadouts]: () => buildLoadoutsFields(common, onChange),
        [tabIds.classes]: () => buildClassesFields(common, onChange),
        [tabIds.enemies]: () => buildEnemiesFields(common, onChange),
        [tabIds.tags]: () => buildTagsFields(common, onChange),
        [tabIds.weapons]: () => buildEquipmentFields(tabId, common, onChange),
        [tabIds.armors]: () => buildEquipmentFields(tabId, common, onChange),
        [tabIds.relics]: () => buildEquipmentFields(tabId, common, onChange),
    };
    const built = (builders[tabId] || builders[tabIds.decks])();
    appendGridAndChecks(container, built.fields, built.checks);
    return built.read;
}
