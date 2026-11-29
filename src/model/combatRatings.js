import { ChannelLabel } from './damageChannels.js';
import { TraditionSpellPower } from './spellTraditions.js';
import { DEFAULT_BARRIER_POISE_PER_STACK } from '../content/barrierPoise.js';
import { fixCoreEnabled, fixCoreWardDisabled } from './fixCoreMechanics.js';
import { PoiseEnabled } from './simpleCombatFlags.js';
import { fixCoreRules } from './fixCoreRulesCache.js';
import { gameProfileRatingReceipt } from './gameProfileRun.js';
import { stanceRatingBonus } from './stanceRules.js';
import { equippedPieces } from './loadout.js';
import { resolveUpgradedRelic } from './itemUpgrades.js';
import { cardIsMagical } from './attackCardDamage.js';
import {
    attributeRatingReceipt,
    equipmentRatingBase,
    ratingAttributeIds,
    ratingIds,
} from './ratingFormula.js';
import { STAT_ROW_KEY_PREFIX, STAT_ROW_NO_MAX } from './statRows.js';
import { resolvedRuleRow } from './derivedStats.js';
import { combatRules as damageTypeRules } from '../content/combatRules.js';

export { ratingIds };
const attributes = ratingAttributeIds;
export const combatRatingDefaults = {
    enabled: true,
    // THE FIVE FORMULAS ARE NOT HERE (ruleset 7). AR, DR, PR, Poise and Ward
    // are rows of the derived-stat table (content/derivedStats.js), edited under
    // Advanced → Stats with every other stat, and `ratings` is filled with the
    // rows a run reads (model/statRows.js ratingsConfigFor). Equipment, relic
    // and status bonuses are added afterward by their owning receipts.
    // schoolTaken: the share of a hit a creature with an authored school
    // resistance still takes (0.75 → floor(0.75 × damage); 0.1 is the floor, a
    // 90% cap). wardPool: the share of the Ward rating that becomes the Ward pool
    // a combatant starts each fight with (1: full Ward, restored every fight).
    // poisePool: the same for Poise, the physical twin: the share of the Poise
    // rating that becomes the Poise pool a combatant starts each fight with.
    resistance: {
        physicalK: 100,
        magicalK: 100,
        statusK: 100,
        maximum: 0.8,
        schoolTaken: 0.75,
        wardPool: 1,
        poisePool: 1,
    },
    impact: {
        magic: 1,
        light: 1,
        medium: 2,
        heavy: 3,
        colossal: 4,
        lightMaxWeight: 3,
        mediumMaxWeight: 6,
        heavyMaxWeight: 8,
        unarmed: 1,
        enemyPhysical: 1,
    },
    breaks: { poiseActionLoss: 1, wardActionLoss: 1, thresholdGrowth: 1.25, recoveryPerTurn: 0 },
    // The magic share of each damage type (content/combatRules.js is the
    // default): the share of a hit that is Barrier/Ward rather than Block. A
    // card or weapon may still override it for its own hits.
    damageTypes: Object.fromEntries(
        Object.entries(damageTypeRules.damageTypes).map(([id, type]) => [id, type.magicShare]),
    ),
    // The magic share of a melee spell and of a martial technique with spell effects (content/combatRules.js).
    magicSplit: { ...damageTypeRules.magicSplit },
    statuses: {
        bleed: { poise: 1, ward: 0 },
        frost: { poise: 0.5, ward: 0.5 },
        insanity: { poise: 0, ward: 1 },
        madness: { poise: 0, ward: 1 },
        crimsonBlight: { poise: 0.5, ward: 0.5 },
        necroticBlight: { poise: 0.5, ward: 0.5 },
        venom: { poise: 1, ward: 0 },
        burn: { poise: 0.25, ward: 0.75 },
    },
};
const prefix = 'gameConfig.combatRatings.';
const words = s => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());

/**
 * ratingLabel(id) → what a PLAYER calls this rating.
 *
 * AR, DR and PR are acronyms; Poise and Ward are words. The tab name below has
 * always known that ("Poise formula", not "POISE formula") — the ROWS did not,
 * so one menu carried "POISE — Base" and "Straight Sword — additional WARD"
 * beside a tab spelling the same two the ordinary way, across some seven
 * hundred rows. One reader now, so the tab and its rows cannot disagree
 * (owner, 2026-09-21: "make them consistent with what I see with each other").
 */
const ratingLabel = (id) => (id === 'poise' || id === 'ward' ? words(id) : ChannelLabel(id));

/**
 * phrase(id) → a key-derived label that reads like the ones beside it.
 *
 * `words()` splits camelCase and capitalises every word, which is right for a
 * NAME and wrong for a phrase. In this file it produced "Poise Action Loss"
 * and "Recovery Per Turn" directly beside the hand-written "Break threshold
 * multiplier" in the same tab — the same one-fact-two-voices split the
 * Advanced menu had everywhere else. Only the first word keeps its capital.
 * An all-caps acronym survives ("poiseDamageAR" → "Poise damage AR"); a
 * proper noun spelled in camelCase does not ("wyrmLord" → "Wyrm lord"), so
 * this is for field names, never for anything the game shows as a name.
 *
 * An enemy MOVE is a name. Combat shows it as one — "Halberd Sweep" on the
 * move card, the intent and the history (enemyMoveCards.js, combat.js) — so
 * its settings row uses the same spelling, not this.
 */
const phrase = (id) =>
    words(id).replace(/(?!^)\b([A-Z])(?=[a-z])/g, (letter) => letter.toLowerCase());

export function ratingSourceKey(piece)
{
    return piece.kind === 'armor' ? `armor:${piece.classId}:${piece.id}` : `armament:${piece.id}`;
}

// One lookup per bundle, not one scan per row: `resolveCombatRatings` asks for
// a piece by its rating source on every equipment row it reads.
const itemsByRatingSource = new WeakMap();
function itemByRatingSource(bundle)
{
    let index = itemsByRatingSource.get(bundle);
    if (!index)
    {
        index = Object.fromEntries(
            [...(bundle?.equipment?.armaments || []), ...(bundle?.equipment?.armour || [])]
                .map(piece => [ratingSourceKey(piece), piece]),
        );
        itemsByRatingSource.set(bundle, index);
    }
    return index;
}

// The ceiling a rating row has always had, named once so the row, the
// validator and the legacy migration cannot drift.
const ITEM_RATING_MAX = 999;

/**
 * THE ITEM'S RATINGS ARE THE ITEM'S OWN NUMBERS (owner, 2026-09-21: "if I edit
 * the AR in the settings for straight sword to 2 then it should show 2 on the
 * card and in combat + AR bonuses"). The per-item rows used to be a second
 * table of PLUSES on top of the authored columns, so the settings panel and the
 * item card disagreed by whatever the plus was, and a rating the owner wanted
 * LOWER than the authored one could not be typed at all. The rows are the
 * columns now: `itemRatings.<source>.<rating>` opens on the authored value and
 * whatever stands there is the item's rating everywhere — the card, the
 * equipment receipt and combat, with attributes, relics and statuses added on
 * top of it exactly as before.
 *
 * `authoredItemRatings` is the one reader of that projection, so the settings
 * row, the item column and the combat receipt cannot drift apart.
 */
export function authoredItemRatings(equipment, piece)
{
    // An armament carries no AR, DR or PR any more (owner, 2026-11-18): damage reads STR, Block DEX, magic max(INT, WIS).
    return {
        ar: 0,
        dr: 0,
        pr: 0,
        poise: piece.kind === 'armor' ? piece.poiseThreshold || 0 : 0,
        ward: 0,
    };
}

