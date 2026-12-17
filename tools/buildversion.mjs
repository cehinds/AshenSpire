#!/usr/bin/env node
// tools/buildversion.mjs — DERIVE the build version, and hold the line that
// nobody may type it.
//
// The reasoning for the SCHEME lives where the string lives, in
// src/buildversion.js. This file is the machinery and the check; read that
// header first or none of the below has a reason.
//
//   node tools/buildversion.mjs              print the digest and the version
//   node tools/buildversion.mjs --check      the SOP 5 detector (exit 1 = red)
//   node tools/buildversion.mjs --selftest   the known-bad corpus, watched red
//   node tools/buildversion.mjs --which D    which commit shipped digest D
//
// TWO FACTS, TWO JOBS, AND THIS FILE DERIVES BOTH:
//
//     BUILD 0.4.0.0618 · src 2d5a8cc240
//           └─ ORDERS ─┘   └ IDENTIFIES ┘
//
// The ORDINAL orders (Constantine, 2026-08-16: "the one with the higher value
// ... at th ened shoudl be the newest build"). The DIGEST identifies. Neither
// can do the other's job, and the string used to try to make the digest do
// both. Whose home is whose is in src/buildversion.js; the arithmetic is here.
//
// WHAT THE DIGEST COVERS, and it is a closed set stated in one place:
//
//     index.html · styles/** · src/** · asset-data/**
//     tools/bundle.mjs · tools/buildversion.mjs · tools/dirorder.mjs
//
// `buildordinal.json` is deliberately OUTSIDE that set — see INPUT_ROOTS for
// the fixpoint that forces it, and rows F and G for the lock that makes it
// safe.
//
// FOUR CONTENT SWEEPS, NOT AN IMPORT WALK, AND THAT IS DELIBERATE. tools/bundle.mjs
// discovers its modules by walking `import` from src/main.js. Re-implementing
// that walk here would be a second copy of the one thing this file exists to
// forbid, and it would fail in the silent direction: a module the bundler reads
// and my walk misses is a source change the version does not see. A whole-
// directory sweep cannot miss one. It is over-inclusive instead — an unimported
// file moves the string without moving the game — and over-inclusive is the
// side to be wrong on. src/buildversion.js states that trade in its own words.
//
// THE CONTAINMENT CLAIM IS CHECKED, NOT ASSUMED. `--check` proves player-content
// reads stay inside those four roots. The three small files that decide HOW those
// bytes become an artifact are identity inputs too, without widening the player-
// content/version-site scans into tools/ and their known false positives.
//
// CRLF: canonicalized to LF before hashing, for text files only, decided by
// round-trip rather than by an extension table (a second MIME table is a second
// copy). Without it a Windows checkout of one commit and a Linux checkout of
// the same commit are two different builds — this repo has already paid once
// for a filesystem's opinion reaching a shipped artifact (tools/dirorder.mjs).
//
// BOUNDARY, printed by the tool itself and not only here: a green says the
// version is derived and singly-homed. It says nothing about whether the stamp
// is VISIBLE on any screen — that is ink, not source, and it is
// tools/buildstamp-shot.mjs with a browser.

import { DecodeCatalogJSONText } from '../src/config/catalogJson.js';
import calibrationSchema from './buildversion-calibration-schema.json' with { type: 'json' };
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readdirSortedSync } from './dirorder.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');

/** The anchors tools/bundle.mjs and tools/serve.mjs replace between. */
export const MARKER_START = '/* BUILD_SOURCE_START */';
export const MARKER_END = '/* BUILD_SOURCE_END */';
/** What the committed source must always hold. A digest here is a typed version. */
export const PLACEHOLDER = 'UNSTAMPED';
export const VERSION_MODULE = 'src/buildversion.js';
/** Where the release half lives. Not here, and not in src/buildversion.js. */
export const RELEASE_HOME = 'src/content/index.js';

/** The ordinal's own anchors and placeholder — same rule, a different fact. */
export const ORD_MARKER_START = '/* BUILD_ORDINAL_START */';
export const ORD_MARKER_END = '/* BUILD_ORDINAL_END */';
export const ORD_PLACEHOLDER = 'UNBUMPED';

/** The build date's anchors and placeholder. A fact of history, like the ordinal. */
export const DATE_MARKER_START = '/* BUILD_DATE_START */';
export const DATE_MARKER_END = '/* BUILD_DATE_END */';
export const DATE_PLACEHOLDER = 'UNDATED';

/** The run path's anchors and placeholder — the one fact only the injector knows. */
export const RUN_MARKER_START = '/* BUILD_RUNPATH_START */';
export const RUN_MARKER_END = '/* BUILD_RUNPATH_END */';
export const RUN_PLACEHOLDER = 'UNPLACED';

/**
 * THE TWO RUN PATHS, NAMED ONCE. README offers exactly these two and nothing on
 * a screen has ever told them apart. The words are the player's, not ours: a
 * bug report says which file they opened, never which module graph served it.
 */
export const RUN_PATH_BUNDLE = 'standalone file';
export const RUN_PATH_SERVE = 'source tree';

/**
 * The edition's anchors and its two values. Since step 8e
 * (docs/EXTERNAL-ASSETS-PLAN.md) the edition is the build's DEFAULT TIER:
 * `high` (release/main, and the source tree, which serves assets/ from the
 * fetched high pack, tools/serve.mjs) or `light` (dev/test, and always the light single file). Unlike
 * the four above, the source holds a real value rather than a placeholder —
 * the served tree IS the high tier — so row A checks that the value at rest is
 * `high`. `full` and `mobile`, the two single files' editions before the flip,
 * are retired with them (owner answers 2 and 6).
 */
export const EDITION_MARKER_START = '/* BUILD_EDITION_START */';
export const EDITION_MARKER_END = '/* BUILD_EDITION_END */';
export const EDITION_HIGH = 'high';
/** The light art tier: dev/test builds, and the light single file whatever the branch. */
export const EDITION_LIGHT = 'light';
const BUNDLE_EDITIONS = Object.freeze([EDITION_HIGH, EDITION_LIGHT]);
/**
 * The light single file (tools/bundle.mjs --single-file), beside the pack-shaped
 * HTML: the one inline download kept (owner answer 3). Row E2 holds it to this
 * tree's stamp and the pack HTML's pinned packs to what is on disk.
 */
export const SINGLE_FILE_BUNDLE = 'build/download/AshenSpire.html';

/** Where the ORDERING half lives. Outside the digest roots, and see below. */
export const ORDINAL_HOME = 'buildordinal.json';
/** The subject of a push-to-`test` record (tools/version-advance.mjs advanceSubject): the one commit that may raise the ordinal under an unchanged digest (row H). */
export const TEST_RECORD_SUBJECT = /^version-advance: \d+\.\d+\.\d+ after test [0-9a-f]{7,40} \[version-advance\]$/;
/**
 * UNPADDED, AND THE GUARANTEE IT COSTS IS NAMED RATHER THAN DROPPED QUIETLY.
 *
 * Constantine, 2026-09-01, re-reading the stamp he had been shipped: "I must
 * have misunderstood the ordinal ... I thought it was going to be something
 * like 0.5.3.2" — and then the rule, in his words: the tail "should restart the
 * ordinal to 0.5.4.0 and increment from there". A counter that restarts per
 * candidate is small by construction, and `0.5.4.0000` is not the string he
 * asked for.
 *
 * The old scheme padded to four so that a naive STRING sort of the whole
 * version agreed with eye order. That property is gone and cannot be recovered
 * by padding, because the candidate now lives in the third component: `0.5.10.0`
 * string-sorts below `0.5.9.0` no matter how the tail is padded. Version
 * comparison is COMPONENT-WISE NUMERIC from here — split on `.`, compare as
 * numbers — which is what every semver reader already does and what row H
 * enforces on the one axis that can still be checked mechanically.
 */
export const ORDINAL_PAD = 1;

// 10 hex = 40 bits = 1.1e12 names. At ten thousand builds the chance any two
// collide is about 5e-5. Stated rather than felt, because "it's a hash, it's
// fine" is how a number nobody computed gets shipped.
export const DIGEST_CHARS = 10;

/**
 * The closed set of player-content inputs. BUILD_IDENTITY_FILES beside it owns
 * the small executable seam that turns those inputs into an artifact.
 *
 * `buildordinal.json` IS DELIBERATELY NOT IN EITHER SET, and the reason is a
 * fixpoint, not an oversight: the ordinal is bumped WHEN THE DIGEST MOVES, so
 * covering it would make every bump move the digest, which would demand another
 * bump, forever. It sits at the repo root — outside all four roots — so nothing
 * has to be carved out of a sweep, and the "a whole-directory walk cannot miss
 * one" property this file rests on stays whole.
 *
 * WHAT THAT COSTS, STATED HERE BECAUSE IT IS THE PRICE OF THE WHOLE SCHEME: a
 * hand-edit of that file does not move the digest, so the build will not
 * correct it and the wrong number would ship in silence. That is SOP 5 row A's
 * subject arriving through a new door, and rows F and G below are the door's
 * lock. They are not a follow-up; they are why this is allowed to exist.
 */
// `asset-data` holds the non-art files that used to sit under assets/ (JSON
// manifests, the class-art packet, the OFL text; docs/ART-REPO-PLAN.md step 4).
// It stays a root so the digest and row B sweep the same files they did before
// the move, including the successor packet CONTRACT_COLUMN_SITES names.
//
// assets/ and assets-mobile/ LEFT AT docs/EXTERNAL-ASSETS-PLAN.md STEP 13 (with
// the trees): the art is the pinned release now, and the digest sees it through
// art-release.json and art-manifest.json (BUILD_IDENTITY_FILES), which name every
// byte a build can carry. A leftover, ignored copy of either tree on someone's
// disk must not move the digest, so neither is a root any more.
export const INPUT_ROOTS = Object.freeze(['index.html', 'styles', 'src', 'asset-data']);

/**
 * The closed executable seam that turns INPUT_ROOTS into the shipped bundle.
 * These files are hashed but are deliberately not scanned as player content:
 * changing EOL normalization, stamp injection, or directory ordering must move
 * build identity even when the authored game bytes do not.
 */
const ART_MANIFEST_PATH = 'art-manifest.json';
export const BUILD_IDENTITY_FILES = Object.freeze([
  'tools/bundle.mjs',
  calibrationSchema.identityFile,
  'tools/card-cutout-assets.mjs',
  'tools/card-cutout-assets.json',
  'tools/literal-asset-references.mjs',
  'tools/card-components.mjs',
  'tools/score-sprite-files.mjs',
  'tools/score-sprite-files.json',
  'tools/assetmime.mjs',
  'tools/buildversion.mjs',
  'tools/dirorder.mjs',
  'tools/mobileart-policy.mjs',
  'tools/head-meta.mjs',
  'tools/css-strip.mjs',
  'tools/js-preamble.mjs',
  'tools/dynamic-imports.mjs',
  // THE REST OF THE BUNDLER'S IMPORT GRAPH (docs/EXTERNAL-ASSETS-PLAN.md step
  // 12): every tools/ module tools/bundle.mjs reaches decides which bytes a
  // build carries, so a change to any of them is a new build.
  // tests/build-identity.test.mjs walks that graph and fails on one not here.
  //   art-source   where the light pack and the fonts are read from (the
  //                verified cache; the trees left at step 13)
  //   fetch-art    what "verified" means for a cached pack; zip.mjs beneath it
  //   art-manifest the records a pack is checked against, and canonical bytes
  //   asset-pack   the pack shape: objects/, the indexes, the font sidecar
  //   asset-css    the ASSET_CSS template and the inlined masks
  'tools/bundle-syntax.json',
  'tools/art-source.mjs',
  'tools/fetch-art.mjs',
  'tools/zip.mjs',
  'tools/art-manifest.mjs',
  'tools/asset-pack.mjs',
  'tools/layered-art.mjs',
  'tools/asset-css.mjs',
  // The art release this tree pins and the manifest every pack is checked
  // against (docs/EXTERNAL-ASSETS-PLAN.md §2 *Build identity*, step 11). Not
  // executable, but they decide which media a build is made from once it reads
  // the fetched cache, so a bumped pin or a changed record is a new build.
  'art-release.json',
  ART_MANIFEST_PATH,
]);

