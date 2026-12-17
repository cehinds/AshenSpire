// Unified Character Inspector orchestrator: mounts Sections 2–7 inside pane D's scrollable body
// for both Player characters and Enemies, preserving scroll position across live edits.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { ArrangeCharacterGroups } from '../inspector/propertyLayout.js';
import { DomTag } from '../../kit/dom.js';
import { ComputeEnemyCR } from '../../../../../src/model/enemyCR.js';
import { studioRegistries } from '../../studioCore.js';
import { El } from '../kit/el.js';
import { InspectedRecord, ShowsRecord } from '../inspector/inspectorState.js';
import { HydrateCharacter } from './characterModel.js';
import { CharacterActionToolbar } from './characterHeader.js';
import { ComputeCharacterDerivedStats } from './characterDerivedStats.js';
import { UseClassSpecials, UseCustomClasses } from './characterClassCard.js';
import { OpenProjectCarrier, OpenProjectClassSpecials } from './projectClassSpecials.js';
import { UseProjectCarriers } from './characterModifiers.js';
import { state } from '../../studioState.js';
import { BuildIdentitySection } from './characterIdentitySection.js';
import { BuildStatsSection } from './characterStatsSection.js';
import { BuildLoadoutSection } from './characterLoadoutSection.js';
import { BuildDeckSection } from './characterDeckSection.js';
import { BuildEnemySection } from './characterEnemySection.js';
import { BuildSpritesSection } from './characterSpritesSection.js';
import {
    ActionButton,
    OpenSection,
    SetAllSectionsCollapsed,
    TextOf,
} from './characterUiHelpers.js';

UseCustomClasses(() => state.customClasses);
UseClassSpecials(OpenProjectClassSpecials);
UseProjectCarriers(OpenProjectCarrier);

const {
    numbers: ciNums,
    flags: ciFlags,
    attributes,
    classes,
    kindId,
    tabs,
    sectionKeys,
    selectors,
    scrollOptions,
    separators,
    strings,
} = config;
const {
    sections: secKeys,
    nav: navKeys,
} = textKeys;
const scrollByCharacter = new Map();
const activeTabByCharacter = new Map();
const focusModeByCharacter = new Map();
const ALL_TAB = tabs.all;

function buildEnemyCrSummary(character, fallbackHp)
{
    if (!character.enemy)
    {
        return null;
    }
    const enemyDef = studioRegistries.enemies?.has?.(character.id)
        ? studioRegistries.enemies.get(character.id)
        : {
            id: character.id,
            hp: [fallbackHp, fallbackHp],
            poiseMax: character.enemyProfile?.poiseMax ?? ciNums.zero,
            attributes: character.attributes,
            moves: {},
        };
    return ComputeEnemyCR(
        enemyDef,
        studioRegistries.balance?.levels || {},
        { level: character.level },
    );
}

function buildStickyNav({
    character,
    body,
    sectionDefs,
    activeTab,
    focusMode,
})
{
    const nav = El(DomTag.Div, classes.stickyNav);
    const summary = El(DomTag.Div, classes.stickySummary);
    const stats = El(DomTag.Div, classes.stickyStats);
    const derived = ComputeCharacterDerivedStats(character, studioRegistries);
    const { hp, sp, mp } = derived.byId;
    const enemyCr = buildEnemyCrSummary(character, hp.total);
    const hasEffectiveHp = enemyCr
        && Number.isFinite(enemyCr.effectiveHp)
        && enemyCr.effectiveHp > ciNums.zero;
    const displayHp = hasEffectiveHp
        ? enemyCr.effectiveHp
        : hp.total;
    stats.append(
        El(DomTag.Span, classes.statPill, TextOf(navKeys.hpPill, { value: displayHp })),
        El(DomTag.Span, classes.statPill, TextOf(navKeys.spPill, { value: sp.total })),
        El(DomTag.Span, classes.statPill, TextOf(navKeys.mpPill, { value: mp.total })),
    );
    if (enemyCr)
    {
        const crPillText = TextOf(navKeys.crPill, { value: enemyCr.cr });
        stats.append(El(DomTag.Span, classes.statPillCr, crPillText));
    }
    const allIds = sectionDefs.map((item) => item.id);
    const foldBtns = El(DomTag.Div, classes.stickyStats);
    foldBtns.hidden = focusMode;
    foldBtns.append(
        ActionButton(
            TextOf(navKeys.expand),
            classes.ctlBtn,
            () =>
            {
                focusModeByCharacter.set(character.id, ciFlags.no);
                activeTabByCharacter.set(character.id, ALL_TAB);
                SetAllSectionsCollapsed(allIds, ciFlags.no);
                DrawCharacterInspector(body);
            },
            TextOf(navKeys.expandTip),
        ),
        ActionButton(
            TextOf(navKeys.collapse),
            classes.ctlBtn,
            () =>
            {
                focusModeByCharacter.set(character.id, ciFlags.no);
                activeTabByCharacter.set(character.id, ALL_TAB);
                SetAllSectionsCollapsed(allIds, ciFlags.yes);
                DrawCharacterInspector(body);
            },
            TextOf(navKeys.collapseTip),
        ),
    );
    summary.append(stats, foldBtns);

    const jumpRow = El(DomTag.Div, classes.jumpRow);
    const allBtn = ActionButton(TextOf(navKeys.all), classes.jumpPill, () =>
    {
        focusModeByCharacter.set(character.id, ciFlags.no);
        activeTabByCharacter.set(character.id, ALL_TAB);
        DrawCharacterInspector(body);
    });
    allBtn.classList.toggle(classes.active, !focusMode && activeTab === ALL_TAB);
    jumpRow.append(allBtn);
    for (const item of sectionDefs)
    {
        const pill = ActionButton(item.short, classes.jumpPill, () =>
        {
            const alreadySelected = activeTabByCharacter.get(character.id) === item.id;
            activeTabByCharacter.set(character.id, item.id);
            if (alreadySelected)
            {
                focusModeByCharacter.set(character.id, !focusModeByCharacter.get(character.id));
            }
            OpenSection(item.id);
            DrawCharacterInspector(body);
            if (focusModeByCharacter.get(character.id))
            {
                body.scrollTop = ciNums.zero;
            }
            else
            {
                const sectionSelector = `[${selectors.sectionDataAttr}="${item.id}"]`;
                const target = body.querySelector(sectionSelector);
                target?.scrollIntoView?.(scrollOptions);
            }
        });
        pill.classList.toggle(classes.active, activeTab === item.id);
        pill.dataset[attributes.jumpData] = item.key;
        jumpRow.append(pill);
    }
    nav.append(summary, jumpRow);
    return nav;
}