/**
 * itemRatingColumn(equipment, piece, id) → the authored field this rating is
 * WRITTEN BACK to, or null when the item has no column for it.
 *
 * One column carries the attack rating and the school of the piece's attack
 * profile decides which rating it feeds (SPEC §13.4: physical Attack Rating
 * contributes AR, magical contributes PR), so a staff's PR and a sword's AR are
 * the same field seen from two sides. An armament's `poiseThreshold` is its
 * WEIGHT (`statProjection.ARMOUR_WEIGHT_RULE`), never its Poise, so it is left
 * alone; a rating with no column is still configurable and still reaches
 * combat, it just has nowhere on the card to print.
 */
export function itemRatingColumn(equipment, piece, id)
{
    // ARMOUR AUTHORS NO ATTACK RATING AT ALL. It carries `poiseThreshold` and
    // nothing else, so treating "no attack profile" as "physical, therefore the
    // attackRating column" stamped a field onto an outfit that content never
    // gives one — and the row's note then promised a card that prints only DR
    // and Poise would show it.
    if (piece.kind === 'armor')
    {
        return id === 'poise' ? 'poiseThreshold' : null;
    }
    if (id === 'poise')
    {
        return piece.kind === 'armor' ? 'poiseThreshold' : null;
    }
    return null;
}

/**
 * The stored number as the ROW resolves it, not as this file would like it.
 *
 * THREE ANSWERS TO ONE STORED VALUE is what refusing gave (review, #1242): the
 * settings panel floors and clamps a hand-edited `2.7` to 2 and shows it, and
 * rejecting it here left the column on the authored 5 — the panel and the card
 * disagreeing, which is the defect this whole change exists to end. The rule is
 * `normalizeTunedNumber` (src/ui/models/CardSizeModel.js), the one gate every
 * other number row runs through: unreadable is unset, anything else is floored
 * into the row's own domain. It is restated rather than imported because a
 * model may not reach into the UI layer, and a test pins the two together.
 */
function itemRatingSetting(settings, piece, id)
{
    const raw = settings[`${prefix}itemRatings.${ratingSourceKey(piece)}.${id}`];
    const value = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
    if (raw === undefined || raw === null || raw === '' || !Number.isFinite(value))
    {
        return undefined;
    }
    return Math.min(ITEM_RATING_MAX, Math.max(0, Math.floor(value)));
}

/**
 * applyItemRatingConfig(configured, authored, settings)
 *
 * The column, not a second table. Everything that shows an item's rating — the
 * item card, the Armoury comparison, `ratingReceipt` through `equippedPieces` —
 * reads the piece, so the configured number is written onto the piece and there
 * is nothing left for those readers to miss. Ratings with no column
 * (`itemRatingColumn` → null) stay in the rules object, where the receipt picks
 * them up.
 */
export function applyItemRatingConfig(configured, authored, settings = {})
{
    const write = (piece) =>
    {
        let next = piece;
        for (const id of ratingIds)
        {
            const column = itemRatingColumn(authored.equipment, piece, id);
            if (!column)
            {
                continue;
            }
            const value = itemRatingSetting(settings, piece, id);
            if (value === undefined || next[column] === value)
            {
                continue;
            }
            next = { ...next, [column]: value };
        }
        return next;
    };
    const equipment = configured.equipment || authored.equipment || {};
    configured.equipment = {
        ...equipment,
        armaments: (equipment.armaments || []).map(write),
        armour: (equipment.armour || []).map(write),
    };
}