/**
 * Row B arm 2: a SITE that declares a version — an identifier or object key
 * ending in `version`, bound to a string literal. The caller filters on the
 * key; the VALUE is captured to be REPORTED and is never compared, which is the
 * whole point of the arm.
 *
 * TWO PATTERNS, NOT ONE, AND THE SECOND HALF OF THIS COMMENT IS AN APOLOGY.
 * My first version of this was a single permissive pattern that let a quote sit
 * between the key and the colon, so JSON would fall out for free. Planted and
 * watched on the live tree, it returned TWO false positives:
 *
 *   src/ui/screens/profileNotice.js:81   ...a newer version' : 'We couldn’t...
 *
 * — the last WORD of an English sentence, with a ternary's colon read as an
 * assignment. So the two forms are now written separately and exactly: a bare
 * identifier takes NO quote before its colon, and a quoted key takes quotes on
 * BOTH sides. Prose cannot satisfy either. I had written into row B's own
 * comment that a predicate with standing false positives gets muted, and then
 * shipped one with two — caught only because I planted it instead of reading it.
 *
 * DERIVATION IS NOT A COPY, and that was the other false positive:
 *
 *   src/buildversion.js:104   export const BUILD_VERSION = `${RELEASE}+${SOURCE}`
 *
 * — the canonical composition this whole file exists to protect, reported as a
 * second home for the release. A value is a derivation, not a typed version,
 * when it interpolates and has no digits of its own left once the `${...}`
 * groups are removed. `${RELEASE}+${SOURCE}` reduces to `+` and is derivation;
 * `0.4.0 ${x}` still carries digits and is a copy wearing a template. Testing
 * merely "contains ${" would have been the looser rule and would have opened
 * exactly that hole.
 *
 * ON SCANNING tools/ — AND THIS PARAGRAPH IS A CORRECTION OF MY OWN, MEASURED
 * RATHER THAN REASONED. I first wrote here that row B "cannot be widened to
 * tools/, because a sweep that included tools/ would make this file match
 * itself" — the ai-disclosure trap (Sunna's D-S1: our own falsifier came back
 * red on a clean tree because the file it searched contained the thing it
 * searched for). Then I swept these two patterns over tools/*.mjs and looked.
 * SIX HITS, AND NOT ONE OF THEM IS IN THIS FILE. The stated reason was false.
 *
 * It is false by accident, which is the part worth keeping: the patterns match
 * an identifier, then `\s*`, then a quote — and inside this file's own regex
 * SOURCE the characters `\s*` are a backslash, an `s` and an asterisk, none of
 * which are whitespace. `VERSION_MODULE` and `RELEASE_HOME` are saved by the
 * other half, `/version$/i`, which their names do not satisfy. So the self-match
 * is LATENT, not absent: one ordinary rewrite of either pattern re-arms it.
 *
 * The conclusion survives, on different evidence. Widening to tools/ is still
 * not free — the six hits are `contentVersion: 'x'` twice in
 * profile-durability-probe.mjs, two PROSE values in saveroundtrip.mjs, a log
 * line assembled by concatenation in bundle.mjs, and the plant literal in this
 * tool's own corpus. All six are false positives, and six standing false
 * positives mute a row. Anyone widening this must deal with those AND re-check
 * the self-match, which today holds only by the spelling of a regex.
 */
