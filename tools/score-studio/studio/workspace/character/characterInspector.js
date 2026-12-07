// Unified Character Inspector orchestrator: mounts Sections 2–7 inside pane D's scrollable body
// for both Player characters and Enemies, preserving scroll position across live edits.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { InspectedRecord, ShowsRecord } from '../inspector/inspectorState.js';
import { HydrateCharacter } from './characterModel.js';
import { CharacterActionToolbar } from './characterHeader.js';
import { ActionButton, ExpandSection, TextOf } from './characterUiHelpers.js';
import { BuildIdentitySection } from './characterIdentitySection.js';
import { BuildStatsSection } from './characterStatsSection.js';
import { BuildLoadoutSection } from './characterLoadoutSection.js';
import { BuildDeckSection } from './characterDeckSection.js';
import { BuildEnemySection } from './characterEnemySection.js';
import { BuildSpritesSection } from './characterSpritesSection.js';

const {
    tags,
    attributes,
    classes,
    kindId,
    characterKinds,
    jumpOrder,
    scrollOptions,
    separators,
    strings,
} = config;
const { jump: jKeys, sections: secKeys } = textKeys;
const scrollByCharacter = new Map();

function findSectionNode(root, sectionId)
{
    return Array.from(root.children).find(
        (child) => child.dataset?.[attributes.sectionData] === sectionId,
    );
}

function buildJumpBar(character, root)
{
    const nav = El(tags.div, classes.jumpBar);
    for (const key of jumpOrder)
    {
        if (key === characterKinds.enemy && !character.enemy)
        {
            continue;
        }
        const sectionId = secKeys[key];
        const pill = ActionButton(TextOf(jKeys[key]), classes.jumpPill, () =>
        {
            const target = findSectionNode(root, sectionId);
            ExpandSection(sectionId, target);
            target?.scrollIntoView?.(scrollOptions);
        });
        pill.dataset[attributes.jumpData] = key;
        nav.append(pill);
    }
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
    const root = El(tags.div, classes.root);
    const sections = [
        CharacterActionToolbar(character),
        buildJumpBar(character, root),
        BuildIdentitySection(character),
        BuildStatsSection(character),
        BuildLoadoutSection(character),
        BuildDeckSection(character),
    ];
    if (character.enemy)
    {
        sections.push(BuildEnemySection(character));
    }
    sections.push(BuildSpritesSection(character));
    root.append(...sections);
    body.replaceChildren(root);
    const savedScroll = scrollByCharacter.get(character.id);
    if (savedScroll)
    {
        body.scrollTop = savedScroll;
    }
}