export function combatRatingRows(bundle)
{
    const rows = [];
    const add = (path, def, label, topic, extra = {}) => rows.push({
        cat: 'Advanced',
        advancedGroup: 'Stats',
        statTopic: topic,
        key: prefix + path,
        def,
        label,
        ...(typeof def === 'number'
            ? { type: 'number', min: 0, max: 999, step: 0.01, integer: false }
            : {}),
        note: 'Applies to new runs. Existing runs and combat saves keep their rules.',
        ...extra,
    });
    add('enabled', true, 'Enable ratings, Poise & Ward', 'General', {
        note:
            'On: Poise and Ward come from their stat rows under each topic. Off: Poise uses its older conversion and meter, shown under Poise. Applies to new runs.',
    });
    // (The per-rating formulas and the global multiplier moved to the stat rows
    // — Advanced → Stats → AR, DR, PR, Poise, Ward — in ruleset 7. Their old
    // keys are dropped on import: model/advancedConfig.js.)
    for (const group of ['resistance', 'impact', 'breaks'])
    {
        for (const [field, value] of Object.entries(combatRatingDefaults[group]))
        {
            add(
                `${group}.${field}`,
                value,
                ({
                    physicalK: 'Poise resistance curve',
                    magicalK: 'Ward resistance curve',
                    statusK: 'Status resistance curve',
                    maximum: 'Resistance cap',
                    magic: 'Magic impact',
                    lightMaxWeight: 'Light weapon weight limit',
                    mediumMaxWeight: 'Medium weapon weight limit',
                    heavyMaxWeight: 'Heavy weapon weight limit',
                    thresholdGrowth: 'Break threshold multiplier',
                    schoolTaken: 'Resisted school damage taken',
                    wardPool: 'Ward pool share',
                    poisePool: 'Poise pool share',
                })[field] || phrase(field),
                words(group),
                {
                    min: field.endsWith('K')
                        ? 0.01
                        : field === 'thresholdGrowth'
                        ? 1
                        : field === 'schoolTaken'
                        ? 0.1
                        : 0,
                    max: field === 'maximum'
                        ? 0.95
                        : field === 'schoolTaken' || field === 'wardPool' || field === 'poisePool'
                        ? 1
                        : 999,
                    note: field === 'schoolTaken'
                        ? 'A creature resistant to a damage school takes this share of the hit, rounded down: 0.75 takes 75%, 0.5 takes half. Never below 0.1 (90% resistance).'
                        : field === 'wardPool'
                        ? 'Each combatant starts every fight with this share of its Ward rating as its Ward pool: 1 means full. Ward absorbs hits (each hit still lets at least 1 through), is spent by what it absorbs, and does not regenerate unless a card, feat, class feature or relic restores it.'
                        : field === 'poisePool'
                        ? 'Physical only. Each combatant starts every fight with this share of its Poise rating as its Poise pool: 1 means full. Poise absorbs physical hits after Block (each hit still lets at least 1 through), is spent by what it absorbs, and does not regenerate unless a card, feat, class feature or relic restores it. A break staggers an enemy or costs a player Stamina next turn.'
                        : field.endsWith('K')
                        ? 'Rating needed for 50% resistance before the cap. A higher value makes resistance weaker.'
                        : field === 'maximum'
                        ? 'Maximum damage or status reduction: 0.8 means 80%.'
                        : field === 'thresholdGrowth'
                        ? 'After a break, multiply the threshold by this amount. 1.25 means 25% higher; 1 disables growth.'
                        : group === 'impact'
                        ? 'Physical hits pressure Poise; magical hits pressure Ward. Only hits that pass Block cause impact.'
                        : 'Applies to new runs.',
                    integer: group === 'impact' || field.endsWith('ActionLoss')
                        || field === 'recoveryPerTurn',
                    step: group === 'impact' || field.endsWith('ActionLoss')
                            || field === 'recoveryPerTurn'
                        ? 1
                        : 0.01,
                },
            );
        }
    }
    for (const [type, value] of Object.entries(combatRatingDefaults.damageTypes))
    {
        add(`damageTypes.${type}`, value, `${phrase(type)} magic share`, 'Damage types', {
            min: 0,
            max: 1,
            step: 0.05,
            note:
                'The share of a hit of this damage type that is magic: Bonus Poise and Ward take it, Block takes the rest. 0 is all physical, 1 is all magic. A card or weapon with its own magic share overrides this for its hits.',
        });
    }
    const splitRows = { meleeSpell: 'Melee spell magic share', technique: 'Technique magic share' };
    for (const [id, label] of Object.entries(splitRows))
    {
        add(`magicSplit.${id}`, combatRatingDefaults.magicSplit[id], label, 'Damage types', {
            min: 0,
            max: 1,
            step: 0.05,
            note: id === 'meleeSpell'
                ? 'A spell with no magic school that hits in melee with a physical damage type deals this share of its damage as magic (Bonus Poise and Ward) and the rest as physical (Block, then Poise). A school with its own share (force: half; alteration: none) decides instead.'
                : 'A martial technique with spell effects (a magic school, a magic damage type, or a spell rider) deals this share of its damage as magic and the rest as physical.',
        });
    }
    const statusLabel = status =>
        bundle.statuses.filter(other => other.name === status.name).length > 1
            ? `${status.name} (${status.id})`
            : status.name;
    for (const status of bundle.statuses)
    {
        for (const id of ['poise', 'ward'])
        {
            add(
                `statuses.${status.id}.${id}`,
                combatRatingDefaults.statuses[status.id]?.[id] || 0,
                `${statusLabel(status)} — ${ratingLabel(id)} weight`,
                'Status resistance',
                {
                    max: 1,
                    step: 0.05,
                    note:
                        'Reduces hostile buildup or incoming stacks, never duration or proc severity. Both weights zero means unresisted. Weights are added without normalization.',
                },
            );
        }
        for (const id of ['poise', 'ward'])
        {
            add(
                `bonuses.status:${status.id}.${id}`,
                0,
                `${statusLabel(status)} — ${ratingLabel(id)} per stack`,
                'Status bonuses',
                {
                    note: id === 'poise' || id === 'ward'
                        ? 'Extra resistance per status stack. Temporary bonuses do not change the current break threshold.'
                        : 'Extra rating per status stack, added to eligible card effects.',
                },
            );
        }
    }
    // WHO WEARS IT, AND WHICH ONE IT IS. Every class owns a free starting
    // armour that shares its name with an "All classes" set piece — the Reaver
    // starts in a plain Wayfarer Plate, and the Wayfarer Plate set (+2 Block,
    // +4 max HP, STR 3) is a different item any class can earn. They are two
    // sources, `armor:reaver:default` and `armor:reaver:wayfarerPlate`, and their
    // rows used to both read "Wayfarer Plate (reaver)". The starting
    // piece is picked out the way loadout.js picks it (free, not a shared set),
    // and the class is named the way the rest of the menu names it.
    const classNames = new Map((bundle.classes || []).map((c) => [c.id, c.name || words(c.id)]));
    const ownerOf = (piece) =>
    {
        if (!piece.classId)
        {
            return '';
        }
        const owner = classNames.get(piece.classId) || words(piece.classId);
        const starting = piece.kind === 'armor' && piece.unlock === '' && !piece.sharedSet;
        return ` (${owner}${starting ? ', starting armour' : ''})`;
    };
    for (const piece of [...bundle.equipment.armaments, ...bundle.equipment.armour])
    {
        const authored = authoredItemRatings(bundle.equipment, piece);
        for (const id of ['poise', 'ward'])
        {
            add(
                `itemRatings.${ratingSourceKey(piece)}.${id}`,
                authored[id],
                `${piece.name}${ownerOf(piece)} — ${ratingLabel(id)}`,
                piece.kind === 'armor' ? 'Armour ratings' : 'Weapon ratings',
                {
                    integer: true,
                    step: 1,
                    min: 0,
                    max: ITEM_RATING_MAX,
                    note:
                        `The item’s own ${
                            ratingLabel(id)
                        }, not a bonus: the row opens on the authored number and whatever you leave here IS the item’s ${
                            ratingLabel(id)
                        }. `
                        + `Attributes, relics and status bonuses are added to it.${
                            itemRatingColumn(bundle.equipment, piece, id)
                                ? ' The item card shows this number.'
                                : ` ${piece.name} has no authored ${
                                    ratingLabel(id)
                                } column, so this one is carried as a rating only and the item card does not print it.`
                        }`
                        + (id === 'poise' && piece.kind === 'armor'
                            ? ' Armour Poise is also its weight (SPEC §13.4): raising it raises what the set costs to wear.'
                            : '')
                        + ' Applies to a new run.',
                },
            );
        }
    }
    for (const relic of bundle.relics)
    {
        for (const id of ['poise', 'ward'])
        {
            add(
                `bonuses.relic:${relic.id}.${id}`,
                0,
                `${relic.name} — additional ${ratingLabel(id)}`,
                'Relic bonuses',
            );
        }
    }
    for (const enemy of bundle.enemies)
    {
        for (const id of ['poise', 'ward'])
        {
            add(
                `enemyRatings.${enemy.id}.${id}`,
                enemy.poiseMax || 1,
                `${enemy.name} — ${ratingLabel(id)}`,
                'Enemy defences',
                {
                    integer: true,
                    step: 1,
                    note:
                        'Sets this enemy’s resistance rating and initial break threshold. Zero removes passive resistance; the break threshold stays at least 1.',
                },
            );
        }
        add(`enemyImpact.${enemy.id}`, -1, `${enemy.name} — physical impact`, 'Enemy impact', {
            min: -1,
            max: 99,
            integer: true,
            step: 1,
            note:
                '-1 uses the default enemy impact. Set 1, 2, 3 or 4 to match this enemy’s weapon class. Magical hits use the magic value.',
        });
        for (const [id, move] of Object.entries(enemy.moves))
        {
            add(
                `enemyAttackType.${enemy.id}:${id}`,
                'auto',
                `${enemy.name} — ${move.name || words(id)} type`,
                'Enemy attack types',
                {
                    type: 'choice',
                    dropdown: true,
                    choices: ['auto', 'physical', 'magic'],
                    note:
                        'Selects Poise or Ward for damage resistance and impact. Auto follows the attack’s authored type; untyped attacks are physical.',
                },
            );
        }
    }
    // TWO CARDS, ONE NAME. The Reaver's own "Enter: Bulwark" and the one the
    // Guardian shield creates for any class are two cards (`enterBulwark`,
    // `guardianBulwark`); so are the Rogue's "Hamstring" attack and the colorless
    // "Hamstring" skill. Their override rows both read "<name> — impact override",
    // so an edit to one gave no way to know which card it changed. A name that
    // is shared says whose card it is, in the words the armour rows above use;
    // a name that is not shared stays as it was.
    const cardNameCount = new Map();
    for (const card of bundle.cards)
    {
        cardNameCount.set(card.name, (cardNameCount.get(card.name) || 0) + 1);
    }
    const cardLabel = (card) =>
    {
        if ((cardNameCount.get(card.name) || 0) < 2)
        {
            return card.name;
        }
        const owner = !card.class || card.class === 'colorless'
            ? 'All classes'
            : (classNames.get(card.class) || words(card.class));
        const sameOwner = bundle.cards.filter(other =>
            other.name === card.name && (other.class || 'colorless') === (card.class || 'colorless')
        );
        return `${card.name} (${owner}${
            sameOwner.length > 1 ? `, ${words(card.id.replaceAll('.', ' '))}` : ''
        })`;
    };
    for (const card of bundle.cards)
    {
        add(
            `attackImpact.${card.id}`,
            -1,
            `${cardLabel(card)} — impact override`,
            'Attack overrides',
            {
                min: -1,
                max: 99,
                integer: true,
                step: 1,
                note:
                    '-1 uses attack type and weapon weight. 0 causes no impact. Other values override impact per hit.',
            },
        );
    }
    return rows;
}