/** True when pane D is currently inspecting a Character record. */
export function IsCharacterInspected()
{
    return ShowsRecord() && InspectedRecord()?.kind === kindId;
}

function buildSectionDefs(character)
{
    const defs = [
        {
            key: sectionKeys.identity,
            id: secKeys.identity,
            short: TextOf(navKeys.identity),
            build: () => BuildIdentitySection(character),
        },
        {
            key: sectionKeys.stats,
            id: secKeys.stats,
            short: TextOf(navKeys.stats),
            build: () => BuildStatsSection(character),
        },
        {
            key: sectionKeys.loadout,
            id: secKeys.loadout,
            short: TextOf(navKeys.loadout),
            build: () => BuildLoadoutSection(character),
        },
        {
            key: sectionKeys.deck,
            id: secKeys.deck,
            short: TextOf(navKeys.deck),
            build: () => BuildDeckSection(character),
        },
    ];
    if (character.enemy)
    {
        defs.push({
            key: sectionKeys.enemy,
            id: secKeys.enemy,
            short: TextOf(navKeys.enemy),
            build: () => BuildEnemySection(character),
        });
    }
    defs.push({
        key: sectionKeys.sprites,
        id: secKeys.sprites,
        short: TextOf(navKeys.sprites),
        build: () => BuildSpritesSection(character),
    });
    return defs;
}

/** Renders the full unified Character Inspector into pane D's body node. */
export function DrawCharacterInspector(body)
{
    const target = InspectedRecord();
    const character = target && HydrateCharacter(target.id);
    if (!character || !body)
    {
        return;
    }
    const existingRoot = body.querySelector([separators.dot, classes.root].join(strings.empty));
    if (existingRoot)
    {
        scrollByCharacter.set(character.id, body.scrollTop);
    }
    const sectionDefs = ArrangeCharacterGroups(buildSectionDefs(character));
    let activeTab = activeTabByCharacter.get(character.id) || ALL_TAB;
    if (activeTab !== ALL_TAB && !sectionDefs.some((item) => item.id === activeTab))
    {
        activeTab = ALL_TAB;
        activeTabByCharacter.set(character.id, ALL_TAB);
        focusModeByCharacter.set(character.id, ciFlags.no);
    }
    const focusMode = Boolean(focusModeByCharacter.get(character.id)) && activeTab !== ALL_TAB;
    const root = El(DomTag.Div, classes.root);
    const stickyTop = El(DomTag.Div, classes.stickyChrome);
    stickyTop.append(
        CharacterActionToolbar(character),
        buildStickyNav({
            character,
            body,
            sectionDefs,
            activeTab,
            focusMode,
        }),
    );
    const sectionNodes = sectionDefs.map((item) =>
    {
        const node = item.build();
        node.hidden = focusMode && activeTab !== item.id;
        return node;
    });
    root.append(stickyTop, ...sectionNodes);
    body.replaceChildren(root);
    const savedScroll = scrollByCharacter.get(character.id);
    if (savedScroll && !focusMode)
    {
        body.scrollTop = savedScroll;
    }
}
