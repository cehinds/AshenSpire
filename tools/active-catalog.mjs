#!/usr/bin/env node
// Dynamically scans authored JSON/CSV sources to build and verify the active catalog of
// attributes, tags, mechanics/features, statuses, damage types, acts, tiers, cards, enemies,
// and reward pools (`games/ashenspire/derived/activeCatalog.json`).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FillTemplate } from '../src/model/textTemplate.js';
import CFG from './active-catalog.json' with { type: 'json' };
import { ParseKeyedPath } from './lib/gameSettings.mjs';
import { OverlayRootsFromArgs } from './lib/overlayRoots.mjs';

const {
    csv: CSV,
    extensions: EXT,
    flags: FLAGS,
    keys: KEYS,
    numbers: NUMS,
    prefixes: PRE,
    sources: SRC,
    strings: STR,
} = CFG;

const ROOT_DEFAULT = resolve(dirname(fileURLToPath(import.meta.url)), CFG.repoRootFromTool);
const CR_RE = new RegExp(STR.crPattern, STR.regexGlobal);

function readText(root, relPath)
{
    const full = join(root, relPath);
    if (!existsSync(full))
    {
        return null;
    }
    return readFileSync(full, STR.utf8).replace(CR_RE, STR.newline);
}

// A keyed path (file.json#key) reads one setting out of a module settings file.
function readJson(root, relPath)
{
    const { file, key } = ParseKeyedPath(relPath);
    const raw = readText(root, file);
    if (!raw)
    {
        return null;
    }
    const doc = JSON.parse(raw);
    return key === undefined
        ? doc
        : doc[key];
}

function splitCsvLine(line)
{
    const cells = [];
    let current = STR.empty;
    let inQuotes = FLAGS.no;
    for (let index = NUMS.zero; index < line.length; index += NUMS.one)
    {
        const ch = line[index];
        if (ch === CSV.quote)
        {
            if (inQuotes && line[index + NUMS.one] === CSV.quote)
            {
                current += CSV.quote;
                index += NUMS.one;
            }
            else
            {
                inQuotes = !inQuotes;
            }
        }
        else if (ch === CSV.separator && !inQuotes)
        {
            cells.push(current.trim());
            current = STR.empty;
        }
        else
        {
            current += ch;
        }
    }
    cells.push(current.trim());
    return cells;
}

function readCsvRows(root, relPath)
{
    const raw = readText(root, relPath);
    if (!raw)
    {
        return [];
    }
    const lines = raw
        .split(STR.newline)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith(CSV.commentPrefix));
    if (lines.length <= NUMS.one)
    {
        return [];
    }
    const headers = splitCsvLine(lines[NUMS.zero]);
    return lines.slice(NUMS.one).map((line) =>
    {
        const cells = splitCsvLine(line);
        const row = {};
        headers.forEach((header, idx) =>
        {
            row[header] = cells[idx] ?? STR.empty;
        });
        return row;
    });
}

function listJsonFiles(dirPath)
{
    if (!existsSync(dirPath))
    {
        return [];
    }
    return readdirSync(dirPath)
        .filter((name) => name.endsWith(EXT.json) && !name.startsWith(PRE.hidden))
        .sort();
}