/**
 * onGrid(value, row) → the value the row could actually have produced.
 *
 * THE PANEL'S STEP IS THE DOMAIN, AND THE IMPORT DOOR DOES NOT ENFORCE IT.
 * `parseAdvancedConfigFile` checks finite/min/max/integer and nothing else, so
 * a hand-edited configuration can carry a weight of 0.9999999999 on a row
 * whose step is 0.01 — a number no player could type here. `ratingReceipt`
 * floors with a 1e-9 epsilon (which is what makes 0.29 × 100 land on 29
 * instead of 28.999999999999996), and that epsilon would read such a weight as
 * a clean 1: the receipt would pay a point the config does not state. Snapping
 * to the row's own step closes it at the door instead of loosening the floor,
 * so the number the receipt uses is the number the panel would show.
 */
function onGrid(value, row)
{
    if (!Number.isFinite(value) || !Number.isFinite(row.step) || row.step <= 0)
    {
        return value;
    }
    return Number((Math.round(value / row.step) * row.step).toFixed(6));
}

export function resolveCombatRatings(rawSettings, bundle)
{
    const settings = rawSettings || {};
    const config = structuredClone(combatRatingDefaults);
    config.bonuses = {};
    config.attackImpact = {};
    config.enemyImpact = {};
    config.enemyAttackType = {};
    config.enemyRatings = {};
    config.itemRatings = {};
    // The rating rows a caller with no run reads: the table's AR, DR, PR, Poise
    // and Ward rows with their own settings keys over them (Stats → each rating).
    // A run reads its own snapshot's instead (model/statRows.js ratingsConfigFor).
    config.ratings = Object.fromEntries(ratingIds.map((id) =>
    {
        const authored = resolvedRuleRow(bundle?.derivedStatRules, id);
        const row = authored ? { ...authored } : { base: 0 };
        for (const field of ['base', ...attributes, 'perLevel', 'min', 'max'])
        {
            const value = Number(settings[`${STAT_ROW_KEY_PREFIX}${id}.${field}`]);
            if (
                settings[`${STAT_ROW_KEY_PREFIX}${id}.${field}`] !== undefined
                && Number.isFinite(value) && value >= 0
            )
            {
                row[field] = value;
            }
        }
        if (row.max === STAT_ROW_NO_MAX)
        {
            delete row.max;
        }
        return [id, row];
    }));
    for (const row of combatRatingRows(bundle))
    {
        const raw = settings[row.key]
            ?? (row.type === 'choice' || row.key.includes('.enemyRatings.') ? row.def : undefined);
        if (raw === undefined)
        {
            continue;
        }
        const value = row.type === 'choice'
            ? raw
            : typeof row.def === 'boolean'
            ? raw === true
            : onGrid(Number(raw), row);
        if (row.type === 'choice' && !row.choices.includes(value))
        {
            continue;
        }
        if (
            typeof value === 'number'
            && (!Number.isFinite(value) || value < row.min || value > row.max
                || (row.integer && !Number.isInteger(value)))
        )
        {
            continue;
        }
        const path = row.key.slice(prefix.length).split('.');
        // Status IDs may be namespaced (base.bleed). The final segment is the
        // rating field; everything between it and statuses is one registry key.
        if (path[0] === 'statuses' && path.length > 3)
        {
            path.splice(1, path.length - 2, path.slice(1, -1).join('.'));
        }
        // A RATING WITH A COLUMN IS NOT WRITTEN TWICE. `applyItemRatingConfig` puts
        // it on the piece itself, and `ratingReceipt` reads the piece — keeping a
        // copy here would be a second home for one number, and the two would part
        // company the moment an upgrade moved the column. Only the ratings no item
        // column can hold (Ward, an armament's Poise, the off-school attack rating)
        // travel in the rules.
        if (path[0] === 'itemRatings')
        {
            const piece = itemByRatingSource(bundle)[path[1]];
            if (!piece || itemRatingColumn(bundle.equipment, piece, path[2]))
            {
                continue;
            }
        }
        let dest = config;
        for (const key of path.slice(0, -1))
        {
            dest = dest[key] ||= {};
        }
        dest[path.at(-1)] = value;
    }
    // A status weight is written ONE FIELD AT A TIME, and the clone above carries
    // both fields only for the seven statuses `combatRatingDefaults.statuses`
    // names. Tuning Poise for any other status therefore created `{ poise: 0.5 }`
    // with no `ward` — which combatRatingProblems reads as a broken config and
    // reports as "Invalid status resistance weights" forever, on a panel the
    // player left in a perfectly reasonable state. The pair is the unit, so a
    // side nobody wrote reads 0: unresisted, which is exactly what the row's own
    // note promises for a status with no weights. A named status never reaches
    // this — its authored weight came in with the clone and is already finite —
    // so there is no second home for the defaults here.
    for (const weights of Object.values(config.statuses))
    {
        for (const field of ['poise', 'ward'])
        {
            if (!Number.isFinite(weights[field]))
            {
                weights[field] = 0;
            }
        }
    }
    return config;
}

export function combatRatingProblems(config)
{
    if (!config || typeof config !== 'object')
    {
        return ['Missing combat rating rules'];
    }
    const problems = [];
    // A MULTIPLIER THIS BUILD ADDED IS ABSENT FROM EVERY SAVED FIGHT, and
    // `combatSnapshotProblems` runs this over a restored snapshot's own rules.
    // Requiring the field would have refused every in-flight combat save written
    // before it existed — the run would not resume. Absent reads as 1, exactly
    // as `ratingReceipt` reads it; a WRITTEN one is still held to its domain.
    if (
        config.multiplier !== undefined
        && (!Number.isFinite(config.multiplier) || config.multiplier < 0)
    )
    {
        problems.push('Invalid rating multiplier');
    }
    // `ratings` is filled per run (statRows.js); a config that carries rows —
    // every saved fight does — must carry sound ones. An attribute a row does
    // not name weighs 0.
    if (config.ratings !== undefined)
    {
        for (const id of ratingIds)
        {
            const r = config.ratings?.[id];
            if (
                !r || !Number.isFinite(r.base) || r.base < 0
                || attributes.some(k => r[k] !== undefined && (!Number.isFinite(r[k]) || r[k] < 0))
            )
            {
                problems.push(`Invalid ${id} formula`);
            }
        }
    }
    if (
        !config.resistance
        || ['physicalK', 'magicalK', 'statusK'].some(k => !(config.resistance[k] > 0))
        || !(config.resistance.maximum >= 0 && config.resistance.maximum < 1)
    )
    {
        problems.push('Invalid resistance curve');
    }
    // Absent on fights saved before these rows existed; they read the defaults.
    if (
        config.resistance?.schoolTaken !== undefined
        && !(config.resistance.schoolTaken >= 0.1 && config.resistance.schoolTaken <= 1)
    )
    {
        problems.push('Invalid resisted school damage share');
    }
    if (
        config.resistance?.wardPool !== undefined
        && !(config.resistance.wardPool >= 0 && config.resistance.wardPool <= 1)
    )
    {
        problems.push('Invalid Ward pool share');
    }
    // Absent on fights saved before the damage-type rows existed; they read the content defaults.
    if (
        config.damageTypes !== undefined
        && Object.values(config.damageTypes).some(v => !(Number.isFinite(v) && v >= 0 && v <= 1))
    )
    {
        problems.push('Invalid damage type magic share');
    }
    if (
        config.magicSplit !== undefined
        && Object.values(config.magicSplit).some(v => !(Number.isFinite(v) && v >= 0 && v <= 1))
    )
    {
        problems.push('Invalid split magic share');
    }
    if (
        config.resistance?.poisePool !== undefined
        && !(config.resistance.poisePool >= 0 && config.resistance.poisePool <= 1)
    )
    {
        problems.push('Invalid Poise pool share');
    }
    const impact = config.impact;
    if (
        !impact
        || !(impact.lightMaxWeight <= impact.mediumMaxWeight
            && impact.mediumMaxWeight <= impact.heavyMaxWeight)
    )
    {
        problems.push('Weapon weight thresholds must be ordered');
    }
    if (!impact || Object.values(impact).some(n => !Number.isInteger(n) || n < 0 || n > 999))
    {
        problems.push('Invalid impact values');
    }
    const b = config.breaks;
    if (
        !b || !Number.isFinite(b.thresholdGrowth) || b.thresholdGrowth < 1
        || ['poiseActionLoss', 'wardActionLoss', 'recoveryPerTurn'].some(k =>
            !Number.isInteger(b[k]) || b[k] < 0 || b[k] > 999
        )
    )
    {
        problems.push('Invalid break settings');
    }
    for (const weights of Object.values(config.statuses || {}))
    {
        if (
            !weights
            || ['poise', 'ward'].some(k =>
                !Number.isFinite(weights[k]) || weights[k] < 0 || weights[k] > 1
            )
        )
        {
            problems.push('Invalid status resistance weights');
        }
    }
    for (const bonuses of Object.values(config.bonuses || {}))
    {
        if (!bonuses || Object.values(bonuses).some(n => !Number.isFinite(n) || n < 0 || n > 999))
        {
            problems.push('Invalid rating bonus');
        }
    }
    for (const ratings of Object.values(config.itemRatings || {}))
    {
        if (
            !ratings
            || Object.values(ratings).some(n =>
                !Number.isInteger(n) || n < 0 || n > ITEM_RATING_MAX
            )
        )
        {
            problems.push('Invalid equipment rating');
        }
    }
    for (
        const n of [
            ...Object.values(config.attackImpact || {}),
            ...Object.values(config.enemyImpact || {}),
        ]
    )
    {
        if (!Number.isInteger(n) || n < -1 || n > 99)
        {
            problems.push('Invalid impact override');
        }
    }
    if (
        Object.values(config.enemyAttackType || {}).some(v =>
            !['auto', 'physical', 'magic'].includes(v)
        )
    )
    {
        problems.push('Invalid enemy attack type');
    }
    for (const values of Object.values(config.enemyRatings || {}))
    {
        if (
            !values
            || ['poise', 'ward'].some(id =>
                !Number.isInteger(values[id]) || values[id] < 0 || values[id] > 999
            )
        )
        {
            problems.push('Invalid enemy defences');
        }
    }
    return problems;
}

