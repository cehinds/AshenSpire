// Unified Character Inspector orchestrator: mounts Sections 2–7 inside pane D's scrollable body
// for both Player characters and Enemies, preserving scroll position across live edits.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { ComputeEnemyCR } from '../../../../../src/model/enemyCR.js';
import { studioRegistries } from '../../studioCore.js';
import { El } from '../kit/el.js';
import { InspectedRecord, ShowsRecord } from '../inspector/inspectorState.js';
import { HydrateCharacter } from './characterModel.js';
import { CharacterActionToolbar } from './characterHeader.js';
import { ComputeCharacterDerivedStats } from './characterDerivedStats.js';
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

const { tags, attributes, classes, kindId, tabs, scrollOptions, separators, strings } = config;
const { sections: secKeys, nav: navKeys } = textKeys;
const scrollByCharacter = new Map();
const activeTabByCharacter = new Map();
const focusModeByCharacter = new Map();
const ALL_TAB = tabs.all;

function buildStickyNav(character, body, sectionDefs, activeTab, focusMode)
{
    const nav = El(tags.div, classes.stickyNav);
    const summary = El(tags.div, classes.stickySummary);
    const stats = El(tags.div, classes.stickyStats);
    const derived = ComputeCharacterDerivedStats(character, studioRegistries);
    const { hp, sp, mp } = derived.byId;
    let displayHp = hp.total;
    let enemyCr = null;
    if (character.enemy)
    {
        const enemyDef = studioRegistries.enemies?.has?.(character.id)
            ? studioRegistries.enemies.get(character.id)
            : { id: character.id, hp: [hp.total, hp.total], poiseMax: character.enemyProfile?.poiseMax ?? 0, attributes: character.attributes, moves: {} };
        enemyCr = ComputeEnemyCR(enemyDef, studioRegistries.balance?.levels || {}, { level: character.level });
        if (Number.isFinite(enemyCr.effectiveHp) && enemyCr.effectiveHp > 0)
        {
            displayHp = enemyCr.effectiveHp;
        }
    }
    stats.append(
        El(tags.span, classes.statPill, TextOf(navKeys.hpPill, { value: displayHp })),
        El(tags.span, classes.statPill, TextOf(navKeys.spPill, { value: sp.total })),
        El(tags.span, classes.statPill, TextOf(navKeys.mpPill, { value: mp.total })),
    );
    if (enemyCr)
    {
        stats.append(El(tags.span, classes.statPillCr, TextOf(navKeys.crPill, { value: enemyCr.cr })));
    }
    const allIds = sectionDefs.map((item) => item.id);
    const foldBtns = El(tags.div, classes.stickyStats);
    foldBtns.hidden = focusMode;
    foldBtns.append(
        ActionButton(TextOf(navKeys.expand), classes.ctlBtn, () =>
        {
            focusModeByCharacter.set(character.id, false);
            activeTabByCharacter.set(character.id, ALL_TAB);
            SetAllSectionsCollapsed(allIds, false);
            DrawCharacterInspector(body);
        }, TextOf(navKeys.expandTip)),
        ActionButton(TextOf(navKeys.collapse), classes.ctlBtn, () =>
        {
            focusModeByCharacter.set(character.id, false);
            activeTabByCharacter.set(character.id, ALL_TAB);
            SetAllSectionsCollapsed(allIds, true);
            DrawCharacterInspector(body);
        }, TextOf(navKeys.collapseTip)),
    );
    summary.append(stats, foldBtns);

    const jumpRow = El(tags.div, classes.jumpRow);
    const allBtn = ActionButton(TextOf(navKeys.all), classes.jumpPill, () =>
    {
        focusModeByCharacter.set(character.id, false);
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
                body.scrollTop = 0;
            }
            else
            {
                const target = body.querySelector(`[data-ci-section="${item.id}"]`);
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
    const sectionDefs = [
        { key: 'identity', id: secKeys.identity, short: TextOf(navKeys.identity), build: () => BuildIdentitySection(character) },
        { key: 'stats', id: secKeys.stats, short: TextOf(navKeys.stats), build: () => BuildStatsSection(character) },
        { key: 'loadout', id: secKeys.loadout, short: TextOf(navKeys.loadout), build: () => BuildLoadoutSection(character) },
        { key: 'deck', id: secKeys.deck, short: TextOf(navKeys.deck), build: () => BuildDeckSection(character) },
        ...(character.enemy
            ? [{ key: 'enemy', id: secKeys.enemy, short: TextOf(navKeys.enemy), build: () => BuildEnemySection(character) }]
            : []),
        { key: 'sprites', id: secKeys.sprites, short: TextOf(navKeys.sprites), build: () => BuildSpritesSection(character) },
    ];
    let activeTab = activeTabByCharacter.get(character.id) || ALL_TAB;
    if (activeTab !== ALL_TAB && !sectionDefs.some((item) => item.id === activeTab))
    {
        activeTab = ALL_TAB;
        activeTabByCharacter.set(character.id, ALL_TAB);
        focusModeByCharacter.set(character.id, false);
    }
    const focusMode = Boolean(focusModeByCharacter.get(character.id)) && activeTab !== ALL_TAB;
    const root = El(tags.div, classes.root);
    const stickyTop = El(tags.div, classes.stickyChrome);
    stickyTop.append(
        CharacterActionToolbar(character),
        buildStickyNav(character, body, sectionDefs, activeTab, focusMode),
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