function uniqueSorted(values)
{
    return [...new Set(values.filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function collectAttributes(root)
{
    const rows = readJson(root, SRC.attributes) || [];
    return rows.map((row) => ({
        id: row.id,
        label: row.label || row.shortLabel || row.id,
        shortLabel: row.shortLabel || row.id,
    }));
}

function collectDisabledStanceTags(gameDoc)
{
    const disabled = new Set();
    const stances = gameDoc?.[KEYS.modules]?.[KEYS.stances]?.[KEYS.rules]?.[KEYS.list];
    if (!Array.isArray(stances))
    {
        return disabled;
    }
    for (const row of stances)
    {
        if (row && row.enabled === FLAGS.no && row.tag)
        {
            disabled.add(row.tag);
        }
    }
    return disabled;
}

function collectTags(root, gameDoc)
{
    const customDoc = readJson(root, SRC.customTags) || {};
    const disabledSet = new Set([
        ...(customDoc[KEYS.disabledTags] || []),
        ...collectDisabledStanceTags(gameDoc),
    ]);
    const nodeRows = readCsvRows(root, SRC.nodesCsv);
    const customTags = (customDoc[KEYS.tags] || []).map((item) => item?.id).filter(Boolean);
    const allIds = uniqueSorted([
        ...nodeRows.map((row) => row[CSV.nodeIdColumn]),
        ...customTags,
    ]);
    const active = allIds.filter((id) => !disabledSet.has(id));
    const disabled = uniqueSorted([...disabledSet]);
    const byFamily = {};
    for (const id of active)
    {
        const cut = id.indexOf(PRE.colon);
        const family = cut > NUMS.zero
            ? id.slice(NUMS.zero, cut)
            : KEYS.otherFamily;
        byFamily[family] ??= [];
        byFamily[family].push(id);
    }
    return {
        active,
        disabled,
        custom: uniqueSorted(customTags),
        byFamily,
    };
}

function collectMechanics(root, gameDoc)
{
    const active = [];
    const disabled = [];
    const byFamily = {};
    const statusDisabled = new Set();
    const featuresRoot = join(root, SRC.featuresDir);
    if (existsSync(featuresRoot))
    {
        for (const entry of readdirSync(featuresRoot).sort())
        {
            const full = join(featuresRoot, entry);
            if (!statSync(full).isDirectory())
            {
                continue;
            }
            for (const fileName of listJsonFiles(full))
            {
                const doc = JSON.parse(readFileSync(join(full, fileName), STR.utf8));
                const id = doc.id || basename(fileName, EXT.json);
                if (doc.enabled === FLAGS.no)
                {
                    disabled.push(id);
                    if (doc.statusId)
                    {
                        statusDisabled.add(doc.statusId);
                    }
                }
                else
                {
                    active.push(id);
                    byFamily[entry] ??= [];
                    byFamily[entry].push(id);
                }
            }
        }
    }
    const mechanicsRoot = join(root, SRC.mechanicsDir);
    for (const fileName of listJsonFiles(mechanicsRoot))
    {
        const doc = JSON.parse(readFileSync(join(mechanicsRoot, fileName), STR.utf8));
        const id = doc.id || basename(fileName, EXT.json);
        if (doc.enabled === FLAGS.no)
        {
            disabled.push(id);
        }
        else
        {
            active.push(id);
            byFamily[KEYS.mechanicsFamily] ??= [];
            byFamily[KEYS.mechanicsFamily].push(id);
        }
    }
    const enabledModules = [];
    const disabledModules = [];
    for (const [modId, modValue] of Object.entries(gameDoc?.[KEYS.modules] || {}))
    {
        if (modId.startsWith(PRE.note))
        {
            continue;
        }
        if (modValue?.enabled === FLAGS.no)
        {
            disabledModules.push(modId);
        }
        else
        {
            enabledModules.push(modId);
        }
    }
    return {
        active: uniqueSorted(active),
        disabled: uniqueSorted(disabled),
        byFamily,
        modules: {
            active: uniqueSorted(enabledModules),
            disabled: uniqueSorted(disabledModules),
        },
        statusDisabled,
    };
}

function collectStatuses(root, statusDisabled)
{
    const rows = readJson(root, SRC.statuses) || [];
    return uniqueSorted(
        rows
            .map((row) => row?.id)
            .filter((id) => id && !statusDisabled.has(id)),
    );
}

function collectDamageTypes(root)
{
    const rules = readJson(root, SRC.combatRules) || {};
    return uniqueSorted(
        Object.keys(rules[KEYS.damageTypes] || {}).filter((key) => !key.startsWith(PRE.note)),
    );
}

function collectActs(root)
{
    const levels = readJson(root, SRC.balanceLevels) || {};
    const seats = levels[KEYS.actSeats] || {};
    return Object.entries(seats)
        .map(([actNum, seat]) => ({
            act: Number(actNum),
            seat,
        }))
        .sort((left, right) => left.act - right.act);
}

function collectEnemiesAndTiers(root)
{
    const dir = join(root, SRC.charactersDir);
    const enemies = [];
    const tiers = new Set();
    for (const fileName of listJsonFiles(dir))
    {
        const doc = JSON.parse(readFileSync(join(dir, fileName), STR.utf8));
        const tags = Array.isArray(doc.tags) ? doc.tags : [];
        if (!tags.includes(PRE.enemyTag))
        {
            continue;
        }
        enemies.push(doc.id);
        for (const tag of tags)
        {
            if (String(tag).startsWith(PRE.tier))
            {
                tiers.add(String(tag).slice(PRE.tier.length));
            }
        }
    }
    return {
        enemies: uniqueSorted(enemies),
        tiers: uniqueSorted([...tiers]),
    };
}

function collectCards(root)
{
    const playerIds = [];
    const coreCards = readJson(root, SRC.coreCards) || [];
    for (const card of coreCards)
    {
        if (card?.id)
        {
            playerIds.push(card.id);
        }
    }
    const sourceDir = join(root, SRC.sourceCardsDir);
    for (const fileName of listJsonFiles(sourceDir))
    {
        const list = JSON.parse(readFileSync(join(sourceDir, fileName), STR.utf8));
        if (Array.isArray(list))
        {
            for (const card of list)
            {
                if (card?.id)
                {
                    playerIds.push(card.id);
                }
            }
        }
    }
    const enemyCards = readJson(root, SRC.enemyCards) || [];
    const enemyIds = enemyCards.map((card) => card?.id).filter(Boolean);
    return {
        player: uniqueSorted(playerIds),
        enemy: uniqueSorted(enemyIds),
    };
}

function collectRewardPools(root)
{
    const rewards = readJson(root, SRC.balanceRewards) || {};
    const cinders = rewards[KEYS.cinders] || {};
    const pools = {};
    for (const [poolId, range] of Object.entries(cinders))
    {
        if (poolId.startsWith(PRE.note) || !Array.isArray(range))
        {
            continue;
        }
        pools[poolId] = {
            cinders: range,
        };
    }
    return pools;
}

/** Builds the live active catalog object from authored JSON/CSV sources under `root`. */
export function BuildActiveCatalog(root = ROOT_DEFAULT)
{
    const gameDoc = readJson(root, SRC.game) || {};
    const attributes = collectAttributes(root);
    const tags = collectTags(root, gameDoc);
    const mechanicsRaw = collectMechanics(root, gameDoc);
    const statuses = collectStatuses(root, mechanicsRaw.statusDisabled);
    const damageTypes = collectDamageTypes(root);
    const acts = collectActs(root);
    const { enemies, tiers } = collectEnemiesAndTiers(root);
    const cards = collectCards(root);
    const rewardPools = collectRewardPools(root);
    return {
        [KEYS.sourceFilesNote]: STR.generatedNote,
        attributes,
        tags,
        mechanics: {
            active: mechanicsRaw.active,
            disabled: mechanicsRaw.disabled,
            byFamily: mechanicsRaw.byFamily,
            modules: mechanicsRaw.modules,
        },
        statuses,
        damageTypes,
        acts,
        tiers,
        cards,
        enemies,
        rewardPools,
    };
}

/** Formats the active catalog deterministically as LF-normalized JSON text. */
export function FormatActiveCatalog(catalog)
{
    return `${JSON.stringify(catalog, null, NUMS.jsonIndent)}${STR.newline}`;
}

/** Writes or verifies `games/ashenspire/derived/activeCatalog.json` against authored sources. */
export function SyncActiveCatalog({ root = ROOT_DEFAULT, check = FLAGS.no } = {})
{
    const catalog = BuildActiveCatalog(root);
    const expected = FormatActiveCatalog(catalog);
    const outputPath = join(root, CFG.output);
    const existing = existsSync(outputPath)
        ? readFileSync(outputPath, STR.utf8).replace(CR_RE, STR.newline)
        : null;
    const stale = existing !== expected;
    if (check)
    {
        if (stale)
        {
            throw new Error(STR.staleError);
        }
        return { catalog, stale: FLAGS.no, outputPath };
    }
    if (stale)
    {
        mkdirSync(dirname(outputPath), { recursive: FLAGS.yes });
        writeFileSync(outputPath, expected, STR.utf8);
    }
    return { catalog, stale, outputPath };
}

function isMain()
{
    const started = process.argv[NUMS.one];
    return Boolean(started) && fileURLToPath(import.meta.url) === resolve(started);
}

if (isMain())
{
    const check = process.argv.includes(FLAGS.check);
    const printJson = process.argv.includes(FLAGS.json);
    // A project overlay reads and writes its own copy of the game, never the repository's.
    const roots = OverlayRootsFromArgs(process.argv, ROOT_DEFAULT);
    const root = roots.overlay
        ? roots.sourceRoot
        : ROOT_DEFAULT;
    try
    {
        if (printJson)
        {
            process.stdout.write(FormatActiveCatalog(BuildActiveCatalog(root)));
        }
        else
        {
            const { catalog } = SyncActiveCatalog({ root, check });
            const summary = FillTemplate(check ? STR.okCheck : STR.okWrite, {
                output: CFG.output,
                tags: catalog.tags.active.length,
                mechanics: catalog.mechanics.active.length,
                attributes: catalog.attributes.length,
            });
            console.log(summary);
        }
    }
    catch (error)
    {
        console.error(error.message);
        process.exit(NUMS.exitFail);
    }
}