// The character level a rating row's `perLevel` reads: a run's level, or the
// level a fight was opened at (engine/combat.js stamps `characterLevel`).
function ratingLevelOf(run)
{
    if (Number.isInteger(run?.level?.level))
    {
        return run.level.level;
    }
    if (Number.isInteger(run?.characterLevel))
    {
        return run.characterLevel;
    }
    return undefined;
}

export function ratingReceipt(registries, run, config)
{
    const configured = gameProfileRatingReceipt(registries, run);
    if (configured)
    {
        return configured;
    }
    const totals = Object.fromEntries(ratingIds.map(id => [id, 0]));
    const sources = [];
    const attributeReceipts = {};
    const add = (name, values, kind, sourceId = null) =>
    {
        sources.push({ name, kind, ...(sourceId ? { sourceId } : {}), ...values });
        for (const id of ratingIds)
        {
            totals[id] += Number(values[id]) || 0;
        }
    };
    const stat = {};
    // EACH ATTRIBUTE TERM IS FLOORED ON ITS OWN, and the multipliers scale what
    // they add up to (owner, 2026-09-21): a weight IS the rate that attribute
    // converts at, so a 0.25 weight is "four points buy one", visible in the
    // receipt as the term it contributes rather than as a share of a pooled sum.
    //
    // NOTHING DIVIDES BY THE CREATION SCALE ANY MORE. A shrunken starting pool
    // used to be handed back to these formulas multiplied by its inverse — 12
    // points on the 35-point scale meant every attribute entered here at 2.92×
    // its own value, and a Starseer reading INT 8 on the sheet scored Ward as if
    // it held 23. The panel's own weights were the one honest description of the
    // arithmetic and they were wrong by that factor. The scale is gone from the
    // formulas entirely; a smaller pool now means smaller ratings, which is what
    // shrinking it says.
    for (const id of ratingIds)
    {
        attributeReceipts[id] = attributeRatingReceipt(
            config,
            run.attributes,
            id,
            ratingLevelOf(run),
        );
        stat[id] = attributeReceipts[id].value;
    }
    add('Attributes', stat, 'attribute');
    if (run.loadout)
    {
        for (
            const piece of equippedPieces(
                registries,
                run.loadout,
                run.class || run.player?.classId,
                { itemUpgradeLevels: run.itemUpgradeLevels || {} },
            )
        )
        {
            // The piece is the configured, upgraded one, so its columns already ARE the
            // ratings the settings panel and the item card show.
            const values = authoredItemRatings(registries.equipment, piece);
            const configured = config.itemRatings?.[ratingSourceKey(piece)] || {};
            for (const id of ratingIds)
            {
                if (Number.isFinite(configured[id]))
                {
                    values[id] = configured[id];
                }
            }
            // A per-item plus (`bonuses.<item>`) is retired and dropped at the door
            // (model/advancedConfig.js), so it is not added here.
            // The rating a card sourced from THIS piece reads (`sourceRatingValue`)
            // is the same item value: an override where the owner set one, the
            // column the item authors where they did not.
            values.effectiveRatings = Object.fromEntries(ratingIds.map((id) => [
                id,
                Number.isFinite(configured[id])
                    ? configured[id]
                    : equipmentRatingBase(piece, id, { ratingId: id }),
            ]));
            add(piece.name, values, 'equipment', piece.id);
        }
    }
    for (const id of run.relics || run.player?.relicIds || [])
    {
        const relic = resolveUpgradedRelic(
            registries,
            `relic/${id}`,
            run.itemUpgradeLevels?.[`relic/${id}`] || 0,
        );
        const values = { ...config.bonuses?.[`relic:${id}`] };
        values.poise = (values.poise || 0) + (relic.passives?.poiseThresholdAdd || 0);
        for (const statId of ratingIds)
        {
            values[statId] = (values[statId] || 0) + (relic.passives?.[`${statId}Bonus`] || 0);
        }
        add(relic.name, values, 'relic', id);
    }
    return { totals, sources, attributeReceipts };
}

export function ratingValue(ctx, entity, id, carrier = null)
{
    let value = (entity?.ratings?.[id] || 0) + stanceRatingBonus(ctx, entity, id, carrier);
    for (const [status, instance] of Object.entries(entity?.statuses || {}))
    {
        value += (ctx.ratingsRules?.bonuses?.[`status:${status}`]?.[id] || 0)
            * (instance.stacks || 0);
        if (id === 'poise')
        {
            const def = ctx?.registries?.statuses?.has?.(status)
                ? ctx.registries.statuses.get(status)
                : null;
            const per = def?.modifiers?.poiseAdd;
            if (Number.isFinite(per) && per !== 0)
            {
                value += per * (instance.stacks || 0);
            }
        }
    }
    if (fixCoreEnabled(ctx) && id === 'ar' && entity?.statuses?.weak?.stacks > 0)
    {
        value = Math.floor(value * fixCoreRules(ctx, entity).statuses.weakARMultiplier); // whole numbers (owner, 2026-10-18)
    }
    return Math.max(
        0,
        id === 'pr' && carrier ? TraditionSpellPower(ctx, entity, carrier, value) : value,
    );
}