const VERSION_SITES = Object.freeze([
  // a bare identifier: `version: '…'`, `const SHOWN_VERSION = '…'`. No quote
  // may sit between the key and the colon — that is what let prose through.
  /(?:^|[{(,;]|\b(?:const|let|var)\s+|\s)([A-Za-z_$][\w$]*)\s*[:=]\s*(['"`])([^'"`\n]*)\2/g,
  // a quoted key, so JSON is covered: `"version": "…"`. Quotes on BOTH sides.
  /(['"])([A-Za-z_$][\w$]*)\1\s*:\s*(['"`])([^'"`\n]*)\3/g,
]);

/**
 * True when a captured value COMPOSES a version rather than typing one. See the
 * comment above for why "has an interpolation" alone is too loose.
 */
function isDerived(value) {
  return value.includes('${') && !/\d/.test(value.replace(/\$\{[^}]*\}/g, ''));
}

/**
 * CONTRACT COLUMNS THAT END IN `version` AND ARE NOT VERSION SITES.
 *
 * Arm 2 finds a SITE by its key. One key on this tree ends in `version` because
 * a documented table contract names its column so, not because it declares the
 * build: the successor packet's `source_export_recipe_and_tool_version`, one of
 * the twelve columns the art runbook requires by name
 * (docs/governance/RUNBOOKS/art.md §3). The key cannot be renamed away — the
 * contract owns the name — so the exemption is written HERE, one site at a
 * time, with the file, the key and the reason, and it holds only while the
 * value is prose: a sentence (two or more words) with no version-shaped number
 * in it. Type `0.4.0` or `9.9.z` into that column and arm 2 sees the site again
 * (the selftest plants exactly that).
 *
 * WHY NOT A SHAPE RULE FOR EVERY SITE, measured rather than argued: the first
 * cut of this exemption cleared any digitless value anywhere — and a second
 * copy that drifts to a LABEL (`const SHOWN_VERSION = 'latest'`) walked through
 * it, reproduced in a copied tree. A version site that has drifted to a word
 * is still a second home for the version, so a value-shape rule alone cannot
 * be the boundary; the site must be named. (An earlier cut, "no digit at all",
 * failed on the column's own sentence, whose `open_items_not_closed_by_d1`
 * carries a digit — recorded so nobody re-derives either.)
 */
const CONTRACT_COLUMN_SITES = Object.freeze([
  {
    file: 'asset-data/classes/successor-packet.manifest.json',
    key: 'source_export_recipe_and_tool_version',
    why: 'art runbook §3 twelve-column manifest contract; the value is the column\'s prose answer, not a build version',
  },
  {
    file: 'src/content/generated/balanceProgression.js',
    key: 'version',
    why: 'the "$note" sentence for balanceProgression.version (the saved progression contract number, games/ashenspire/content/settings/progression.json#balanceProgression); the Settings note is prose, not a build version',
  },
  {
    file: 'src/content/generated/balanceStanceReading.js',
    key: 'benefitsVersion',
    why: 'the "$note" sentence for balanceStanceReading.benefitsVersion (the stanceBenefits block contract number, games/ashenspire/content/settings/stances.json#balanceStanceReading); the note is prose, not a build version',
  },
]);

/** True when a captured value is a SENTENCE with no version-shaped number. */
function isProse(value) {
  return /\S\s+\S/.test(value.trim()) && !/\d+\.\d+/.test(value) && !/^\s*v?\d+\s*$/.test(value);
}

/** True for a named contract column whose value is prose — the only clearance. */
function isContractColumn(file, key, value) {
  return CONTRACT_COLUMN_SITES.some((c) => c.file === file && c.key === key) && isProse(value);
}

/** Independent catalog protocol/package versions, identified by their exact schema locations.
 * Never clear a whole generated file: UI/release fields and appended declarations
 * still pass through both second-copy detectors. Invalid JSON fails closed.
 */
// Materialize only the recognized data call. Never execute generated JavaScript;
// every surrounding declaration remains in the scan and exact value-span rules.
export function catalogVersionScanText(file, text) {
    if (file === calibrationSchema.file)
    {
        if (!calibrationLiteral(text))
        {
            throw new Error(calibrationSchema.invalidExpression);
        }
        return text;
    }
  const projection = {
    'src/content/generated/gameProfiles.js': ['gameProfileCatalog', '', '{'],
    'src/content/generated/tagging.js': ['tagging', '', '['],
    'src/content/generated/nodes.js': ['nodes', '', '['],
    'src/content/generated/uiStrings.js': ['uiStrings', '', '['],
    'src/content/generated/scoring.js': ['scoring', '', '{'],
    'src/content/generated/sharedOutfitArt.js': ['sharedOutfitArt', '', '{'],
    'src/config/generated/ui.js': ['uiConfig', 'deepFreeze(', '{'],
    'src/content/reviewedCardArt.generated.js': ['reviewedCardArtCatalog', '', '{'],
    'src/content/changelog.generated.js': ['GENERATED_CHANGELOG', 'Object.freeze(', '['],
  }[file];
  if (!projection) return text;
  const [name, wrapper, opening] = projection;
  const declaration = new RegExp('^export const ' + name + '\\s*=\\s*', 'm').exec(text);
  if (!declaration) return text;
  const expressionStart = declaration.index + declaration[0].length;
  // Note-bearing content data stays an ordinary withNotes(...) literal, so
  // the full original JavaScript remains visible to both version scans.
  if (['tagging', 'nodes', 'uiStrings', 'scoring', 'sharedOutfitArt'].includes(name)
    && text.startsWith(`withNotes(${opening}`, expressionStart)) return text;
  if (!text.startsWith(wrapper, expressionStart)) throw new Error('Unrecognized generated catalog wrapper');
  const start = expressionStart + wrapper.length;
  if (!text.startsWith('decodeCatalogJSON(', start)) {
    if (!text.startsWith(opening, start)) throw new Error('Unrecognized generated catalog expression');
    return text;
  }
  const body = text.slice(start + 'decodeCatalogJSON('.length);
  // Payload contains no executable expression: exactly one JSON object followed
  // by the call/declaration terminators. JSON strings may contain braces/quotes.
  let depth = 0, quoted = false, escaped = false, end = -1;
  if (body[0] !== '{') throw new Error('Malformed encoded generated catalog');
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === '{' || ch === '[') depth++;
    else if ((ch === '}' || ch === ']') && --depth === 0) { end = i + 1; break; }
  }
  if (end < 0 || !body.startsWith(wrapper ? '));' : ');', end)) throw new Error('Malformed encoded generated catalog');
  const literal = body.slice(0, end), payload = JSON.parse(literal);
  // The owned encoded payload is canonical JSON. Refuse duplicate keys or
  // alternate payload syntax instead of discarding hidden dictionary material.
  if (JSON.stringify(payload) !== literal) throw new Error('Noncanonical encoded generated catalog');
  const decoded = DecodeCatalogJSONText(payload);
  JSON.parse(decoded);
  return text.slice(0, start) + decoded + text.slice(start + 'decodeCatalogJSON('.length + end + 1);
}

function catalogLiteral(text, start, opening, ending)
{
    const token = /"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/gy;
    const tokens = [];
    let cursor = start;
    let depth = 0;
    do
    {
        while (/\s/.test(text[cursor] || '') && cursor < text.length)
        {
            cursor++;
        }
        token.lastIndex = cursor;
        const match = token.exec(text);
        if (!match)
        {
            return null;
        }
        tokens.push({
            text: match[0],
            start: cursor,
            end: token.lastIndex,
        });
        cursor = token.lastIndex;
        if (match[0] === '{' || match[0] === '[')
        {
            depth++;
        }
        if (match[0] === '}' || match[0] === ']')
        {
            depth--;
        }
    }
    while (depth > 0);
    if (tokens[0].text !== opening || !ending.test(text.slice(cursor)))
    {
        return null;
    }
    let catalog;
    try
    {
        catalog = JSON.parse(text.slice(start, cursor));
    }
    catch
    {
        return null;
    }
    return { tokens, catalog };
}

function calibrationLiteral(text)
{
    const declaration = new RegExp(calibrationSchema.declaration, calibrationSchema.flags).exec(
        text,
    );
    if (!declaration)
    {
        return null;
    }
    let start = declaration.index + declaration[0].length;
    const noted = text.startsWith(calibrationSchema.wrapper, start);
    if (noted)
    {
        start += calibrationSchema.wrapper.length;
    }
    return catalogLiteral(
        text,
        start,
        calibrationSchema.opening,
        noted ? /^\s*\)\s*;/ : /^\s*;/,
    );
}

function* calibrationReferenceOwners(catalog)
{
    for (const definition of calibrationSchema.frames)
    {
        const frame = catalog.frames?.[definition.path];
        const candidates = definition.features
            ? Array.isArray(frame?.features)
                ? frame.features.filter(feature =>
                    definition.features.includes(feature?.id)
                    && frame.features.filter(other => other?.id === feature.id).length === 1
                )
                : []
            : [frame];
        for (const candidate of candidates)
        {
            if (candidate?.[calibrationSchema.field] === calibrationSchema.reference)
            {
                yield candidate;
            }
        }
    }
}

export function catalogSchemaVersionSpans(file, text)
{
    const spans = [];
    const mechanics = file === 'src/content/generated/fixCoreProtection.js';
    const calibration = file === calibrationSchema.file;
    if (file !== 'src/content/generated/gameProfiles.js' && !mechanics && !calibration)
    {
        return spans;
    }
    const declaration = (mechanics
        ? /^export const fixCoreProtection\s*=\s*/m
        : /^export const gameProfileCatalog\s*=\s*/m).exec(text);
    const literal = calibration
        ? calibrationLiteral(text)
        : declaration
        ? catalogLiteral(
            text,
            declaration.index + declaration[0].length,
            mechanics ? '[' : '{',
            /^\s*;/,
        )
        : null;
    if (!literal)
    {
        return spans;
    }
    const { tokens, catalog } = literal;
    const owners = new WeakSet();
    const allow = value =>
    {
        if (value && typeof value === 'object')
        {
            owners.add(value);
        }
    };
    const artifacts = values =>
    {
        for (const value of values || [])
        {
            allow(value);
        }
    };
    if (mechanics)
    {
        if (!Array.isArray(catalog))
        {
            return [];
        }
        for (const row of catalog)
        {
            if (
                !Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string'
                || row[1]?.manifest?.id !== row[0]
            )
            {
                return [];
            }
            allow(row[1].manifest);
        }
    }
    if (calibration)
    {
        for (const owner of calibrationReferenceOwners(catalog))
        {
            allow(owner);
        }
    }
    else
    {
        allow(catalog.contracts);
        allow(catalog.foundation);
        for (const entry of Object.values(catalog.modules || {}))
        {
            allow(entry.manifest);
            artifacts(entry.artifacts);
        }
        for (const kind of ['bundles', 'packs'])
        {
            for (const entry of Object.values(catalog[kind] || {}))
            {
                allow(entry.manifest);
                artifacts(entry.artifacts);
                if (kind === 'bundles')
                {
                    for (const module of Object.values(entry.manifest?.modules || {}))
                    {
                        allow(module);
                    }
                    artifacts(entry.manifest?.packs);
                }
            }
        }
        artifacts(catalog.runtimeArtifacts);
    }
    let index = 0;
    function visit(value)
    {
        const current = tokens[index++];
        if (current.text === '{')
        {
            const keys = new Set();
            while (tokens[index].text !== '}')
            {
                const key = JSON.parse(tokens[index++].text);
                if (keys.has(key))
                {
                    throw new Error('duplicate JSON key');
                }
                keys.add(key);
                index++; // colon, already validated by JSON.parse
                const valueToken = tokens[index];
                if (
                    key === (calibration ? calibrationSchema.field : 'version')
                    && typeof value[key] === 'string' && owners.has(value)
                )
                {
                    spans.push({ start: valueToken.start, end: valueToken.end });
                }
                visit(value[key]);
                if (tokens[index].text === ',')
                {
                    index++;
                }
            }
            index++;
        }
        else if (current.text === '[')
        {
            let item = 0;
            while (tokens[index].text !== ']')
            {
                visit(value[item++]);
                if (tokens[index].text === ',')
                {
                    index++;
                }
            }
            index++;
        }
    }
    try
    {
        visit(catalog);
    }
    catch
    {
        return [];
    }
    return spans;
}

/**
 * SECOND VERSION SITES THAT ARE KNOWN, STATED AND OPEN — not clean, not fresh.
 *
 * A site listed here resolves row B to UNKNOWN, which blocks exactly as red
 * does. It is NOT an exemption and it does not buy a green: it is the
 * difference between an instrument that is silent about a thing and an
 * instrument that names it, prints its current value on every run, and says who
 * owes the decision. `unknown` is never green (house law).
 *
 * REMOVAL CONDITION: delete an entry the day the question it names is answered.
 * The row then rules on that site by itself — PASS if the second home is gone,
 * RED if it is still there — with no help from this list.
 */
// EMPTY SINCE 2026-08-16, AND THE EMPTINESS IS THE RECORD OF AN ANSWER.
//
// The one entry was `src/content/aiDisclosure.js` / `version` — the About
// screen rendering a hand-typed '0.4.x' while title/map/combat rendered the
// derived stamp. The entry said which of the two should move was a Tier-2 call
// and Constantine's. He made it: shown four About lines, he picked A4 — "a4 is
// really nice" — and A4 carries the derived build version. The field is gone
// from that module, so this entry met its own removal condition and was
// deleted rather than amended. Row B now rules on that site with no help from
// here: PASS because the second home is gone, RED the day one comes back.
export const OPEN_SECOND_SITES = Object.freeze([]);

// ---------------------------------------------------------------------------
// the digest
// ---------------------------------------------------------------------------

function walk(root, rel, out) {
  const abs = resolve(root, rel);
  if (!existsSync(abs)) return;
  if (!statSync(abs).isDirectory()) { out.push(rel); return; }
  for (const entry of readdirSortedSync(abs, { withFileTypes: true })) {
    walk(root, `${rel}/${entry.name}`, out);
  }
}

/** Every input file, repo-relative, in one stable order on every filesystem. */
export function inputFiles(root = REPO_ROOT) {
  const out = [];
  for (const r of INPUT_ROOTS) walk(root, r, out);
  return out;
}

/** Content plus the exact generator closure, in one stable order. */
export function identityFiles(root = REPO_ROOT) {
  const files = [...inputFiles(root)];
  for (const rel of BUILD_IDENTITY_FILES) {
    if (!existsSync(resolve(root, rel))) {
      throw new Error(`build identity input is missing: ${rel}`);
    }
    files.push(rel);
  }
  return [...new Set(files)].sort();
}

/**
 * Canonical bytes for hashing. Text files lose CRLF; anything that does not
 * survive a utf8 round-trip is hashed raw, so a .webp is never mangled into an
 * agreement with a different .webp.
 */
export function canonicalBytes(buf) {
  const asText = buf.toString('utf8');
  if (!Buffer.from(asText, 'utf8').equals(buf)) return buf;
  return Buffer.from(asText.replace(/\r\n/g, '\n'), 'utf8');
}

/** sourceDigest(root) → { digest, files, bytes, manifest } — pure, no writes. */
export function sourceDigest(root = REPO_ROOT) {
  const files = identityFiles(root);
  const h = createHash('sha256');
  let bytes = 0;
  const manifest = [];
  for (const rel of files) {
    const canon = canonicalBytes(readFileSync(resolve(root, rel)));
    const per = createHash('sha256').update(canon).digest('hex');
    // The PATH is hashed too: a rename with no content change is a different
    // source, and a manifest of hashes alone cannot tell you so.
    h.update(rel).update('\0').update(per).update('\n');
    bytes += canon.length;
    manifest.push({ rel, sha: per, bytes: canon.length });
  }
  return { digest: h.digest('hex').slice(0, DIGEST_CHARS), files: files.length, bytes, manifest };
}

// ---------------------------------------------------------------------------
// the stamp — ONE HOME for the injection, called by bundle.mjs and serve.mjs
// ---------------------------------------------------------------------------

/** One marker pair, replaced. Shared by both injections so they cannot drift. */
function between(text, start, end, name, line) {
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < 0 || b < a) {
    throw new Error(`${VERSION_MODULE} has lost its ${name} markers — the build anchors on them`);
  }
  if (text.indexOf(start, a + 1) >= 0 || text.indexOf(end, b + 1) >= 0) {
    throw new Error(`${VERSION_MODULE} has more than one ${name} marker pair`);
  }
  return `${text.slice(0, a + start.length)}\n${line}\n${text.slice(b)}`;
}

/**
 * stampSource(text, digest, { ordinal, built, runPath }) → the module source
 * with SOURCE derived, and each optional fact derived when one is supplied.
 *
 * Throws rather than returning the text unchanged: an injector that silently
 * no-ops ships `UNSTAMPED` to a player and nothing says a word.
 *
 * THE OPTIONS ARE OPTIONAL AND THAT IS THE SERVE PATH, NOT A CONVENIENCE.
 * tools/serve.mjs must never bump — a dev server that bumped would burn an
 * ordinal per reload and dirty the tree doing it — so when the working copy has
 * drifted from the recorded digest it passes neither the ordinal nor the date
 * and the page keeps `UNBUMPED` / `UNDATED`. A page with no build number is
 * honest; a page wearing an older build's number is a lie that sorts, and a
 * page wearing an older build's DATE is the same lie with a friendlier face.
 *
 * THE RUN PATH IS NEVER OPTIONAL IN PRACTICE AND IS OPTIONAL IN THE SIGNATURE.
 * Only an injector can know which path it is, so only an injector may pass it —
 * but a caller that forgets leaves `UNPLACED`, which is the true answer for a
 * page nobody injected. A default of either label would be the guess this
 * field exists to replace.
 *
 * NAMED RATHER THAN POSITIONAL: three optional trailing values in a row is how
 * a date lands in an ordinal's slot and ships a plausible wrong string.
 */
export function stampSource(text, digest, { ordinal = null, built = null, runPath = null, edition = null } = {}) {
  let out = between(text, MARKER_START, MARKER_END, 'BUILD_SOURCE', `export const SOURCE = '${digest}';`);
  if (ordinal !== null) {
    out = between(out, ORD_MARKER_START, ORD_MARKER_END, 'BUILD_ORDINAL', `export const ORDINAL = '${ordinal}';`);
  }
  if (built !== null) {
    out = between(out, DATE_MARKER_START, DATE_MARKER_END, 'BUILD_DATE', `export const BUILT = '${built}';`);
  }
  if (runPath !== null) {
    out = between(out, RUN_MARKER_START, RUN_MARKER_END, 'BUILD_RUNPATH', `export const RUN_PATH = '${runPath}';`);
  }
  if (edition !== null) {
    if (!BUNDLE_EDITIONS.includes(edition)) throw new Error(`unknown edition '${edition}' — a bundle is '${EDITION_HIGH}' or '${EDITION_LIGHT}' (its default tier)`);
    out = between(out, EDITION_MARKER_START, EDITION_MARKER_END, 'BUILD_EDITION', `export const EDITION = '${edition}';`);
  }
  return out;
}

/** stampFile(root, digest, opts?) → stamped source of the version module. */
export function stampFile(root, digest, opts = {}) {
  return stampSource(readFileSync(resolve(root, VERSION_MODULE), 'utf8'), digest, opts);
}

// ---------------------------------------------------------------------------
// the ordinal — the half that ORDERS
// ---------------------------------------------------------------------------

/** padOrdinal(618) → '0618'. Fixed width or the string sort is a coin toss. */
export function padOrdinal(n) {
  return String(n).padStart(ORDINAL_PAD, '0');
}

/**
 * A build as a COMPARABLE TUPLE — the release's three components, then the
 * tail, each held as a DIGIT STRING. `0.5.4` + 2 → ['0', '5', '4', '2'].
 * Returns null for anything the scheme cannot order; nothing is invented.
 */
export function versionTuple(releaseString, ordinal) {
  // ONE HOME FOR THE GRAMMAR. This restated two thirds of the release syntax
  // here — split on '.', test each part for digits — and so admitted every
  // ARITY the real grammar forbids. Review on #579 found the hole: a parent
  // recording the release `0.5` produced [0, 5, ordinal], and a valid `0.5.5`
  // child at ordinal 3 came out as [0, 5, 5, 3] > [0, 5, 2] — a RISE assembled
  // by reading the parent's ORDINAL as its candidate number. Row F validates
  // only the CURRENT record, so an invalid intermediate parent is hidden by
  // the next commit and nothing else would ever look at it. releaseSyntaxError
  // owns the grammar; ask it rather than keep a second copy of part of it.
  //
  // NO SUBSTITUTED ZEROES, which is the same rule one layer down. The earlier
  // form coerced a non-numeric component to 0 and said in its own comment that
  // row F refused a malformed release — a guarantee asserted without reading
  // the row, which does not make it. That shipped `0.6.x` through all eight
  // checks: F compared the two release strings and found them equal, and H
  // read the invented `0.6.0.0` as a rise over `0.5.4.4`.
  if (releaseSyntaxError(releaseString) !== null) return null;
  // The tail is subject to the same rule. Row F checks the ordinal on the
  // CURRENT record; the parent's is read straight out of git and checked
  // nowhere, so a record whose tail is not a counting number is unorderable
  // here rather than ranked on whatever `String()` makes of it.
  //
  // SAFE, NOT MERELY INTEGER — and this is the one place a ceiling is the
  // HONEST answer rather than the lazy one. The release arrives as a STRING,
  // so its digits survive to be compared and no bound has to be chosen; the
  // ordinal arrives as a JSON NUMBER, so past 2^53 its digits were destroyed
  // by the parse and there is nothing left to preserve. Refusing to order a
  // value we can no longer read is the same rule as everywhere else here, and
  // `Number.isInteger` was not it: `1e21` passes it, `String()` renders it
  // `'1e+21'`, and compareDigits — which is owed decimal digits — read that
  // 5-character string as SMALLER than a 21-digit one. Review on #579 built
  // the transition that needs: `0.5.0-rc.4` → `0.5.4` folds to the same
  // prefix, so the verdict fell entirely to the tail and a drop from `1e21`
  // to `9e20` was reported as a rise. Nothing but a genuine counting number
  // renders as digits, so the guard is the range and not a second regex.
  if (!Number.isSafeInteger(ordinal) || ordinal < 0) return null;
  // DIGIT STRINGS, NOT NUMBERS. `Number('9007199254740993')` is
  // 9007199254740992: two distinct releases collapsing onto one value, so a
  // BACKWARD move from `0.5.9007199254740993.2` to `0.5.9007199254740992.3`
  // compared EQUAL at the candidate and rose at the tail — reported green
  // (#579 review). The grammar admits a digit string of any length, so the
  // comparison has to hold every length the grammar admits, not the ones that
  // happen to fit in a double. Comparing the digits directly has no ceiling to
  // choose, which is why it is preferred to rejecting large components — for
  // the RELEASE, whose digits arrive intact. The tail is the other case, and
  // the guard above says why it is bounded instead.
  return [...versionPrefix(releaseString).split('.'), String(ordinal)];
}

/**
 * Numeric order of two digit strings, without a numeric type: more digits is
 * larger once leading zeroes are gone, and equal lengths compare lexically.
 */
function compareDigits(a, b) {
  const x = a.replace(/^0+(?=\d)/, '');
  const y = b.replace(/^0+(?=\d)/, '');
  if (x.length !== y.length) return x.length < y.length ? -1 : 1;
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * The release syntax the scheme admits: three numeric components, optionally
 * carrying a pre-release tag. Returns null when it parses, or the reason.
 */
export function releaseSyntaxError(releaseString) {
  if (/^\d+\.\d+\.\d+$/.test(releaseString)) return null;
  // ONLY `rc`, AND THAT IS THE SCHEME RATHER THAN A NARROW REGEX. versionPrefix
  // folds a candidate into the third component, so `0.5.0-rc.4` and a
  // hypothetical `0.5.0-beta.4` would BOTH become `0.5.4` — two distinct
  // pre-release lines colliding on one version. The compressed notation can
  // represent exactly one candidate line, so a second tag is unrepresentable
  // rather than merely unhandled. Admitting `[A-Za-z]+` here let
  // `0.5.0-beta.4` pass row F while versionTuple returned null and row H went
  // UNKNOWN — the two rows disagreeing about the same string (#579 review).
  if (RC_RELEASE.test(releaseString)) return null;
  return `'${releaseString}' is not a release: the scheme admits three numeric components`
    + ` (0.5.4), optionally with an rc candidate tag on the base patch (0.5.0-rc.4). A component that`
    + ` cannot be ordered — or a candidate spelling whose target patch the notation has nowhere to put —`
    + ` leaves nothing downstream able to rank this build.`;
}

/**
 * Component-wise compare of two versionTuple results, or null when the two
 * cannot be placed side by side at all.
 *
 * THE SHORTER SIDE IS NOT PADDED. It was: `(a[i] ?? 0)` filled a missing
 * component with a zero nobody wrote, which is the same substituted zero
 * versionTuple above spent #579 removing — and it is what let an arity-2
 * parent be ranked against an arity-3 child instead of refused. versionTuple
 * admits one shape, so a mismatch means a caller built a tuple some other way;
 * that is unorderable, and unorderable is a null rather than a guess.
 */
export function compareVersions(a, b) {
  if (a.length !== b.length) return null;
  for (let i = 0; i < a.length; i++) {
    const d = compareDigits(a[i], b[i]);
    if (d !== 0) return d;
  }
  return 0;
}

// THE CANDIDATE SPELLING, ONCE. Two copies of this pattern lived here — one in
// versionPrefix and one in releaseSyntaxError — and round 6 of #579 tightened
// only the second, so the tag agreed while the PATCH did not. versionPrefix
// folds a candidate into the third component and has nowhere to put the target
// patch, so `0.5.2-rc.4` and `0.5.1-rc.4` BOTH became `0.5.4`: review built
// `0.5.2-rc.4.9 → 0.5.1-rc.4.10`, which reads as a rise while the release the
// candidate is FOR moves backward. Same collision as the `beta` tag, through
// the other component.
//
// So the notation admits one candidate line per minor, on the base patch. That
// is a real limit, not a narrow regex: the compressed form holds major, minor,
// candidate and build, and a patch-bearing candidate is a fifth fact with no
// slot. A release wanting `0.5.2-rc.1` needs the NOTATION changed first, and
// will be refused rather than silently folded until then.
const CANDIDATE_BASE_PATCH = '0';
const RC_RELEASE = new RegExp(`^(\\d+)\\.(\\d+)\\.${CANDIDATE_BASE_PATCH}-rc\\.(\\d+)$`);

/**
 * The candidate-bearing prefix of a release string: `0.5.0-rc.4` → `0.5.4`.
 *
 * Constantine's scheme puts the CANDIDATE NUMBER in the third component, so the
 * pre-release tag is not decoration on the patch number — it IS the third
 * component, and the patch number a candidate carries (`0.5.0`'s `0`) is the
 * release it is auditioning for rather than anything about this build.
 *
 * A release with no `-rc.N` keeps its own three components, so a shipped
 * `0.5.0` reads `0.5.0.<n>`. THAT SORTS BELOW ITS OWN CANDIDATES and the cost
 * is stated where the code is rather than discovered later: under this scheme a
 * release must be numbered past its last candidate to outsort it. Raised with
 * the owner when the directive was given; his call, recorded here.
 */
export function versionPrefix(releaseString) {
  const m = RC_RELEASE.exec(releaseString);
  if (m) return `${m[1]}.${m[2]}.${m[3]}`;
  return releaseString;
}

/**
 * readOrdinal(root) → { ordinal, digest, built } from its one home. Throws if
 * absent. `built` rides in this file rather than in one of its own for the
 * reason the ordinal does: it is a fact of history that the build computes once
 * and commits, and two files written under one condition are one fact with two
 * homes waiting to disagree.
 */
export function readOrdinal(root = REPO_ROOT) {
  const raw = JSON.parse(readFileSync(resolve(root, ORDINAL_HOME), 'utf8'));
  return {
    ordinal: Number(raw.ordinal), digest: raw.digest ?? null, built: raw.built ?? null,
    // The release the ordinal was counted under. Without it a reset is
    // indistinguishable from a hand-edit that lowered the number, and row H
    // could not tell the two apart.
    release: raw.release ?? null,
  };
}

/** The build date, UTC, as a build writes it. One format, one place. */
export function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/**
 * bumpOrdinal(root) → { ordinal, bumped, digest } — THE BUILD'S ONE WRITE.
 *
 * Rewrites ORDINAL_HOME only when the tree's digest differs from the recorded
 * one. That single condition is what keeps tools/rebuild-matches.mjs green: a
 * rebuild of an unchanged tree finds the digests equal, writes nothing, injects
 * the same number and reproduces the committed bundle byte for byte.
 *
 * THE NEW VALUE IS `recorded + 1`, RESET TO 0 WHEN THE RELEASE STRING MOVES.
 * Constantine, 2026-09-01: the tail "should restart the ordinal to 0.5.4.0 and
 * increment from there". So this counts BUILDS WITHIN A CANDIDATE, and the
 * candidate itself is the third component, read from the release home.
 *
 * IT NO LONGER CONSULTS `rev-list --count`, AND THAT IS A SIMPLIFICATION THE
 * NEW RULE EARNS RATHER THAN A CHECK QUIETLY DROPPED. The old value was
 * `max(recorded + 1, count)`: the count supplied Constantine's original "commit
 * count" ask, and the `max` existed because the count ALONE does not move
 * between two builds of one commit. Under a per-candidate counter the count
 * cannot be the value — it does not reset — so the floor is the whole rule, and
 * `recorded + 1` is that floor with nothing left to raise it above. One
 * consequence, stated: the number no longer approximates the commit count, and
 * nothing should read it as one. The digest still identifies the tree exactly,
 * which is the job the count was never doing.
 *
 * THE RECORDED RELEASE IS WRITTEN IN THE SAME ACT, for the reason the date is:
 * a reset is only legitimate if the release moved, and a reader that cannot see
 * WHICH release the number was counted under cannot tell a reset from a
 * hand-edit that lowered it. Row H asks exactly that question.
 *
 * `opts.force` (version-advance.yml, a push to `test`, owner 2026-11-07) skips the digest-equality
 * early return so the ordinal rises by one although the tree did not change; the rest is unchanged
 * (same release: recorded + 1, no reset). The default never forces.
 */
export function bumpOrdinal(root = REPO_ROOT, opts = {}) {
  const digest = sourceDigest(root).digest;
  const rec = readOrdinal(root);
  // THE DATE IS WRITTEN IN THIS ACT AND NOWHERE ELSE, under the same condition,
  // so it can never name a different build from the ordinal beside it. When the
  // digest has not moved this returns the RECORDED date rather than today's —
  // that is what keeps a rebuild of an unchanged tree byte-identical, and it is
  // also the truth: the artifact was built on the day it was built.
  if (rec.digest === digest && !opts.force) return { ordinal: rec.ordinal, bumped: false, digest, built: rec.built };

  const rel = release(root);
  // A release the recorded number was NOT counted under restarts the count.
  // `rec.release === null` is the pre-scheme file: it has no release to compare,
  // so it is treated as a different one and the counter starts where the
  // directive says a candidate starts.
  const ordinal = rec.release === rel ? rec.ordinal + 1 : 0;
  const built = today();
  writeFileSync(resolve(root, ORDINAL_HOME),
    `${JSON.stringify({
      _: 'DERIVED — written by tools/bundle.mjs, never by a hand. tools/buildversion.mjs owns the rule.',
      release: rel,
      ordinal,
      digest,
      built,
    }, null, 2)}\n`, 'utf8');
  return { ordinal, bumped: true, digest, built, release: rel };
}

/** The release string, read from its one home rather than re-typed. */
export function release(root = REPO_ROOT) {
  const m = /version:\s*'([^']+)'/.exec(readFileSync(resolve(root, RELEASE_HOME), 'utf8'));
  if (!m) throw new Error(`no version found in ${RELEASE_HOME} — the release half has lost its home`);
  return m[1];
}

/**
 * buildVersion(root) → the ORDERING half, composed the one way: `0.4.0.0618`.
 * Numeric throughout, last component sorts — Constantine's rule of 2026-08-16.
 * The recorded ordinal is used as-is; whether it BELONGS to this tree is rows
 * F and G's question, not this function's.
 */
export function buildVersion(root = REPO_ROOT) {
  return `${versionPrefix(release(root))}.${padOrdinal(readOrdinal(root).ordinal)}`;
}

/**
 * stampText(root) → the whole line a player reads: `BUILD 0.4.0.0618 · src …`.
 *
 * A SECOND COMPOSITION OF A STRING src/buildversion.js ALSO COMPOSES, AND IT IS
 * DELIBERATE RATHER THAN OVERLOOKED. The module composes it for the browser;
 * this composes it for tools/buildstamp-shot.mjs, which has to know what to
 * expect on a screen it photographs. The two are not checked against each other
 * by a third party — THEY CHECK EACH OTHER: the shot gate compares this string
 * to the rendered ink and goes red the moment they disagree, which is a
 * stronger binding than a comparison either of them could assert about itself.
 */
export function stampText(root = REPO_ROOT) {
  return `BUILD ${buildVersion(root)} · src ${sourceDigest(root).digest}`;
}

// ---------------------------------------------------------------------------
// the check
// ---------------------------------------------------------------------------

// NOT COMMITTED ON dev SINCE THE LFS BUDGET RAN OUT (2026-09-26). Every row
// that reads it reads the file the last local or CI build wrote; CI builds before
// it runs --check. buildordinal.json is the one derived fact still committed, so
// the rows that compare commits (H) and the digest lookup (--which) read it.
const BUNDLE = 'build/AshenSpire.html';
const BUILD_FIRST = 'build it first: node tools/launch.mjs --build-only (built HTML is not committed; CI builds before this check)';

/** Module ids the committed bundle actually carries: `"src/x.js": function (`. */
function bundledModuleIds(text) {
  const ids = [];
  const re = /"((?:src|tools|tests)\/[^"]+\.js)":\s*function \(/g;
  let m;
  while ((m = re.exec(text)) !== null) ids.push(m[1]);
  return ids;
}

function insideRoots(rel) {
  return INPUT_ROOTS.some((r) => rel === r || rel.startsWith(`${r}/`));
}

/**
 * check(root) → { rows, red, unknown } — each row states its own verdict, and a
 * row that could not be answered resolves to red, never to the softer bucket
 * (SOP 2).
 *
 * THREE STATES, NOT TWO. `ok: true` passes, `ok: false` is red, and `ok: null`
 * is UNKNOWN — a question this tool put itself in a position to ask and cannot
 * answer, because answering it is somebody else's call. Unknown BLOCKS: it is
 * counted into `red` for the exit code and it is never printed as a pass. The
 * bucket exists so that "we know about this and it is open" stops being
 * indistinguishable from "we looked and the tree is clean" — which is the state
 * row B was in, silently, for as long as the About screen has disagreed with
 * the build stamp.
 */
export function check(root = REPO_ROOT) {
  const rows = [];
  const add = (ok, name, detail) => { rows.push({ ok, name, detail }); return ok; };
  const src = (rel) => readFileSync(resolve(root, rel), 'utf8');

  // A — NO DERIVED VALUE IS EVER COMMITTED. Each is derived or it is typed;
  //     there is no third state, and this is where typing one would show up.
  //     ALL FOUR marker pairs are checked, because a scheme with four injected
  //     facts and three guarded ones is a scheme with an unguarded one. (It had
  //     two when the ordinal landed; the sentence was already written for this.)
  let ver = '';
  try { ver = src(VERSION_MODULE); } catch { /* reported below */ }
  if (!ver) {
    add(false, 'A ONE HOME', `${VERSION_MODULE} is missing — there is no home to check`);
  } else {
    const slice = (a, b) => (ver.includes(a) && ver.includes(b)
      ? ver.slice(ver.indexOf(a) + a.length, ver.indexOf(b)) : null);
    const held = [
      { what: 'SOURCE', got: slice(MARKER_START, MARKER_END), want: /^\s*export const SOURCE = 'UNSTAMPED';\s*$/ },
      { what: 'ORDINAL', got: slice(ORD_MARKER_START, ORD_MARKER_END), want: /^\s*export const ORDINAL = 'UNBUMPED';\s*$/ },
      { what: 'BUILT', got: slice(DATE_MARKER_START, DATE_MARKER_END), want: /^\s*export const BUILT = 'UNDATED';\s*$/ },
      { what: 'RUN_PATH', got: slice(RUN_MARKER_START, RUN_MARKER_END), want: /^\s*export const RUN_PATH = 'UNPLACED';\s*$/ },
      { what: 'EDITION', got: slice(EDITION_MARKER_START, EDITION_MARKER_END), want: /^\s*export const EDITION = 'high';\s*$/ },
    ];
    const bad = held.filter((h) => h.got === null || !h.want.test(h.got));
    add(bad.length === 0, 'A ONE HOME',
      bad.length === 0
        ? `${VERSION_MODULE} holds all four placeholders and rests at edition 'high'; the digest, the ordinal, the build date, the run path and the edition are injected, never committed`
        : `${VERSION_MODULE} does not hold a placeholder — a value typed into source is a version ASSERTED, not derived:`
          + bad.map((h) => `\n      ${h.what}: ${h.got === null ? 'its marker pair is missing' : h.got.trim().slice(0, 100)}`).join(''));
  }

  // B — NO SECOND COPY OF THE RELEASE. TWO ARMS, AND THE SECOND EXISTS BECAUSE
  //     THE FIRST ONE TURNS AROUND.
  //
  //     ARM 1 — exact string equality with the release, over the files that
  //     reach the shipped artifact. It is right about the defect's BIRTH (each
  //     of palworld's three drifts began as agreement) and it is the only arm
  //     that can see a copy at an UNNAMED site — a bare literal inside a
  //     template with no identifier attached to it. It is kept for that.
  //
  //     ARM 2 — and here is the finding. Equality is a PROXY for copy-hood, and
  //     Bjorn watched the proxy invert, in a copied tree, both ways:
  //
  //         aiDisclosure version '0.4.0'   agreeing → RED
  //         aiDisclosure version '0.4.x'   drifted  → PASS
  //
  //     Red-at-agreement is correct. GREEN-AT-DRIFT IS THE DEFECT: the row
  //     fired while the copy was still harmless and went quiet the moment the
  //     harm landed — two different numbers rendered to a player on two
  //     different screens, and the instrument built to catch exactly that
  //     reporting clean. Marina's MR-251, which generalises it:
  //
  //       An instrument whose predicate is a proxy will invert wherever the
  //       proxy and the subject diverge — and the moment of divergence is
  //       usually the moment of harm.
  //
  //     So arm 2 does not WIDEN the proxy, it REMOVES it. It looks for a SITE
  //     that declares a version — an identifier or object key ending in
  //     `version`, bound to a string literal — and it never reads the value to
  //     decide. A predicate that does not compare the value cannot invert when
  //     the value drifts. The value is reported, never tested.
  //
  //     WHY A SITE AND NOT A SHAPE, measured before it was written rather than
  //     argued: on this tree the site predicate returns 1 hit and it is the real
  //     defect. The obvious alternative — a version-SHAPED literal, /\d+\.\d+/ —
  //     returns 37, of which 36 are SVG stroke widths in src/ui/assets.js and
  //     `"scale"` values in asset-data/equipment/manifest.json. A predicate with 36
  //     standing false positives gets muted, and a muted check is arm 1's defect
  //     again by another route.
  //
  //     Comments are excluded by BOTH arms, unchanged: SOP 5's words are "prose
  //     mention ≠ copy — but the moment anything ASSERTS IT EQUAL to the source,
  //     it's a consumer". A `//` line asserts nothing. The convention is
  //     bundle.mjs's, not a new one, so there is one idea of what a comment is
  //     in this build.
  //
  //     BOUNDARY, and it is a real hole, not a formality: a copy that has BOTH
  //     drifted AND sits at an unnamed site is invisible to both arms — a bare
  //     `Ashen Spire 0.4.x` inside a template literal with no `version` key on
  //     it. Arm 1 cannot see it (the value differs) and arm 2 cannot see it (no
  //     site declares it). Nothing in this file closes that; it is named here so
  //     the green states its own extent.
  const rel = release(root);
  const copies = [];
  const sites = [];
  let commentHits = 0;
  const isComment = (t) => t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
  for (const f of inputFiles(root)) {
    if (f === RELEASE_HOME) continue;
    if (!/\.(js|css|html|json)$/.test(f)) continue;
    let text = readFileSync(resolve(root, f), 'utf8');
    try { text = catalogVersionScanText(f, text); }
    catch (error) { sites.push({ file: f, line: 1, key: 'encoded catalog', value: error.message }); continue; }
    const schemaVersions = catalogSchemaVersionSpans(f, text);
    // Preserve offsets/newlines and inspect everything beside each approved
    // value, including unknown fields on the same compact catalog line.
    let scan = '', offset = 0;
    for (const span of schemaVersions) {
      scan += text.slice(offset, span.start) + ' '.repeat(span.end - span.start);
      offset = span.end;
    }
    scan += text.slice(offset);
    scan.split('\n').forEach((line, i) => {
      const t = line.trim();
      // arm 1 — the value equals the release
      if (line.includes(`'${rel}'`) || line.includes(`"${rel}"`) || line.includes(`\`${rel}\``)) {
        if (isComment(t)) commentHits += 1;
        else copies.push(`${f}:${i + 1}  ${t.slice(0, 90)}`);
      }
      // arm 2 — a site DECLARES a version; the value is recorded, never tested
      if (isComment(t)) return;
      for (const [n, re] of VERSION_SITES.entries()) {
        // bare-identifier form captures (key, quote, value); quoted-key form
        // captures (quote, key, quote, value) — hence the index shift.
        const [ki, vi] = n === 0 ? [1, 3] : [2, 4];
        for (const m of line.matchAll(re)) {
          if (!/version$/i.test(m[ki]) || isDerived(m[vi]) || isContractColumn(f, m[ki], m[vi])) continue;
          sites.push({ file: f, line: i + 1, key: m[ki], value: m[vi] });
        }
      }
    });
  }

  // A site that is KNOWN AND OPEN is not a clean tree and not a fresh defect.
  // It resolves to unknown, which blocks — never to the softer bucket (SOP 2).
  const open = sites.filter((s) => OPEN_SECOND_SITES.some((o) => o.file === s.file && o.key === s.key));
  const unstated = sites.filter((s) => !open.includes(s));
  const show = (s) => `${s.file}:${s.line}  ${s.key} = '${s.value}'`;

  if (copies.length || unstated.length) {
    add(false, 'B NO SECOND COPY',
      `the release has a second home under ${INPUT_ROOTS.join(', ')}:`
      + (copies.length ? `\n      [arm 1 · the value equals the release '${rel}']\n      ${copies.join('\n      ')}` : '')
      + (unstated.length ? `\n      [arm 2 · a second site declares a version; agreeing or drifted, it is a copy]\n      ${unstated.map(show).join('\n      ')}` : ''));
  } else if (open.length) {
    add(null, 'B NO SECOND COPY',
      `UNKNOWN — ${open.length} second version site, stated and open, not a clean tree and not a fresh defect:`
      + open.map((s) => {
        const o = OPEN_SECOND_SITES.find((x) => x.file === s.file && x.key === s.key);
        return `\n      ${show(s)}   (release home holds '${rel}')\n        raised ${o.raised}: ${o.why}`;
      }).join('')
      + `\n      arm 1 alone reported this tree GREEN — that is the inversion this row was rebuilt for.`);
  } else {
    add(true, 'B NO SECOND COPY',
      `no second home for the release under ${INPUT_ROOTS.join(', ')}: no file re-types '${rel}'`
      + ` outside ${RELEASE_HOME} (arm 1), and no other release-version site is declared (arm 2,`
      + ` which never compares the value to the release, so it does not go quiet when the value drifts).`
      + ` ${commentHits} prose mention${commentHits === 1 ? '' : 's'} in comments, which assert nothing and are not copies.`);
  }

  // C — EVERY CONSUMER DERIVES. Two consumers since 2026-09-05, not three:
  //     the title screen and the startup gate. The run HUD carried the third
  //     until the owner said "remove build and shift everything up for a clean
  //     neat ui", which withdrew the map-and-combat half of the 2026-08-15 ask
  //     this row was built on ("on the main menu, and somewhere in the map and
  //     combat"). tools/buildstamp-shot.mjs records the same reversal.
  //
  //     THE STARTUP GATE REPLACES THE HUD IN THIS ROW rather than the row
  //     shrinking to one consumer. It was always a consumer and was never
  //     named here; naming it now keeps this a chain check with something to
  //     check, and it is the surface a player sees before anything else.
  //
  //     Each consumer must import AND invoke, because requiring both halves
  //     prevents an unused import or a coincidental word in prose from buying
  //     green. That is why the removed HUD delegation (map and combat mounting
  //     the shared owner) is gone from this row too: with no stamp in the HUD
  //     there is nothing for those leaves to delegate.
  const importsAndInvokes = (file, symbol, modulePath) => {
    const text = src(file);
    const escaped = modulePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const imported = new RegExp(`^import\\s*\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s*from\\s*['"]${escaped}['"]\\s*;`, 'm').test(text);
    const invoked = new RegExp(`\\$\\{\\s*${symbol}\\s*\\(`).test(text);
    return imported && invoked;
  };
  const directTitle = importsAndInvokes('src/ui/screens/title.js', 'buildStampHtml', '../components/buildstamp.js');
  const directStartup = importsAndInvokes('src/ui/components/startupGate.js', 'buildStampHtml', './buildstamp.js');
  // THE RUN HUD MUST NOT CARRY ONE, asserted rather than merely unlisted: an
  // unlisted consumer is a consumer nobody checks, and this row's whole subject
  // is which surfaces derive the version.
  const hudStamped = /buildStampHtml/.test(src('src/ui/components/hudmeta.js'));
  const consumerFailures = [
    ...(!directTitle ? ['src/ui/screens/title.js does not derive directly'] : []),
    ...(!directStartup ? ['src/ui/components/startupGate.js does not derive directly'] : []),
    ...(hudStamped ? ['src/ui/components/hudmeta.js stamps the run HUD again'] : []),
  ];
  add(consumerFailures.length === 0, 'C TWO CONSUMERS',
    consumerFailures.length === 0
      ? `title and the startup gate each derive directly; the run HUD carries no stamp`
      : `the named version-consumer chain is broken:\n      ${consumerFailures.join('\n      ')}`);

  // D — THE CONTAINMENT CLAIM. The digest's roots must be a superset of
  //     what the bundler reads, or a real source change can move the build
  //     without moving the string. An art id art-manifest.json lists (a
  //     stylesheet's `url(../assets/…)`) is contained too: since
  //     docs/EXTERNAL-ASSETS-PLAN.md step 13 its bytes are the pinned release's,
  //     and the pin and the manifest (BUILD_IDENTITY_FILES) name every one of
  //     them, so a changed file is a changed manifest is a new digest.
  const outside = [];
  let artIds = new Set();
  try { artIds = new Set(Object.keys(JSON.parse(src(ART_MANIFEST_PATH)).assets || {})); } catch { /* every art url is then reported outside */ }
  const contained = (rel) => insideRoots(rel) || artIds.has(rel);
  const index = src('index.html');
  // The quote that opens an href closes it (an inline data: icon carries the
  // other quote inside it). Only a NON-stylesheet link with a data:/http(s):
  // scheme is skipped: tools/bundle.mjs resolves every stylesheet href as a
  // path, so a stylesheet href is always checked as one, and a protocol-relative
  // `//x` is a path to the bundler (resolve(ROOT, '//etc/x.css') is /etc/x.css).
  const links = [...index.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  for (const tag of links) {
    const hm = /\bhref=(["'])(.+?)\1/i.exec(tag);
    if (!hm) continue;
    const h = hm[2];
    const isStylesheet = /\brel=(["'])\s*stylesheet\s*\1/i.test(tag);
    if (!isStylesheet && /^(data:|https?:)/i.test(h)) continue;
    const r = relative(root, resolve(root, h)).split('\\').join('/');
    if (!insideRoots(r)) outside.push(`index.html → ${h}`);
    else {
      const css = readFileSync(resolve(root, h), 'utf8');
      for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) {
        if (/^(data:|https?:|\/\/)/i.test(m[2])) continue;
        const t = relative(root, resolve(dirname(resolve(root, h)), m[2].split(/[?#]/)[0])).split('\\').join('/');
        if (!contained(t)) outside.push(`${h} → url(${m[2]})`);
      }
    }
  }
  let bundleText = null;
  try { bundleText = src(BUNDLE); } catch { /* reported */ }
  if (bundleText == null) {
    outside.push(`${BUNDLE} is missing — the module list cannot be bound to the sweep; ${BUILD_FIRST}`);
  } else {
    for (const id of bundledModuleIds(bundleText)) {
      if (!insideRoots(id)) outside.push(`${BUNDLE} carries module ${id}`);
      else if (!existsSync(resolve(root, id))) outside.push(`${BUNDLE} carries module ${id}, absent from this tree`);
    }
  }
  add(outside.length === 0, 'D CONTAINMENT',
    outside.length === 0
      ? `every stylesheet, css asset and bundled module resolves inside ${INPUT_ROOTS.join(', ')}, or is an art id art-manifest.json pins`
      : `the build reads outside the digest's roots — the version can miss a real change:\n      ${outside.join('\n      ')}`);

  // E — THE SHIPPED BUNDLE CARRIES THIS SOURCE'S VERSION. Narrower than
  //     rebuild-matches on purpose and it does not replace it: that one is
  //     generative and total, this one is a single literal and costs no build.
  //     Its own value is the SOP 5 question — is the stamp on the box the one
  //     this tree derives — which is exactly the question that drifted three
  //     times in palworld-server-tools.
  if (bundleText == null) {
    add(false, 'E SHIPPED STAMP', `${BUNDLE} is missing — nothing to read a stamp from; ${BUILD_FIRST}`);
  } else {
    const want = sourceDigest(root).digest;
    const found = [...bundleText.matchAll(/const SOURCE = '([^']*)'/g)].map((m) => m[1]);
    // THE RUN PATH IS ASSERTED HERE AND NOWHERE ELSE, and this is the whole
    // falsifier for that field. The label's only job is to tell a screenshot of
    // the bundle apart from a screenshot of the served source tree; the way it
    // fails is that this file stops injecting it and the shipped page quietly
    // says `UNPLACED` — or, worse, says `source tree` because a rename crossed
    // the two constants. The bundle is the artifact that goes out, so the
    // bundle is where the claim is checked.
    const places = [...bundleText.matchAll(/const RUN_PATH = '([^']*)'/g)].map((m) => m[1]);
    const problems = [];
    if (found.length !== 1) problems.push(`${BUNDLE} carries ${found.length} SOURCE literals, expected exactly 1`);
    else if (found[0] !== want) problems.push(`${BUNDLE} carries SOURCE '${found[0]}', this tree derives '${want}' — the shipped stamp is not this source`);
    if (places.length !== 1) problems.push(`${BUNDLE} carries ${places.length} RUN_PATH literals, expected exactly 1`);
    else if (places[0] !== RUN_PATH_BUNDLE) problems.push(`${BUNDLE} says it was drawn by '${places[0]}' — a bundle is a '${RUN_PATH_BUNDLE}', and a page that misnames its own run path sends every bug report to the wrong artifact`);
    const editions = [...bundleText.matchAll(/const EDITION = '([^']*)'/g)].map((m) => m[1]);
    if (editions.length !== 1) problems.push(`${BUNDLE} carries ${editions.length} EDITION literals, expected exactly 1`);
    else if (!BUNDLE_EDITIONS.includes(editions[0])) problems.push(`${BUNDLE} calls itself the '${editions[0]}' edition — the edition is the build's default tier, '${EDITION_HIGH}' or, on dev/test, '${EDITION_LIGHT}'`);
    add(problems.length === 0, 'E SHIPPED STAMP',
      problems.length === 0
        ? `${BUNDLE} carries SOURCE '${want}', which is this tree's digest, names its run path '${RUN_PATH_BUNDLE}' and its edition '${editions[0]}'`
        : problems.join('\n      '));
  }

  // E2 — THE LIGHT SINGLE FILE IS THE SAME SOURCE, AND THE PACKS ARE THERE.
  //      Step 8e retired the mobile file this row used to hold (owner answer
  //      2). Two files still leave one build: the pack-shaped HTML above and
  //      the light single file under download/ (owner answer 3). A single file
  //      rebuilt from an older tree would carry an older digest under the
  //      download's name, and nothing on the site would notice; so it is held
  //      to the same digest, the same run path, and edition 'light'. And the
  //      pack HTML is only the game with the packs it pins beside it, so each
  //      pinned index (and the font sidecar) must be in build/packs/ and hash
  //      to its pin.
  {
    const problems = [];
    let singleText = null;
    try { singleText = src(SINGLE_FILE_BUNDLE); } catch { /* reported */ }
    const want = sourceDigest(root).digest;
    if (singleText == null) {
      problems.push(`${SINGLE_FILE_BUNDLE} is missing — the light single file has not been built (node tools/launch.mjs --build-only)`);
    } else {
      const found = [...singleText.matchAll(/const SOURCE = '([^']*)'/g)].map((m) => m[1]);
      const places = [...singleText.matchAll(/const RUN_PATH = '([^']*)'/g)].map((m) => m[1]);
      const editions = [...singleText.matchAll(/const EDITION = '([^']*)'/g)].map((m) => m[1]);
      if (found.length !== 1) problems.push(`${SINGLE_FILE_BUNDLE} carries ${found.length} SOURCE literals, expected exactly 1`);
      else if (found[0] !== want) problems.push(`${SINGLE_FILE_BUNDLE} carries SOURCE '${found[0]}', this tree derives '${want}' — the light single file is not this source`);
      if (places.length !== 1 || places[0] !== RUN_PATH_BUNDLE) problems.push(`${SINGLE_FILE_BUNDLE} does not name its run path '${RUN_PATH_BUNDLE}' exactly once`);
      if (editions.length !== 1) problems.push(`${SINGLE_FILE_BUNDLE} carries ${editions.length} EDITION literals, expected exactly 1`);
      else if (editions[0] !== EDITION_LIGHT) problems.push(`${SINGLE_FILE_BUNDLE} calls itself the '${editions[0]}' edition — the light single file must say '${EDITION_LIGHT}'`);
    }
    let pinned = 0;
    if (bundleText != null) {
      const m = /const ASSET_PACKS = (\{.*?\});\n/.exec(bundleText);
      let pin = null;
      try { pin = m ? JSON.parse(m[1]) : null; } catch { pin = null; }
      if (!pin || !pin.packs || !Object.keys(pin.packs).length) {
        problems.push(`${BUNDLE} pins no packs — since step 8e it is the pack-shaped game file, and a build with nothing pinned is not one`);
      } else {
        const files = Object.values(pin.packs).map((p) => [p.index, p.sha256]);
        if (pin.fonts) files.push([pin.fonts.file, pin.fonts.sha256]);
        for (const [rel, sha] of files) {
          const abs = resolve(root, 'build', String(rel));
          if (!existsSync(abs)) { problems.push(`${BUNDLE} pins build/${rel}, which is not on disk`); continue; }
          let text = readFileSync(abs, 'utf8');
          // The font sidecar's pin covers the JSON string it hands the loader.
          if (pin.fonts && rel === pin.fonts.file) {
            const sm = /^__ashenFonts\((.*)\);\n$/s.exec(text);
            try { text = sm ? JSON.parse(`[${sm[1]}]`)[1] : null; } catch { text = null; }
          }
          const got = text == null ? null : createHash('sha256').update(text, 'utf8').digest('hex');
          if (got !== sha) problems.push(`build/${rel} does not hash to the pin ${BUNDLE} carries (${String(sha).slice(0, 12)})`);
          else pinned += 1;
        }
      }
    }
    add(problems.length === 0, 'E2 SINGLE FILE AND PACKS',
      problems.length === 0
        ? `${SINGLE_FILE_BUNDLE} carries the same SOURCE '${want}' and names its edition '${EDITION_LIGHT}'; the ${pinned} pack file(s) ${BUNDLE} pins are in build/packs/ and hash to their pins`
        : problems.join('\n      '));
  }


  // ---------------------------------------------------------------------------
  // F, G, H — THE LOCK ON THE ORDINAL, AND THEY ARE NOT OPTIONAL EXTRAS.
  //
  // The ordinal lives outside the digest (INPUT_ROOTS says why: covering it is a
  // fixpoint). That buys the whole scheme and costs one thing: a HAND-EDIT of
  // buildordinal.json moves nothing the digest can see, so the build will not
  // correct it and a wrong build number would ship in silence. These three rows
  // are what stands there instead, and every one of them compares a COMMITTED
  // fact to a COMMITTED fact — no clock, no HEAD, no off-by-one.
  //
  //   F  the number ON THE BOX is the number in the file, and it is well-formed
  //   G  the file's recorded digest is THIS tree's digest — i.e. the number was
  //      computed for the source it is sitting next to
  //   H  the number went UP at every commit that changed the shipped artifact
  //
  // F and G together catch a hand-edit: change the number and F fires; change
  // the number and the recorded digest to match, and G fires because the digest
  // you would have to forge is the tree's, which you cannot type. H is the one
  // that enforces his actual sentence — that a newer build reads higher.

  // F — THE SHIPPED ORDINAL IS THE FILE'S, AND IT IS WELL-FORMED.
  let recorded = null;
  try { recorded = readOrdinal(root); } catch (e) { /* reported */ recorded = e; }
  if (recorded instanceof Error || recorded === null) {
    add(false, 'F ORDINAL ON THE BOX',
      `${ORDINAL_HOME} could not be read — the ordering half has no home: ${recorded ? recorded.message : 'absent'}`);
  } else if (bundleText == null) {
    add(false, 'F ORDINAL ON THE BOX', `${BUNDLE} is missing — nothing to read an ordinal from; ${BUILD_FIRST}`);
  } else {
    const want = padOrdinal(recorded.ordinal);
    const found = [...bundleText.matchAll(/const ORDINAL = '([^']*)'/g)].map((m) => m[1]);
    const problems = [];
    // THE DATE RIDES WITH THE ORDINAL because it is written in the same act,
    // under the same condition, into the same file — so the same hand-edit that
    // F exists to catch reaches it, and it needs no row of its own. A date is
    // the field on the About line a reader will BELIEVE without checking, which
    // is exactly why it gets the same lock as the number nobody reads.
    const dates = [...bundleText.matchAll(/const BUILT = '([^']*)'/g)].map((m) => m[1]);
    const wantDate = recorded.built;
    if (dates.length !== 1) problems.push(`${BUNDLE} carries ${dates.length} BUILT literals, expected exactly 1`);
    else if (wantDate === null) problems.push(`${BUNDLE} carries BUILT '${dates[0]}' and ${ORDINAL_HOME} records no build date — a date on the box with no home behind it`);
    else if (dates[0] !== wantDate) problems.push(`${BUNDLE} carries BUILT '${dates[0]}', ${ORDINAL_HOME} holds '${wantDate}' — the box and the file disagree about the day this was built`);
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(wantDate)) problems.push(`${ORDINAL_HOME} build date '${wantDate}' is not an ISO date — the About line reads it to a player`);
    if (found.length !== 1) problems.push(`${BUNDLE} carries ${found.length} ORDINAL literals, expected exactly 1`);
    else if (found[0] !== want) problems.push(`${BUNDLE} carries ORDINAL '${found[0]}', ${ORDINAL_HOME} holds '${want}' — the box and the file disagree`);
    if (!Number.isInteger(recorded.ordinal) || recorded.ordinal < 0) problems.push(`${ORDINAL_HOME} ordinal is not a non-negative integer: ${JSON.stringify(recorded.ordinal)}`);
    // THE RECORDED RELEASE IS LOCKED HERE TOO, and it has to be: the counter
    // resets when that field moves, so a hand-edit of the release alone would
    // license a reset the tree never earned. F is where a committed fact is
    // compared to a committed fact, and this is one.
    if (recorded.release === null) problems.push(`${ORDINAL_HOME} records no release — the ordinal is a count within a release, and a count with no release named is a number with no subject`);
    else if (recorded.release !== release(root)) problems.push(`${ORDINAL_HOME} counted ordinal ${recorded.ordinal} under release '${recorded.release}', but ${RELEASE_HOME} now says '${release(root)}' — the number belongs to a different candidate`);
    // AND THE RELEASE MUST BE A RELEASE. Agreement is not well-formedness: two
    // homes can hold the same malformed string and this row was satisfied by
    // that alone, which let `0.6.x` reach an ordering comparison (#579 review).
    // This is the row that owns "the number on the box is well-formed" — it
    // already says so of the ordinal and the date — so the release joins them.
    else {
      const bad = releaseSyntaxError(recorded.release);
      if (bad) problems.push(`${ORDINAL_HOME} records release ${bad}`);
    }
    add(problems.length === 0, 'F ORDINAL ON THE BOX',
      problems.length === 0
        ? `${BUNDLE} carries ORDINAL '${want}' and BUILT '${wantDate}', which are ${ORDINAL_HOME}'s, counted under release '${recorded.release}'`
        : problems.join('\n      '));
  }

  // G — THE RECORDED DIGEST IS THIS TREE'S. This is the row that makes a
  //     hand-edit unforgeable: to fake an ordinal you must also produce the
  //     digest of the tree you are sitting in, and that is derived here.
  if (recorded instanceof Error || recorded === null) {
    add(false, 'G ORDINAL BELONGS TO THIS TREE', `${ORDINAL_HOME} could not be read`);
  } else {
    const want = sourceDigest(root).digest;
    const ok = recorded.digest === want;
    add(ok, 'G ORDINAL BELONGS TO THIS TREE',
      ok ? `${ORDINAL_HOME} records digest '${want}', which is this tree's — the ordinal was computed for this source`
        : `${ORDINAL_HOME} records digest ${recorded.digest === null ? 'nothing' : `'${recorded.digest}'`}, this tree derives '${want}'`
          + ` — the ordinal belongs to a different source, so the number on the box is somebody else's.`
          + ` Rebuild (node tools/bundle.mjs) rather than editing the file.`);
  }

  // H — THE ORDINAL WENT UP WHEN THE ARTIFACT CHANGED. His sentence, machine-
  //     readable at last: a newer build reads higher. Committed vs committed,
  //     HEAD against its FIRST PARENT, so a merge is judged the same way the
  //     first-parent line reads it and nothing is off by one.
  //
  //     "THE ARTIFACT CHANGED" IS READ FROM buildordinal.json's DIGEST, not from
  //     a diff of the bundle. The bundle stopped being committed on dev when the
  //     LFS budget ran out, so a bundle diff would read "unchanged" forever and
  //     this row would pass as n/a on every commit. The recorded digest moves in
  //     exactly the act that bumps the ordinal (bumpOrdinal), so a changed digest
  //     IS a new build, and it is the fact a pull request still commits.
  //
  //     THE n/a CASES ARE PASSES AND THEY SAY SO. A root commit has no parent
  //     to compare against, and a parent from before this scheme existed has no
  //     ordinal to compare with. Both are honestly nothing-to-rule-on, and a row
  //     that pretended otherwise would be red on every fresh clone of history.
  // stderr is PIPED, not inherited: on a tree that is not a checkout git prints
  // `fatal: not a git repository`, and a row that already resolves that to
  // UNKNOWN in its own words does not also need git shouting between the rows.
  const g = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // UNREAD IS NOT ABSENT. `null` means the commit's tree has no record — the
  // pre-scheme n/a. A record the tree NAMES but git cannot hand over (its blob
  // missing from a partial, shallow or damaged clone) is a different fact, and
  // it comes back as { unreadable } so the row can say UNKNOWN instead of
  // mistaking it for a parent from before the scheme. So is a record git hands
  // over that is not JSON (a conflict-marked or truncated file): it comes back
  // as { unparsable }, never as null. `--full-tree` makes the path read from
  // the top of the repository, as `<rev>:<path>` does.
  // git's own reason rides along: the first line of `e.message` is only
  // "Command failed: git …"; the `fatal: …` line on stderr says whether the
  // object is missing or the path is wrong.
  const why = (e) => {
    const said = String(e && e.stderr || '').split('\n').map((l) => l.trim()).find(Boolean);
    const head = String(e && e.message || e).split('\n')[0];
    return said ? `${head}: ${said}` : head;
  };
  const at = (rev) => {
    let text;
    try {
      text = g('show', `${rev}:${ORDINAL_HOME}`);
    } catch (shown) {
      let listed;
      try {
        listed = g('ls-tree', '--full-tree', '--name-only', rev, '--', ORDINAL_HOME).trim();
      } catch (e) {
        // THE TREE ITSELF COULD NOT BE LISTED (its tree object missing or
        // damaged). Whether it names the record at all is then unknown, so this
        // is a third fact, kept apart from "named but unreadable" (#1519 review).
        return { uninspected: why(e) };
      }
      return listed ? { unreadable: why(shown) } : null;
    }
    try {
      const raw = JSON.parse(text);
      return { ordinal: Number(raw.ordinal), release: raw.release ?? null, digest: raw.digest ?? null };
    } catch (e) { return { unparsable: String(e && e.message || e).split('\n')[0] }; }
  };
  try {
    const parents = g('rev-list', '--parents', '-n', '1', 'HEAD').trim().split(/\s+/);
    const parent = parents[1] || null;
    if (!parent) {
      add(true, 'H ORDINAL INCREASES', 'HEAD has no parent — nothing to compare an ordinal against (n/a, stated)');
    } else {
      const before = at(parent);
      const now = at('HEAD');
      const blind = [[parent.slice(0, 7), before], ['HEAD', now]].find(([, r]) => r && r.uninspected);
      if (blind) {
        add(null, 'H ORDINAL INCREASES',
          `UNKNOWN — ${blind[0]}'s tree could not be inspected (${blind[1].uninspected}), so whether it records ${ORDINAL_HOME} at all is not known;`
          + ` an unlisted tree is not one without a record, so this is not the pre-scheme n/a;`
          + ` fetch the missing history (git fetch --unshallow, or a full clone) rather than reading this as a pass.`);
        return { rows, red: rows.some((r) => !r.ok), unknown: rows.some((r) => r.ok === null) };
      }
      const unread = [[parent.slice(0, 7), before], ['HEAD', now]].find(([, r]) => r && r.unreadable);
      if (unread) {
        add(null, 'H ORDINAL INCREASES',
          `UNKNOWN — ${unread[0]}'s tree names ${ORDINAL_HOME} but git could not read it (${unread[1].unreadable}).`
          + ` A record git cannot show is not one that is absent, so this is not the pre-scheme n/a;`
          + ` fetch the missing history (git fetch --unshallow, or a full clone) rather than reading this as a pass.`);
        return { rows, red: rows.some((r) => !r.ok), unknown: rows.some((r) => r.ok === null) };
      }
      // A RECORD THAT IS NOT JSON. At the parent, nothing about its build can be
      // established, so it is UNKNOWN — not the pre-scheme n/a it used to pass
      // as. At HEAD it is this change's own record, broken, so it is red.
      if (now && now.unparsable) {
        add(false, 'H ORDINAL INCREASES',
          `HEAD's ${ORDINAL_HOME} is not valid JSON (${now.unparsable}) — a build with no readable number;`
          + ` restore the record and rebuild (node tools/launch.mjs --build-only).`);
        return { rows, red: rows.some((r) => !r.ok), unknown: rows.some((r) => r.ok === null) };
      }
      if (before && before.unparsable) {
        add(null, 'H ORDINAL INCREASES',
          `UNKNOWN — ${parent.slice(0, 7)}'s ${ORDINAL_HOME} is not valid JSON (${before.unparsable}), so the parent's build cannot be read;`
          + ` a record that cannot be parsed is not one that is absent, so this is not the pre-scheme n/a.`
          + ` Merge a base whose record parses rather than reading this as a pass.`);
        return { rows, red: rows.some((r) => !r.ok), unknown: rows.some((r) => r.ok === null) };
      }
      // THE ORDINAL AND RELEASE COUNT TOO, not only the digest. A hand-edit (or a
      // bad hand-merge) of the record that leaves the digest alone used to be
      // caught by row F against the committed bundle; CI now rebuilds from the
      // edited record, so F agrees with it and only this row can see the move.
      const changed = before === null || now === null || before.digest !== now.digest
        || before.ordinal !== now.ordinal || before.release !== now.release;
      const recordOnly = before !== null && now !== null && before.digest === now.digest
        && (before.ordinal !== now.ordinal || before.release !== now.release);
      // THE ONE LICENSED EXCEPTION (owner, 2026-11-07): a push to `test` raises the ordinal by one
      // with the tree unchanged (version-advance.yml, bumpOrdinal force). Same release, parent + N,
      // and a commit in parent..HEAD (HEAD itself, or one a promotion merge brought in, a docs-only
      // commit may sit above the bump) has a `version-advance: ... after test <sha>` subject. Nothing else.
      // A delayed version-advance run may write several bumps before one promotion carries them, so
      // the rise must equal the number of test records in the range (at least one), never more.
      const testRecords = recordOnly && before.release === now.release
        ? g('log', '--format=%s', `${parent}..HEAD`).split('\n').filter((subject) => TEST_RECORD_SUBJECT.test(subject.trim())).length : 0;
      const testBump = testRecords > 0 && now.ordinal === before.ordinal + testRecords;
      if (testBump) {
        add(true, 'H ORDINAL INCREASES',
          `${ORDINAL_HOME} rose ${before.release}.${before.ordinal} → ${now.release}.${now.ordinal} with the digest unchanged, and ${testRecords} version-advance test record(s) sit in ${parent.slice(0, 7)}..HEAD — the licensed build bump`);
      } else if (recordOnly) {
        // NOT A BUILD AT ALL. bumpOrdinal moves the ordinal only when the digest
        // moves, and the release lives inside the digest's roots, so a record
        // whose number changed under an unchanged digest was edited by hand (or
        // merged badly) — up or down, it is red, never ranked (#1332 review).
        add(false, 'H ORDINAL INCREASES',
          `${ORDINAL_HOME} changed its number (${before.release}.${before.ordinal} → ${now.release}.${now.ordinal}) between`
          + ` ${parent.slice(0, 7)} and HEAD with the source digest unchanged ('${now.digest}') — no build writes that;`
          + ` restore the record and rebuild (node tools/launch.mjs --build-only).`);
      } else if (!changed) {
        add(true, 'H ORDINAL INCREASES', `${ORDINAL_HOME} records the same build (digest, ordinal and release) at ${parent.slice(0, 7)} and HEAD — no build shipped, so no ordinal was owed (n/a, stated)`);
      } else if (before === null) {
        add(true, 'H ORDINAL INCREASES', `${parent.slice(0, 7)} has no ${ORDINAL_HOME} — the scheme did not exist at the parent (n/a, stated)`);
      } else if (now === null) {
        add(false, 'H ORDINAL INCREASES', `${parent.slice(0, 7)} records a build in ${ORDINAL_HOME} and HEAD has no readable one — a build with no number`);
      } else if (before.release === null) {
        // THE TWO NUMBERS ARE NOT IN THE SAME SPACE — 2259 was a position in
        // the retired global sequence and 2 is a count within a candidate — so
        // no comparison can be invented here. What CANNOT be concluded from
        // that is that everything is fine.
        //
        // This branch said green, and review on #579 named the hole: a missing
        // field is not proof of provenance. After the migration a branch can
        // drop `release` in one commit and restore it in the next alongside a
        // changed bundle and a LOWER version; at that second commit rows F and
        // G both pass, and a green here would wave the ordering question
        // through entirely. The intermediate commit is red at row F, which is
        // no help when CI reads only the head.
        //
        // So it resolves to UNKNOWN, which blocks. That is this file's own
        // stated rule, ten lines below in the catch: a question we could not
        // put ourselves in a position to ask resolves to unknown, never to a
        // green. A branch based before the migration meets it and merges `dev`
        // to clear it, which is the same thing it needed to do anyway.
        add(null, 'H ORDINAL INCREASES',
          `UNKNOWN — ${parent.slice(0, 7)} records an ordinal with no release beside it, so its era cannot be established:`
          + ` a parent that predates the release-scoped counter and one that had the field removed look identical from here,`
          + ` and only the first is harmless. Merge a base that records its release rather than reading this as a pass.`);
      } else {
        // ONE RULE, ONE PATH — the release moving or not decides the WORDING
        // and nothing else. It used to decide the comparison too: a release
        // change went through the version tuple while a same-release build
        // used a bare `now.ordinal > before.ordinal`, so every guard added to
        // the tuple protected one branch of a row that has one rule. Review on
        // #579 walked in through the unprotected one: a tail advancing from
        // MAX_SAFE_INTEGER to the value it rounds to is `>` its predecessor, so
        // the row said the build ROSE — and `bumpOrdinal` then recomputes that
        // same value forever, wedging the counter, so a defect waved through
        // once turns every later build in the release red.
        //
        // WHAT MUST HOLD IS THAT THE VERSION WENT UP, NOT THAT THE TAIL IS 0.
        // The counter restarts at 0 on a new candidate, so a lower tail is
        // correct there and would be the defect anywhere else — but demanding
        // EXACTLY 0 was wrong in both directions, and review on #574 named
        // both. A candidate that advances after several builds on the branch
        // lands on a non-zero tail and is perfectly ordered (`0.5.5.3` beats
        // `0.5.4.9`), yet the old form called it red. And a candidate moving
        // BACKWARD to a `.0` tail — `0.5.3.0` after `0.5.4.7` — passed, which
        // is the one thing this row exists to refuse. Within one release the
        // whole-version comparison reduces to the tail on its own, because the
        // first three components are equal by construction; it does not need a
        // second form to say so.
        const moved = before.release !== now.release;
        const beforeV = versionTuple(before.release, before.ordinal);
        const nowV = versionTuple(now.release, now.ordinal);
        // ONE NULL CHANNEL, NOT TWO. compareVersions can also decline, so the
        // order is read first and every way of failing to get one lands here.
        // Reading `compareVersions(...) > 0` directly would have turned its
        // null into a plain `false` — a RED asserting the build went backwards,
        // on a pair nothing established an order for.
        const order = beforeV === null || nowV === null ? null : compareVersions(nowV, beforeV);
        if (order === null) {
          // An unorderable version is not a fallen one and not a risen one.
          // This row declines to rank what it cannot read rather than inventing
          // a verdict from substituted zeroes — and it must, because row F
          // reads only the CURRENT record. A parent's release is checked
          // nowhere else, so an unorderable one blocks here or never at all.
          const unreadable = beforeV === null
            ? `${parent.slice(0, 7)} records release '${before.release}' at ordinal ${before.ordinal}`
            : nowV === null
              ? `HEAD records release '${now.release}' at ordinal ${now.ordinal}`
              : `${parent.slice(0, 7)} and HEAD record versions of different shapes`;
          add(null, 'H ORDINAL INCREASES',
            `UNKNOWN — ${unreadable}, which the scheme cannot order: it admits three numeric components (0.5.4),`
            + ` optionally with an rc candidate tag (0.5.0-rc.4), over a counting tail no larger than`
            + ` Number.MAX_SAFE_INTEGER. Row F names the malformation when it is on the CURRENT record;`
            + ` when it is on the parent's, this is the only row that can see it.`);
          return { rows, red: rows.some((r) => !r.ok), unknown: rows.some((r) => r.ok === null) };
        }
        const rose = order > 0;
        const where = moved
          ? `the release moved '${before.release}' → '${now.release}' between ${parent.slice(0, 7)} and HEAD`
          : `the recorded build moved between ${parent.slice(0, 7)} and HEAD within release '${now.release}'`;
        add(rose, 'H ORDINAL INCREASES',
          rose
            ? `${where}, and the version rose ${beforeV.join('.')} → ${nowV.join('.')}`
            : `${where}, and the version went ${beforeV.join('.')} → ${nowV.join('.')}, which does not rise.`
              + (moved
                ? ` A new candidate may restart the tail; it may not move the build backwards.`
                : ` Two different builds that do not sort apart is the whole defect this scheme replaced.`));
      }
    }
  } catch (e) {
    // SOP 2's referent gate: a question we could not put ourselves in a
    // position to ask resolves to unknown, which blocks — never to a green.
    add(null, 'H ORDINAL INCREASES',
      `UNKNOWN — git could not be asked whether the ordinal increased (${e.message}).`
      + ` Outside a git checkout this row has no referent; it is not a pass.`);
  }

  // `!r.ok` catches false AND null on purpose: unknown blocks exactly as red
  // does, and there is no third exit code that means "carry on anyway".
  return { rows, red: rows.some((r) => !r.ok), unknown: rows.some((r) => r.ok === null) };
}

// ---------------------------------------------------------------------------
// --which — digest on a screenshot → the commit that shipped it
// ---------------------------------------------------------------------------

/**
 * whichCommits(digest, root) → ['<short> <subject>', …], newest first.
 *
 * THIS IS THE WHOLE REASON THE VERSION MAY BE A DIGEST INSTEAD OF A REF.
 * src/buildversion.js argues that the stamp must be a fact of the SOURCE and
 * never of the ref, and pays for that with non-orderability, on the promise
 * that you can always ASK THE ARTIFACT: `git log -S'<digest>' -- build/…`.
 * If that command cannot answer, the trade was never paid — the string neither
 * orders nor identifies.
 *
 * IT COULD NOT ANSWER, AND IT FAILED ON THE LIVE BUILD. Measured 2026-08-16 at
 * `dev = a05d071`, whose bundle carries SOURCE `6de9a8b63e`:
 *
 *     git log -S'6de9a8b63e' --oneline -- build/AshenSpire.html   →  (nothing)
 *
 * TWO DEFECTS, one door.
 *
 *   1. MERGES. `git log` does not diff a merge commit at all by default, so the
 *      pickaxe never looks inside one. `6de9a8b63e` entered at `cc5f6dd`, a
 *      merge whose bundle differs from BOTH parents (3b74fd3 and a1a55a5 carry
 *      0 occurrences; cc5f6dd carries 1) — the bundle was re-derived in the
 *      merge act itself, which is this repo's normal way of landing work. So
 *      the tool was blind to exactly the commits that ship builds.
 *      `--diff-merges=first-parent` makes the merge visible.
 *
 *   2. `-S` REPORTS REMOVALS TOO, and the caller's question is not "when did
 *      this string move" but "which commit SHIPPED it". With merges visible,
 *      `--which d20fb1bd4d` returns both `ffdce3c` (added it) and `cc5f6dd`
 *      (replaced it) — one of those two shipped it and the other is the commit
 *      that stopped shipping it. Answering with both is a plausible wrong
 *      answer on a screenshot, which is worse than the silence it replaced.
 *
 * So: PICKAXE TO FIND CANDIDATES, THEN CONFIRM AGAINST THE COMMIT'S OWN BLOB.
 * The pickaxe is a cheap index over 139 bundle-touching commits; the blob read
 * is what makes each line it prints TRUE. A candidate the blob does not confirm
 * is dropped rather than reported.
 *
 * BOUNDARY, and the CLI prints it rather than leaving it here: this searches
 * first-parent history from HEAD. A digest that only ever existed on an
 * unmerged branch is not reachable, and this returns empty rather than
 * pretending the build never existed — the honest answer to "not on this line
 * of history" is not "nowhere".
 */
//
// TWO PATHS SINCE THE BUNDLE LEFT GIT. Up to 2026-09-26 the digest was found in
// the committed bundle; from then on the bundle is built by CI and never
// committed on dev, and the digest is found where the build records it,
// buildordinal.json. A commit that shipped either way is a commit that shipped.
const WHICH_PATHS = Object.freeze([BUNDLE, ORDINAL_HOME]);

export function whichCommits(digest, root = REPO_ROOT) {
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const candidates = git(
    'log', '--diff-merges=first-parent', '--no-patch', '--format=%H',
    '-S', digest, '--', ...WHICH_PATHS,
  ).split('\n').map((s) => s.trim()).filter(Boolean);

  const out = [];
  for (const sha of candidates) {
    // `-a`: .gitattributes marks the bundle `-text` (byte-identity gate), and
    // git would otherwise decline to grep it. Exit 1 = "not in this blob", which
    // is an answer, not a failure — hence the try rather than a status check.
    let present = false;
    try { present = git('grep', '-c', '-a', digest, sha, '--', ...WHICH_PATHS).trim().length > 0; } catch { present = false; }
    if (present) out.push(git('log', '-1', '--format=%h %s', sha).trim());
  }
  return out;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function printCheck(root, label) {
  const { rows, red, unknown } = check(root);
  for (const r of rows) {
    console.log(`  ${r.ok === null ? 'UNK ' : r.ok ? 'PASS' : 'RED '}  [${r.name}] ${r.detail}`);
  }
  console.log('');
  if (!red) console.log(`buildversion: OK — ${rows.length} checks passed`);
  else if (rows.some((r) => r.ok === false)) console.log(`buildversion: RED — ${label}`);
  else {
    console.log(`buildversion: UNKNOWN — ${rows.filter((r) => r.ok === null).length} row(s) name an open question this tool cannot answer.`);
    console.log('  UNKNOWN BLOCKS. It is not a pass and it is not a soft red: the tree is not');
    console.log('  clean, and the decision that would settle it is not this tool\'s to make.');
  }
  return red;
}

function boundary() {
  console.log('');
  console.log('BOUNDARY — what a green here does NOT mean:');
  console.log('  · nothing about INK. This reads source and one literal in the bundle; whether');
  console.log('    the stamp is drawn, or drawn where an eye lands, is tools/buildstamp-shot.mjs.');
  console.log('  · nothing about dist/. verify-shipped check B owns dist == build; one home each.');
  console.log('  · check E is ONE LITERAL, not the artifact. A bundle that agrees on the version');
  console.log('    and differs everywhere else passes it — that is tools/rebuild-matches.mjs,');
  console.log('    which is generative and which this deliberately does not restate.');
  console.log('  · the release NUMBER is not judged here, only its singleness. Choosing it is a');
  console.log('    Tier-2 call (SOP 1); SOP 5 automates the checking, never the choosing.');
  console.log('  · row B sweeps INPUT_ROOTS ONLY, so a second copy of the release living in');
  console.log('    tools/ is invisible to it — tools/launch.mjs carried exactly that for as long');
  console.log('    as the launcher has existed. Widening is not free: swept over tools/*.mjs the');
  console.log('    arm-2 patterns return 6 hits, all false positives, and six of those mute a row.');
  console.log('  · row B has one hole it cannot close: a copy that has BOTH drifted AND sits at');
  console.log('    an unnamed site — a bare `0.4.x` inside a template with no version key on it.');
  console.log('    Arm 1 misses it (value differs), arm 2 misses it (no site declares it).');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2);

  if (args.includes('--which')) {
    const d = args[args.indexOf('--which') + 1];
    if (!d) { console.error('buildversion: --which needs a digest'); process.exit(2); }
    let hits;
    try {
      hits = whichCommits(d);
    } catch (e) {
      console.error(`buildversion: git could not answer — ${e.message}`);
      process.exit(2);
    }
    if (!hits.length) {
      console.log(`buildversion: no commit of ${WHICH_PATHS.join(' or ')} carries '${d}'`);
      console.log(`  searched: every commit whose ${WHICH_PATHS.join(' or ')} differs from its FIRST PARENT, merges included,`);
      console.log(`  then confirmed against that commit's own blob. A digest introduced by a merge is`);
      console.log(`  reachable; one that only ever existed in an unmerged branch is not.`);
      process.exit(1);
    }
    for (const h of hits) console.log(h);
    process.exit(0);
  }

  // Spawned, not imported. The corpus imports check() from this file, and an
  // in-process `await import()` here is an ESM cycle with a top-level await in
  // it — which does not throw, it HANGS. A tool that hangs instead of ruling is
  // the silent bucket wearing a different coat, so the corpus runs as its own
  // program and this passes its exit code through untouched.
  if (args.includes('--selftest')) {
    const r = spawnSync(process.execPath, [resolve(HERE, 'buildversion-selftest.mjs')], { stdio: 'inherit' });
    process.exit(r.status == null ? 2 : r.status);
  }

  if (args.includes('--check')) {
    const red = printCheck(REPO_ROOT, 'the version is not singly-homed and derived (rows above)');
    boundary();
    process.exit(red ? 1 : 0);
  }

  const d = sourceDigest();
  console.log(`buildversion: ${stampText()}`);
  console.log(`  the ORDERING half   ${buildVersion()}   — numeric, last component sorts; a higher one is newer`);
  console.log(`  the IDENTIFYING half ${d.digest}   — over ${d.files} canonical files: ${INPUT_ROOTS.join(' · ')} plus ${BUILD_IDENTITY_FILES.join(' · ')}`);
  console.log(`  which commit shipped it: node tools/buildversion.mjs --which ${d.digest}`);
  process.exit(0);
}
