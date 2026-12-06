// A Fight setup: one record that says who fights whom, where, with which seed.
// Pure and game-agnostic: it names no content id.
// The game's own ?shot=combat poses do the work.
import { fightSetupConfig as setupConfig } from '../content/generated/fightSetupConfig.js';
import { MAX_ENEMIES_PER_COMBAT } from '../model/combatLimits.js';
import { RestoreStatusState } from '../engine/statuses.js';
import { checkPhases } from '../engine/triggers.js';
import { SettleQueue } from '../engine/combat.js';

const { messages, limits, paths } = setupConfig;
const paramOf = Object.fromEntries(setupConfig.paramNames
    .map((entry) => [entry.field, entry.param]));
const emptyIsValue = new Set(setupConfig.paramNames
    .filter((entry) => entry.emptyIsValue)
    .map((entry) => entry.field));
const INLINE_START = '{';
const FIRST_LINE = 1;
const MIN_COUNT = 1;
const NO_LINES = [];
const NOT_PRESENT = undefined;
const NO_COUNT = 0;
const NOT_FOUND = -1;
const PROBLEM_JOIN = ' ';

function fill(template, values)
{
    return Object.entries(values).reduce(
        (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
        template,
    );
}

function isObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isWhole(value, least)
{
    return Number.isInteger(value) && value >= least;
}

function isWholeWithin(value, most)
{
    return isWhole(value, MIN_COUNT) && value <= most;
}

function listOf(value)
{
    return Array.isArray(value)
        ? value
        : NO_LINES;
}

function knownSet(list)
{
    return list
        ? new Set(list)
        : null;
}

/** The enemy lines as one entry per fighter, in row order: { enemy, row, hp }. */
export function ExpandEnemies(setup)
{
    return listOf(setup?.enemies).flatMap((line) =>
    {
        const count = isWhole(line?.count, MIN_COUNT)
            ? line.count
            : MIN_COUNT;
        return Array.from({ length: count }, () => (
            {
                enemy: line?.enemy,
                row: line?.row,
                hp: line?.hp,
                maxHp: line?.maxHp,
                statuses: line?.statuses,
            }
        ));
    });
}

function at(path, message)
{
    return { path, message };
}

function maxHpIsValid(line)
{
    return isWhole(line.maxHp, MIN_COUNT)
        && (!isWhole(line.hp, MIN_COUNT) || line.maxHp >= line.hp);
}

function enemyProblems(setup, known)
{
    const lines = listOf(setup.enemies);
    if (lines.length === 0)
    {
        return [at(paths.enemies, messages.noEnemies)];
    }
    const problems = [];
    lines.forEach((line, index) =>
    {
        const lineNumber = index + FIRST_LINE;
        const where = (field) => `${paths.enemies}.${index}.${field}`;
        if (typeof line?.enemy !== 'string' || line.enemy === '')
        {
            problems.push(at(where('enemy'), fill(messages.badEnemy, { line: lineNumber })));
        }
        else if (known.enemies && !known.enemies.has(line.enemy))
        {
            const message = fill(messages.unknownEnemy, { line: lineNumber, id: line.enemy });
            problems.push(at(where('enemy'), message));
        }
        if (line?.count !== NOT_PRESENT && !isWholeWithin(line.count, limits.maxCount))
        {
            const message = fill(messages.badCount, { line: lineNumber, max: limits.maxCount });
            problems.push(at(where('count'), message));
        }
        if (line?.row !== NOT_PRESENT && !setupConfig.rows.includes(line.row))
        {
            const rows = setupConfig.rows.join(setupConfig.listSeparator);
            problems.push(at(where('row'), fill(messages.badRow, { line: lineNumber, rows })));
        }
        if (line?.hp !== NOT_PRESENT && !isWhole(line.hp, MIN_COUNT))
        {
            problems.push(at(where('hp'), fill(messages.badHp, { line: lineNumber })));
        }
        if (line?.maxHp !== NOT_PRESENT && !maxHpIsValid(line))
        {
            problems.push(
                at(where(paths.lineMaxHp), fill(messages.badMaxHp, { line: lineNumber })),
            );
        }
        problems.push(...statusProblems(line?.statuses, where(paths.lineStatuses)));
    });
    const total = ExpandEnemies(setup).length;
    if (total > MAX_ENEMIES_PER_COMBAT)
    {
        const message = fill(
            messages.tooManyEnemies,
            { max: MAX_ENEMIES_PER_COMBAT, count: total },
        );
        problems.push(at(paths.enemies, message));
    }
    return problems;
}

function statusProblems(statuses, path)
{
    const isBad = listOf(statuses).some((entry) =>
    {
        return typeof entry?.status !== 'string' || !isWhole(entry.stacks, MIN_COUNT);
    });
    return isBad
        ? [at(path, messages.badStatus)]
        : NO_LINES;
}

function wholeProblems(player, fields, least, message)
{
    return fields
        .filter((field) => player[field] !== NOT_PRESENT && !isWhole(player[field], least))
        .map((field) => at(`${paths.player}.${field}`, fill(message, { field })));
}

function numberProblems(player)
{
    return [
        ...wholeProblems(
            player,
            ['maxHp', 'maxMana', 'maxStamina'],
            MIN_COUNT,
            messages.badNumber,
        ),
        ...wholeProblems(player, setupConfig.playerCurrentFields, NO_COUNT, messages.badCurrent),
    ];
}

function unknownCardProblems(ids, path, known)
{
    const unknown = known.cards
        ? [...new Set(ids.filter((id) => typeof id === 'string' && !known.cards.has(id)))]
        : NO_LINES;
    return unknown.map((id) => at(path, fill(messages.unknownCard, { id })));
}

function cardProblems(player, known)
{
    const deckLines = listOf(player.deck);
    const deckPath = `${paths.player}.deck`;
    const handPath = `${paths.player}.startingHand`;
    const badLine = deckLines.some((line) =>
    {
        return typeof line?.card !== 'string' || !isWhole(line.count ?? MIN_COUNT, MIN_COUNT);
    });
    return [
        ...(badLine ? [at(deckPath, messages.badDeckLine)] : NO_LINES),
        ...unknownCardProblems(deckLines.map((line) => line?.card), deckPath, known),
        ...unknownCardProblems(listOf(player.startingHand), handPath, known),
    ];
}

function playerProblems(player, known)
{
    const problems = [
        ...numberProblems(player),
        ...cardProblems(player, known),
        ...statusProblems(player.statuses, `${paths.player}.statuses`),
        ...statusProblems(player.statusTotals, paths.playerStatusTotals),
    ];
    if (player.class && known.classes && !known.classes.has(player.class))
    {
        const message = fill(messages.unknownClass, { id: player.class });
        problems.push(at(`${paths.player}.class`, message));
    }
    const hand = player.handSize;
    if (hand !== NOT_PRESENT && (!isWhole(hand, MIN_COUNT) || hand > limits.maxHandSize))
    {
        const message = fill(messages.badHandSize, { max: limits.maxHandSize });
        problems.push(at(`${paths.player}.handSize`, message));
    }
    return problems;
}

function versionProblems(rules)
{
    const checks = [
        ['combatVersion', setupConfig.combatVersions],
        ['knowledgeVersion', setupConfig.knowledgeVersions],
        ['reactionVersion', setupConfig.reactionVersions],
    ];
    return checks
        .filter(([field, versions]) =>
        {
            return rules[field] !== NOT_PRESENT && !versions.includes(rules[field]);
        })
        .map(([field, versions]) =>
            at(
                `${paths.rules}.${field}`,
                fill(
                    messages.badRulesSet,
                    { field, versions: versions.join(setupConfig.listSeparator) },
                ),
            )
        );
}

/**
 * The problems of a setup as { path, message }, empty when it can run. `known` may hold
 * `classes`, `cards` and `enemies` id lists; a list that is missing skips that check.
 */
export function FightSetupProblems(setup, known = {})
{
    if (!isObject(setup))
    {
        return [at(paths.whole, messages.notObject)];
    }
    const sets = {
        classes: knownSet(known.classes),
        cards: knownSet(known.cards),
        enemies: knownSet(known.enemies),
    };
    const seedModes = Object.values(setupConfig.seedModes);
    const problems = [
        ...enemyProblems(setup, sets),
        ...playerProblems(isObject(setup.player) ? setup.player : {}, sets),
        ...statusProblems(setup.enemyStatuses, paths.enemyStatuses),
        ...versionProblems(isObject(setup.rules) ? setup.rules : {}),
    ];
    const mode = setup.seed?.mode;
    if (mode !== NOT_PRESENT && !seedModes.includes(mode))
    {
        const modes = seedModes.join(setupConfig.listSeparator);
        problems.push(at(paths.seedMode, fill(messages.badSeedMode, { modes })));
    }
    return problems;
}

/** The plain-words problems of a setup, empty when it can run. */
export function ValidateFightSetup(setup, known = {})
{
    return FightSetupProblems(setup, known).map((problem) => problem.message);
}

/** The problems a stored setup has on top of the ones a run needs: an id and a name. */
export function StoredSetupProblems(setup, known = {})
{
    const own = [];
    if (!setup?.id)
    {
        own.push(at(paths.id, messages.noId));
    }
    if (!setup?.name)
    {
        own.push(at(paths.name, messages.noName));
    }
    return [
        ...own,
        ...FightSetupProblems(setup, known),
    ];
}

/** The plain-words problems of a stored setup. */
export function ValidateStoredSetup(setup, known = {})
{
    return StoredSetupProblems(setup, known).map((problem) => problem.message);
}

function deckIds(deck)
{
    return listOf(deck).flatMap((line) =>
        Array.from(
            { length: line?.count ?? MIN_COUNT },
            () => line.card,
        )
    );
}

function joined(list)
{
    return list.join(setupConfig.listSeparator);
}

function seedOf(setup, randomSeed)
{
    const mode = setup.seed?.mode ?? setupConfig.defaultSeedMode;
    const value = setup.seed?.value;
    const isRandom = mode === setupConfig.seedModes.random;
    if (isRandom)
    {
        return randomSeed();
    }
    return value || NOT_PRESENT;
}

function numberParam(value)
{
    return value === NOT_PRESENT
        ? NOT_PRESENT
        : String(value);
}

function paramValues(setup, randomSeed)
{
    const player = isObject(setup.player) ? setup.player : {};
    const rules = isObject(setup.rules) ? setup.rules : {};
    const field = isObject(setup.battlefield) ? setup.battlefield : {};
    const hand = listOf(player.startingHand);
    const deck = deckIds(player.deck);
    return {
        class: player.class,
        deck: deck.length
            ? joined(deck)
            : NOT_PRESENT,
        maxHp: numberParam(player.maxHp),
        maxMana: numberParam(player.maxMana),
        maxStamina: numberParam(player.maxStamina),
        // A saved empty hand is a hand of no cards, not a missing field.
        startingHand: Array.isArray(player.startingHand)
            ? joined(hand)
            : NOT_PRESENT,
        handSize: numberParam(player.handSize),
        enemies: joined(ExpandEnemies(setup).map((fighter) => fighter.enemy)),
        scene: field.scene,
        time: field.time,
        weather: field.weather,
        seed: seedOf(setup, randomSeed),
        combatVersion: numberParam(rules.combatVersion),
        knowledgeVersion: numberParam(rules.knowledgeVersion),
        reactionVersion: numberParam(rules.reactionVersion),
    };
}

function statusList(statuses)
{
    return listOf(statuses).map(({ duration, ...entry }) => (
        isWhole(duration, MIN_COUNT)
            ? { ...entry, duration }
            : { ...entry }
    ));
}

/**
 * What a setup asks of the game: `params` (the ?shot= poses to set), `rows` (each enemy's row),
 * `enemyHp` (each enemy's hit points, or undefined), the starting statuses of each side and
 * `enemyStatusRows` (each enemy's own saved status totals, or null when its line has none;
 * `enemyStatuses` of old setups adds to all).
 */
export function FightSetupPlan(setup, { randomSeed = () => NOT_PRESENT } = {})
{
    const values = paramValues(setup, randomSeed);
    const params = Object.fromEntries(
        Object.entries(values)
            .filter(([field, value]) => value !== NOT_PRESENT
                && (value !== '' || emptyIsValue.has(field)))
            .map(([field, value]) => [paramOf[field], value]),
    );
    const fighters = ExpandEnemies(setup);
    return {
        params,
        rows: fighters.map((fighter) => fighter.row),
        enemyHp: fighters.map((fighter) => fighter.hp),
        enemyMaxHp: fighters.map((fighter) => fighter.maxHp),
        // No statuses key leaves the fight start's alone; a saved list, even empty, is absolute.
        enemyStatusRows: fighters.map((fighter) =>
            fighter.statuses === NOT_PRESENT
                ? null
                : statusList(fighter.statuses)
        ),
        // The player's saved totals are absolute; `statuses` is the old additive buff list.
        playerStatusRows: setup.player?.statusTotals === NOT_PRESENT
            ? null
            : statusList(setup.player?.statusTotals),
        playerCurrent: Object.fromEntries(
            setupConfig.playerRestoredFields
                .filter((field) => isWhole(setup.player?.[field], NO_COUNT))
                .map((field) => [field, setup.player[field]]),
        ),
        playerStatuses: statusList(setup.player?.statuses),
        enemyStatuses: statusList(setup.enemyStatuses),
    };
}

/** Sets the plan's poses and the fight entry on `params`; a parameter already there stays. */
export function ApplyPlanToParams(params, plan)
{
    const wanted = {
        ...setupConfig.entry,
        ...plan.params,
    };
    for (const [name, value] of Object.entries(wanted))
    {
        if (!params.has(name))
        {
            params.set(name, value);
        }
    }
    return params;
}

/** The setup an address parameter carries: inline JSON, or the id `lookup` finds. */
export function ParseFightSetupParam(text, lookup = () => NOT_PRESENT)
{
    if (typeof text !== 'string' || text.trim() === '')
    {
        return { problem: messages.notObject };
    }
    if (!text.trim().startsWith(INLINE_START))
    {
        const found = lookup(text.trim());
        return found
            ? { setup: found }
            : { problem: fill(messages.unknownSetup, { id: text.trim() }) };
    }
    try
    {
        return { setup: JSON.parse(text) };
    }
    catch (error)
    {
        return { problem: fill(messages.badJson, { error: error.message }) };
    }
}

/** The address parameter's name, for callers that build an address. */
export function FightSetupParamName()
{
    return setupConfig.param;
}

/** A real game encounter made from a setup's enemy lines: { id, enemies, rows?, ...its block }. */
export function EncounterOfSetup(setup, encounterId)
{
    const fighters = ExpandEnemies(setup);
    const hasRows = fighters.some((fighter) => fighter.row);
    const block = isObject(setup.encounter) ? setup.encounter : {};
    const { file: unusedFile, ...encounterFields } = block;
    return {
        id: encounterId,
        enemies: fighters.map((fighter) => fighter.enemy),
        ...(hasRows
            ? { rows: fighters.map((fighter) => fighter.row ?? setupConfig.rows[0]) }
            : {}),
        ...encounterFields,
    };
}

/**
 * Sets each enemy's hit points to the plan's hp for it and its most to the plan's maxHp, which
 * is the hp when a setup names none; an enemy with neither keeps its own.
 */
export function ApplyEnemyHp(enemies, enemyHp, enemyMaxHp = NO_LINES)
{
    enemies.forEach((enemy, index) =>
    {
        const maxHp = enemyMaxHp[index];
        const hp = isWhole(enemyHp[index], MIN_COUNT)
            ? enemyHp[index]
            : maxHp;
        if (isWhole(hp, MIN_COUNT))
        {
            enemy.hp = hp;
            enemy.maxHp = isWhole(maxHp, MIN_COUNT)
                ? maxHp
                : hp;
        }
    });
}

/** The saved status rows in fighter order: the player first, then each enemy. */
export function FighterStatusRows(plan)
{
    return [plan.playerStatusRows ?? null, ...(plan.enemyStatusRows ?? NO_LINES)];
}

/**
 * Sets each fighter's statuses (the player, then the enemies) to the state its own saved row
 * holds (total, remaining duration and the rest): what the fight start gave is replaced, and a
 * status the row does not list is cleared. A set, not an add, and nothing is fired as if it were
 * gained. (The old `player.statuses` and
 * setup-wide `enemyStatuses` lists are the additive path: the fight start applies them as authored
 * buffs.) A fighter with no row keeps what the fight start gave it.
 */
export function RestoreFighterStatuses(combat, rows)
{
    [combat.player, ...combat.enemies].forEach((fighter, index) =>
    {
        const saved = rows?.[index];
        if (!saved)
        {
            return;
        }
        const states = new Map(saved.map(({ status, ...state }) => [status, state]));
        const dropped = Object.keys(fighter.statuses ?? {}).filter((status) => !states.has(status));
        dropped.forEach((status) => RestoreStatusState(combat, fighter, status, null));
        states.forEach((state, status) => RestoreStatusState(combat, fighter, status, state));
    });
}

// The saved fight's HP, statuses and phases, set before the opening intents are chosen.
function restoreBeforeIntents(plan, combat)
{
    ApplyEnemyHp(combat.enemies, plan.enemyHp, plan.enemyMaxHp);
    RestoreFighterStatuses(combat, FighterStatusRows(plan));
    checkPhases(combat);
    SettleQueue(combat);
}

// The snapshot is taken mid-turn, so once the opening turn has started (and decayed statuses) the
// saved HP, energy and totals are set again, by plain assignment with nothing fired.
function restoreAfterOpeningTurn(plan, combat)
{
    ApplyEnemyHp(combat.enemies, plan.enemyHp, plan.enemyMaxHp);
    RestoreFighterStatuses(combat, FighterStatusRows(plan));
    Object.assign(combat.player, plan.playerCurrent);
    combat.player.hp = Math.min(combat.player.hp, combat.player.maxHp);
}

/**
 * The hooks that restore a saved fight around the opening intents: HP, statuses and any phase the
 * HP has passed are set first, so the intents see them; the intents' own prep (a stance's Barrier)
 * then runs as normal. The saved totals are set again before and after the opening turn starts,
 * so the fight equals the snapshot.
 */
export function FightSetupHooks(plan)
{
    return {
        beforeFirstIntents: (combat) => restoreBeforeIntents(plan, combat),
        afterFirstIntents: (combat) => RestoreFighterStatuses(combat, FighterStatusRows(plan)),
        afterOpeningTurn: (combat) => restoreAfterOpeningTurn(plan, combat),
    };
}

/** The setups a parsed file holds: a document with a list under `listKey`, a list, or one setup. */
export function SetupsInFile(parsed, listKey)
{
    if (Array.isArray(parsed))
    {
        return parsed;
    }
    if (Array.isArray(parsed?.[listKey]))
    {
        return parsed[listKey];
    }
    return parsed?.id
        ? [parsed]
        : null;
}

/** Adds or replaces setups by id in `existing`: { added, replaced, problems }. */
export function MergeSetups(existing, incoming)
{
    const result = {
        added: 0,
        replaced: 0,
        problems: [],
    };
    for (const setup of incoming)
    {
        const problems = ValidateStoredSetup(setup);
        if (problems.length)
        {
            const label = setup?.id ?? setupConfig.unknownId;
            result.problems.push(`${label}: ${problems.join(PROBLEM_JOIN)}`);
            continue;
        }
        const at = existing.findIndex((candidate) => candidate.id === setup.id);
        if (at === NOT_FOUND)
        {
            existing.push(setup);
            result.added += 1;
            continue;
        }
        existing[at] = setup;
        result.replaced += 1;
    }
    return result;
}