/**
 * The rating view a `finesse` hit reads (owner, 2026-10-25): its Attack rating takes the attribute row's Dexterity-driven
 * rating (DR) in place of the Strength-driven one (AR); weapon, armour, stance and status parts are unchanged. An entity
 * with no attribute row (an enemy with authored ratings) is returned as it is.
 */
export function finesseRatingView(entity)
{
    const rows = Array.isArray(entity?.ratingSources) ? entity.ratingSources : [];
    const shift = rows.filter(row => row.kind === 'attribute').reduce(
        (sum, row) => sum + (Number(row.dr) || 0) - (Number(row.ar) || 0),
        0,
    );
    if (!shift)
    {
        return entity;
    }
    return {
        ...entity,
        finesseView: true, // stance attribute grants price the DEX row for AR (stanceRules.stanceAttributeBonus)
        ratings: { ...entity.ratings, ar: (Number(entity.ratings?.ar) || 0) + shift },
        ratingSources: rows.map(row =>
            row.kind === 'attribute' ? { ...row, ar: Number(row.dr) || 0 } : row
        ),
    };
}

/** Whether a hit's carrier (or its card) carries `tag`. */
export function carrierHasTag(ctx, carrier, tag)
{
    const def = carrier?.cardId && ctx?.registries?.cards?.has?.(carrier.cardId)
        ? ctx.registries.cards.get(carrier.cardId)
        : null;
    return [
        ...(carrier?.tags || def?.tags || []),
        ...(carrier?.cardTags || []),
        ...(carrier?.authoredTags || []),
    ].includes(tag);
}

/** Whether the source's active/source weapon carries `tag`. */
export function SourceWeaponHasTag(ctx, source, carrier, tag)
{
    if (!tag)
    {
        return false;
    }
    const weaponId = carrier?.sourceArmamentId
        || ctx?.loadout?.sets?.rightHand?.[ctx?.loadout?.active?.rightHand || 0]
        || source?.equipment?.mainHand
        || (source?.ratingSources || []).find(r =>
            r.kind === 'equipment' && r.slot !== 'armor' && !r.sourceId?.startsWith('armor/')
        )?.sourceId?.replace(/^armament\//, '');
    if (!weaponId)
    {
        return false;
    }
    const piece = (ctx?.registries?.equipment?.armaments || []).find(row => row.id === weaponId);
    if (!piece)
    {
        return false;
    }
    return [...(piece.tags || []), ...(piece.entityTags || []), ...(piece.itemTypeTags || [])]
        .includes(tag);
}

/**
 * Whether a hit uses Dexterity instead of Strength (`finesse`):
 * - a `finesse`-tagged combat card always uses DEX for that card;
 * - a `finesse` weapon uses DEX for all martial offensive cards except Smash.
 */
export function IsFinesseHit(ctx, source, carrier, ratingId = 'ar')
{
    if (ratingId !== 'ar')
    {
        return false;
    }
    if (carrierHasTag(ctx, carrier, 'finesse'))
    {
        return true;
    }
    if (
        carrierHasTag(ctx, carrier, 'maneuver:smash')
        || carrier?.combatProfile?.maneuver === 'smash'
    )
    {
        return false;
    }
    return SourceWeaponHasTag(ctx, source, carrier, 'finesse');
}

export function sourceRatingValue(
    ctx,
    entity,
    id,
    sourceArmamentId,
    equipmentScoped = false,
    carrier = null,
)
{
    if ((!sourceArmamentId && !equipmentScoped) || !Array.isArray(entity?.ratingSources))
    {
        return ratingValue(ctx, entity, id, carrier);
    }
    let value = stanceRatingBonus(ctx, entity, id, carrier);
    for (const source of entity.ratingSources)
    {
        if (source.kind !== 'equipment')
        {
            value += Number(source[id]) || 0;
        }
        else if (
            sourceArmamentId
                && (source.sourceId === sourceArmamentId
                    || source.sourceId === `armament/${sourceArmamentId}`)
            || fixCoreEnabled(ctx)
                && (source.slot === 'armor' || source.sourceId?.startsWith('armor/'))
        )
        {
            value += Number(source.effectiveRatings?.[id] ?? source[id]) || 0;
        }
    }
    for (const [status, instance] of Object.entries(entity.statuses || {}))
    {
        value += (ctx.ratingsRules?.bonuses?.[`status:${status}`]?.[id] || 0)
            * (instance.stacks || 0);
        if (id === 'poise')
        {
            const def = ctx?.registries?.statuses?.has?.(status)
                ? ctx.registries.statuses.get(status)
                : null;
            const per = def?.modifiers?.poiseAdd;
            if (Number.isFinite(per) && per !== 0)
            {
                value += per * (instance.stacks || 0);
            }
        }
    }
    if (fixCoreEnabled(ctx) && id === 'ar' && entity?.statuses?.weak?.stacks > 0)
    {
        value = Math.floor(value * fixCoreRules(ctx, entity).statuses.weakARMultiplier); // whole numbers (owner, 2026-10-18)
    }
    return Math.max(
        0,
        id === 'pr' && carrier ? TraditionSpellPower(ctx, entity, carrier, value) : value,
    );
}

export function isMagicalAttack(ctx, carrier)
{
    const def = carrier?.cardId && ctx.registries.cards.has(carrier.cardId)
        ? ctx.registries.cards.get(carrier.cardId)
        : null;
    return cardIsMagical({
        ...def,
        ...carrier,
        damageSchool: carrier?.damageSchool || def?.damageSchool,
        tags: carrier?.tags || def?.tags,
    });
}

/**
 * isMagicalHit(ctx, carrier) → whether a hit has any magic part, so its impact
 * lands on the Ward meter. A carrier with a combat profile is read by the same
 * routing that splits its damage (magicShareOf), so a spell-camp alteration hit
 * with a physical type is all physical here, as it is in the split. A carrier
 * without a profile keeps the card reading.
 */
export function isMagicalHit(ctx, carrier)
{
    if (ctx.combatExpansionVersion === 2 && carrier?.combatProfile)
    {
        return magicShareOf({
            ...carrier.combatProfile,
            ...(Number.isFinite(carrier.magicShare) ? { magicShare: carrier.magicShare } : {}),
        }, ctx.ratingsRules) > 0;
    }
    return isMagicalAttack(ctx, carrier);
}

/**
 * damageTypeMagicShare(config, type) → the magic share a damage type carries
 * when no card or weapon overrides it: the Advanced row if the run has one,
 * else the content default. Null for a type the rules do not name.
 */
// Routing class of a damage type: its content magicShare decides (0 is physical, above 0 magic),
// else its `physical` flag. Earth is physical: false for the foundation's armour but routes physical.
function routingShare(type)
{
    const row = damageTypeRules.damageTypes[type];
    if (!row)
    {
        return null;
    }
    return Number.isFinite(row.magicShare) ? row.magicShare : row.physical === false ? 1 : 0;
}

export function isMagicDamageType(type)
{
    const share = routingShare(type);
    return share !== null && share > 0;
}

export function isPhysicalDamageType(type)
{
    return routingShare(type) === 0;
}

export function damageTypeMagicShare(config, type)
{
    const value = config?.damageTypes?.[type];
    if (Number.isFinite(value))
    {
        return value;
    }
    const fallback = damageTypeRules.damageTypes[type]?.magicShare;
    return Number.isFinite(fallback) ? fallback : null;
}

const DAMAGE_TYPE_ALIASES = {
    pierce: 'piercing',
    slash: 'slashing',
    cold: 'frost',
    force: 'arcane',
    holy: 'sacred',
    necrotic: 'decay',
};
export function canonicalDamageType(type)
{
    return DAMAGE_TYPE_ALIASES[type] || type || null;
}

/** The magic school a contact carries: its profile school, else a school:<id> tag. */
export function schoolOf(profile)
{
    const tag = (profile?.tags || []).find(t => typeof t === 'string' && t.startsWith('school:'));
    const school = profile?.school || (tag ? tag.slice('school:'.length) : null) || null;
    // 'physical' names a camp's weapon work, not a magic school.
    return school && school !== 'physical' ? school : null;
}

/** The magic share a school carries (content/combatRules.js). A school the rules do not list is all magic. */
export function schoolMagicShare(school)
{
    const row = damageTypeRules.schools?.[school];
    return row && Number.isFinite(row.magicShare) ? row.magicShare : 1;
}

// The physical damage type of a hit: the source weapon's, else the card's own physical tag,
// else its school's physicalType (force and alteration: blunt).
function physicalTypeOf(profile)
{
    const type = canonicalDamageType(profile?.damageType);
    const school = damageTypeRules.schools?.[schoolOf(profile)];
    return profile?.physicalDamageType || (isPhysicalDamageType(type) ? type : null)
        || school?.physicalType || null;
}

const MELEE_REACHES = new Set(['contact', 'melee']);

/**
 * magicShareOf(profile, config) → the share of a hit that is magic (Barrier,
 * then Ward) rather than physical (Block, then Poise). Precedence (owner rules):
 *   1. the carrier's own magicShare; else its damage components, when it lists
 *      more than one: the weight of its magic types over the whole weight (the
 *      card says what it deals: magic and physical parts deal both, magic only
 *      deals magic);
 *   2. a school whose listed share is below 1 decides at any reach: force splits
 *      (0.5), alteration is all physical (0);
 *   3. a melee spell (spell camp, contact or melee reach) with no magic school and
 *      a physical damage type splits by the Melee spell share. A magic-only school
 *      spell that carries a physical tag is never this branch: it stays all magic;
 *   4. a physical-camp maneuver that carries a magic school, a magic damage type
 *      or a spell rider splits by the Technique magic share;
 *   5. a magic school decides: its share (lightning, fire, frost, divine, decay
 *      and an unlisted school such as illusion are all magic);
 *   6. the damage type's share (0 and 1 honoured);
 *   7. otherwise the camp: a spell is all magic, a physical hit all physical.
 * The engine and the card face both read this.
 */
export function magicShareOf(profile, config = null)
{
    if (Number.isFinite(profile?.magicShare))
    {
        return Math.min(1, Math.max(0, profile.magicShare));
    }
    const components = componentPartsOf(profile);
    if (components)
    {
        return components.magicShare;
    }
    const spell = profile?.camp === 'spell';
    const school = schoolOf(profile);
    const type = canonicalDamageType(profile?.damageType);
    const schoolShare = school ? damageTypeRules.schools?.[school]?.magicShare : undefined;
    if (Number.isFinite(schoolShare) && schoolShare < 1)
    {
        return Math.max(0, schoolShare);
    }
    if (spell && !school && MELEE_REACHES.has(profile?.reach) && physicalTypeOf(profile))
    {
        return meleeSpellMagicShare(config);
    }
    if (isTechniqueProfile(profile))
    {
        return techniqueMagicShare(config);
    }
    if (school)
    {
        return schoolMagicShare(school);
    }
    const typed = damageTypeMagicShare(config, type);
    if (typed !== null)
    {
        return typed;
    }
    return spell ? 1 : 0;
}

/**
 * isForceHit(profile) → true for a Force hit or carrier: the force school (a
 * school:force tag or profile school, read as magicShareOf reads it), or any
 * Arcane part: an Arcane (or 'force') damage type or damage component (owner,
 * 2026-10-13: Arcane damage is Force). The one test Silenced's immunity, its
 * stack removal and the preview read.
 */
export function isForceHit(profile)
{
    if (!profile)
    {
        return false;
    }
    const arcane = type => canonicalDamageType(type) === 'arcane';
    return schoolOf(profile) === 'force' || arcane(profile.damageType)
        || (profile.damageComponents || []).some(component => arcane(component?.type));
}

/**
 * isTechniqueProfile(profile) → true for a physical-camp maneuver that carries a
 * magic school, a magic damage type (or a magic damage component) or a spell
 * rider: the hits the Technique magic share splits.
 */
export function isTechniqueProfile(profile)
{
    if (profile?.camp !== 'physical' || !profile.maneuver)
    {
        return false;
    }
    const magicComponent = (profile.damageComponents || []).some(component =>
        isMagicDamageType(canonicalDamageType(component?.type))
    );
    return !!(schoolOf(profile) || isMagicDamageType(canonicalDamageType(profile.damageType))
        || magicComponent || profile.riderSpell);
}

/**
 * techniqueNeedsWeaponType(carrier) → true when a technique has no physical
 * damage type of its own (no authored physicalDamageType, no physical damage
 * type or component), so its physical part takes the wielded weapon's type.
 */
export function techniqueNeedsWeaponType(carrier)
{
    const profile = carrier?.combatProfile;
    if (!isTechniqueProfile(profile) || carrier.physicalDamageType || profile.physicalDamageType)
    {
        return false;
    }
    if (isPhysicalDamageType(canonicalDamageType(profile.damageType)))
    {
        return false;
    }
    return !(profile.damageComponents || []).some(component =>
        isPhysicalDamageType(canonicalDamageType(component?.type))
    );
}

/**
 * componentPartsOf(profile) → { magic, physical, magicShare } for a contact whose
 * damageComponents list more than one entry, else null. Each part lists its
 * component types ({ type, weight }, canonical names); a type the rules mark
 * physical: false is magic, every other type physical. magicShare is the magic
 * weight over the whole weight.
 */
export function componentPartsOf(profile)
{
    const list = profile?.damageComponents;
    if (!Array.isArray(list) || list.length < 2)
    {
        return null;
    }
    const magic = [], physical = [];
    for (const component of list)
    {
        const weight = Math.max(0, Number(component?.weight) || 0);
        const type = canonicalDamageType(component?.type);
        if (!type)
        {
            continue;
        }
        (isMagicDamageType(type) ? magic : physical).push({ type, weight });
    }
    const sum = parts => parts.reduce((total, part) => total + part.weight, 0);
    const total = sum(magic) + sum(physical);
    if (!(total > 0))
    {
        return null;
    }
    return { magic, physical, magicShare: sum(magic) / total };
}

// The heaviest type of a part (first on a tie), or null for an empty part.
function heaviestType(parts)
{
    return parts.reduce((best, part) => (!best || part.weight > best.weight ? part : best), null)
        ?.type || null;
}

/** The Melee spell magic share: the Advanced row when the run has one, else the content default. */
export function meleeSpellMagicShare(config)
{
    const value = config?.magicSplit?.meleeSpell;
    return Number.isFinite(value) ? value : damageTypeRules.magicSplit.meleeSpell;
}

/** The Technique magic share: the Advanced row when the run has one, else the content default. */
export function techniqueMagicShare(config)
{
    const value = config?.magicSplit?.technique;
    return Number.isFinite(value) ? value : damageTypeRules.magicSplit.technique;
}

/**
 * splitContactParts({ amount, base, ratingBonus, ratingPart, share, primary })
 * → { magic, physical }: one hit's amount, split by the CARD'S OWN damage. `base`
 * is the card's damage after its procedural generation and scaling (upgrades,
 * levels); the share applies to it alone. A rating bonus is added on top: typed
 * 'magic' or 'physical' when its rating has a category, else untyped and joined
 * to the `primary` part. Every other bonus or multiplier (statuses, relics,
 * matchups, crits) is what the amount holds beyond base and the rating, and it
 * also joins the primary part. Parts never go negative: a shortfall moves to the
 * other part, so the two always sum to the amount.
 */
export function splitContactParts(
    {
        amount,
        base = amount,
        ratingBonus = 0,
        ratingPart: typedPart = null,
        share = 0,
        primary = 'physical',
    },
)
{
    let ratingPart = typedPart;
    const total = Math.max(0, Math.floor(Number(amount) || 0));
    const card = Math.max(0, Math.floor(Number(base) || 0));
    const rating = Math.max(0, Math.floor(Number(ratingBonus) || 0));
    const cardMagic = share >= 1 ? card : share > 0 ? Math.floor(card * share + 1e-9) : 0;
    let magic = cardMagic, physical = card - cardMagic;
    // A hit with magic share 0 deals no magic (Force and Alteration, owner 2026-11-18): its Power joins the physical part too.
    if (ratingPart === 'magic' && share <= 0)
    {
        ratingPart = 'physical';
    }
    if (ratingPart === 'magic')
    {
        magic += rating;
    }
    else if (ratingPart === 'physical')
    {
        physical += rating;
    }
    // The rest of the hit: everything beyond the card and its typed rating, and an untyped rating too.
    const rest = total - card - (ratingPart ? rating : 0);
    if (primary === 'magic')
    {
        magic += rest;
    }
    else
    {
        physical += rest;
    }
    if (magic < 0)
    {
        physical += magic;
        magic = 0;
    }
    if (physical < 0)
    {
        magic += physical;
        physical = 0;
    }
    return { magic, physical };
}

/**
 * PacketSplit({ base, share, physicalBonus, magicBonus, magicMultiplier, total }) -> { physical, magic } of the figure `total` of an element packet
 * hit (a physical hit with a magic share and its own INT / Power stage, owner 2026-11-19). The ONE split the receipt, the live preview and the
 * face all read. Each part starts as its own share of the hit (the card's magic share of its base plus the Power bonus; the rest of the base plus
 * STR / AR); every multiplier of the chain (Vulnerable, stance, weakness, Burn and the other element stages) then scales both parts in proportion, and
 * `physicalMultiplier` (the effects' physical-damage scale) cuts the physical part alone, and `magicMultiplier` (elemental flux, owner ruling 2026-11-20) weighs the magic part alone: the chain carries it as a factor on the magic share of the hit only.
 */
export function PacketSplit(
    {
        base,
        share,
        physicalBonus = 0,
        magicBonus = 0,
        magicMultiplier = 1,
        physicalMultiplier = 1,
        total,
    },
)
{
    const value = Math.max(0, Math.floor(Number(total) || 0));
    const weights = PacketWeights({ base, share, physicalBonus, magicBonus });
    const magicWeight = weights.magic
        * Math.max(0, Number.isFinite(magicMultiplier) ? magicMultiplier : 1);
    const physicalWeight = weights.physical
        * Math.max(0, Number.isFinite(physicalMultiplier) ? physicalMultiplier : 1);
    const sum = magicWeight + physicalWeight;
    let magic = sum > 0 ? Math.min(value, Math.floor(value * magicWeight / sum + 1e-9)) : 0;
    // Owner ruling: a packet's magic part always deals at least 1 of its element. The 1 comes off the physical part (never below 0); a hit of 0 stays 0.
    if (value > 0 && magic < 1 && share > 0)
    {
        magic = 1;
    }
    return { physical: value - magic, magic };
}
/** PacketWeights({ base, share, physicalBonus, magicBonus }) -> { magic, physical }: the two parts of a packet hit before any multiplier. */
export function PacketWeights({ base, share, physicalBonus = 0, magicBonus = 0 })
{
    const card = Math.max(0, Math.floor(Number(base) || 0));
    const magicCard = Math.floor(card * Math.min(1, Math.max(0, share)) + 1e-9);
    return {
        magic: magicCard + Math.max(0, magicBonus),
        physical: card - magicCard + Math.max(0, physicalBonus),
    };
}

/** magicDamageTypeOf(profile) → the Ward type a hit's magic part deals: its school's, else its damage type when that is magic. */
export function magicDamageTypeOf(profile)
{
    const row = damageTypeRules.schools?.[schoolOf(profile)];
    if (row?.magicType)
    {
        return row.magicType;
    }
    const type = canonicalDamageType(profile?.damageType);
    return isMagicDamageType(type) ? type : null;
}

/** splitDamageTypesOf(profile) → the magic and physical damage types of a split hit. */
export function splitDamageTypesOf(profile)
{
    const components = componentPartsOf(profile);
    if (components)
    {
        return {
            magic: heaviestType(components.magic) || magicDamageTypeOf(profile) || 'arcane',
            physical: heaviestType(components.physical) || physicalTypeOf(profile) || 'blunt',
        };
    }
    return {
        magic: magicDamageTypeOf(profile) || 'arcane',
        physical: physicalTypeOf(profile) || 'blunt',
    };
}

export function ratingDamageMultiplier(ctx, target, magical)
{
    if (!ctx.ratingsRules || !target?.ratings)
    {
        return 1;
    }
    const r = ctx.ratingsRules.resistance;
    const rating = ratingValue(ctx, target, magical ? 'ward' : 'poise');
    return 1 - Math.min(r.maximum, rating / (rating + (magical ? r.magicalK : r.physicalK)));
}

/**
 * schoolResistanceMultiplier(ctx, target, school) → the share of a hit a
 * creature with an authored resistance to this school takes. Any positive
 * resistance means the configured share (default 0.75), never below 0.1.
 */
export function schoolResistanceMultiplier(ctx, target, school)
{
    const resistance = school ? target?.damageResistanceBySchool?.[school] : undefined;
    if (!(Number.isFinite(resistance) && resistance > 0))
    {
        return 1;
    }
    const taken = ctx?.ratingsRules?.resistance?.schoolTaken;
    return Math.min(
        1,
        Math.max(0.1, Number.isFinite(taken) ? taken : combatRatingDefaults.resistance.schoolTaken),
    );
}

/** persistentWardMaximum(ctx, entity) → the Ward pool a combatant starts a fight with. */
export function persistentWardMaximum(ctx, entity)
{
    if (fixCoreWardDisabled(ctx))
    {
        return 0; // data toggle: content/source/fixCoreMechanics.json ward.enabled
    }
    const share = ctx?.ratingsRules?.resistance?.wardPool;
    return Math.max(
        0,
        Math.floor(
            ratingValue(ctx, entity, 'ward')
                * (Number.isFinite(share) ? share : combatRatingDefaults.resistance.wardPool),
        ),
    );
}

// Barrier stacks raise maximum Poise by `barrier.poisePerStack` each (SPEC 4.1a).
export function barrierPoiseBonus(ctx, entity)
{
    if (!PoiseEnabled(ctx))
    {
        return 0;
    }
    const authoredPerStack = ctx?.ratingsRules?.barrier?.poisePerStack;
    const perStack = Number.isFinite(authoredPerStack)
        ? authoredPerStack
        : DEFAULT_BARRIER_POISE_PER_STACK;
    const stacks = entity?.statuses?.barrier?.stacks || 0;
    return Math.max(0, Math.floor(stacks * perStack));
}

/** persistentPoiseMaximum(ctx, entity) → the Poise pool a combatant starts a fight with (physical only). */
export function persistentPoiseMaximum(ctx, entity)
{
    // With stagger.poise off every pool is empty, so nothing absorbs, drains or breaks.
    if (!PoiseEnabled(ctx))
    {
        return 0;
    }
    const share = ctx?.ratingsRules?.resistance?.poisePool;
    return Math.max(
        0,
        Math.floor(
            ratingValue(ctx, entity, 'poise')
                * (Number.isFinite(share) ? share : combatRatingDefaults.resistance.poisePool),
        ),
    );
}
