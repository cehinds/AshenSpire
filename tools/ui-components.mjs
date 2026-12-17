#!/usr/bin/env node
// Reusable UI component contract: stable semantic ids, one shared Map/Combat
// HUD composition, one player/enemy Combatant Frame, and no simulation state
// imported into component modules.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { UI_COMPONENTS } from '../src/ui/models/UiComponentId.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

// A composition names a stable id as the literal attribute, or through the
// ONE home of ids (UI.<camelKey>) when it builds its markup from the kit.
const camel = (id) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const mentionsId = (src, id) => src.includes(`data-component="${id}"`) || src.includes(`UI.${camel(id)}`);

const REQUIRED_IDS = Object.freeze([
  'startup-gate', 'startup-ash-field', 'startup-ash-particle', 'startup-mark',
  'startup-wordmark', 'startup-subtitle', 'startup-divider', 'startup-prompt',
  'title-brand-lockup', 'title-wordmark', 'title-subtitle', 'title-divider',
  'title-menu', 'title-menu-item', 'title-menu-gem', 'title-tagline',
  'title-menu-modal', 'title-modal-close-control', 'title-modal-heading',
  'title-modal-divider', 'title-save-slot-list', 'title-save-slot',
  'title-save-slot-copy', 'title-save-slot-state', 'title-save-slot-delete',
  'title-modal-actions', 'title-modal-back-control', 'title-modal-continue-control',
  'shared-run-hud', 'act-route-strip', 'run-header-strip', 'identity-cluster', 'portrait-badge',
  'character-title', 'cinders-counter', 'build-metadata-trail', 'primary-hud-row',
  'vitals-panel', 'resource-meter', 'quick-access-panel', 'armoury-control',
  'quick-menu-control', 'hud-quick-settings', 'fullscreen-control', 'music-control',
  'crimson-flask-control', 'azure-flask-control',
  'inventory-belt', 'relic-tray', 'potion-tray', 'battlefield-stage',
  'combatant-frame', 'player-combatant-frame', 'enemy-combatant-frame',
  'player-hand-tray', 'combat-action-rail', 'metadata-field', 'panel',
  'component-background', 'action-control', 'hotkey-badge', 'item-tray', 'item-slot',
  'combatant-sprite', 'combatant-nameplate', 'intent-indicator', 'block-badge',
  'health-status-bar', 'poise-status-bar', 'proc-status-bar', 'arcane-exposure-bar',
  'status-effect-tray', 'tooltip', 'damage-feedback', 'guarded-damage-indicator',
  'health-damage-indicator',
  'quick-menu-panel', 'quick-menu-caption', 'quick-menu-row', 'menu-overlay',
  'menu-tab-strip', 'menu-tab', 'menu-panel', 'menu-footer', 'save-game-control',
  'save-quit-control', 'controls-rebind-capture', 'controls-key-rebind-control',
  'armoury-overlay', 'armoury-panel',
  'armoury-header', 'armoury-view-switcher', 'armoury-body', 'armoury-figure',
  'equipment-slot', 'equipment-set-cell', 'armoury-inventory', 'inventory-item-card',
  'inventory-detail-card', 'equipment-comparison', 'armoury-stats-panel',
  'armoury-card-strip', 'armoury-region-header',
  'folding-tray', 'tray-header', 'tray-resize-handle', 'tray-content',
  'character-disclosure', 'class-preview-pane', 'class-resource-grid',
  'class-choice-card', 'view-mode-toggle', 'boolean-setting-toggle',
  'selection-section-face', 'primary-stat-card', 'resource-strip', 'mode-choice',
  'stat-allocation-row', 'shrine-option-card', 'smith-upgrade-modal',
  'smith-candidate-card', 'smith-upgrade-preview',
  'sprite-choice', 'tint-choice', 'sigil-choice',
  'equipment-choice-card', 'relic-choice-card',
]);

// THE TWO CATALOGS NAME THE SAME COMPONENTS (#1230). The Markdown catalog's
// entries are the rows of its "| Component ID |" and "| Stable ID |" tables
// plus every `armoury.*` id in its "| Rendered family |" table; the
// interactive catalog's are the SEMANTIC_COMPONENTS and
// RENDERED_ARMOURY_COMPONENTS records. An id in one and not the other is a
// component one reader can find and the other cannot.
//
// The two FAMILIES are compared separately: the Component/Stable-ID tables
// against SEMANTIC_COMPONENTS, the Rendered-family table against
// RENDERED_ARMOURY_COMPONENTS. An id moved from one family to the other on one
// side only is still listed once per catalog, so one merged set would call
// the catalogs in agreement while each family disagrees.
export function markdownCatalogFamilies(md) {
  const semantic = [];
  const armoury = [];
  let table = null;
  for (const line of md.split('\n')) {
    if (/^\| (?:Component|Stable) ID \|/.test(line)) { table = 'semantic'; continue; }
    if (/^\| Rendered family \|/.test(line)) { table = 'family'; continue; }
    if (!table) continue;
    if (!line.startsWith('|')) { table = null; continue; }
    if (table === 'semantic') {
      const id = line.match(/^\| `([^`]+)` \|/)?.[1];
      if (id) semantic.push(id);
    } else {
      armoury.push(...[...line.matchAll(/`(armoury\.[^`]+)`/g)].map((m) => m[1]));
    }
  }
  return { semantic, armoury };
}

// Record ids are the first string of each array literal, in either quote
// style, between the list's opening line and its closing "\n]".
function htmlListIds(html, name) {
  const start = html.indexOf(`const ${name} = [`);
  if (start < 0) return null;
  const end = html.indexOf('\n]', start);
  const body = html.slice(start, end < 0 ? undefined : end);
  return [...body.matchAll(/^\s*\[(['"])([^'"]+)\1,/gm)].map((m) => m[2]);
}

export function htmlCatalogFamilies(html) {
  return {
    semantic: htmlListIds(html, 'SEMANTIC_COMPONENTS') || [],
    armoury: htmlListIds(html, 'RENDERED_ARMOURY_COMPONENTS') || [],
  };
}

// A one-sided id names its family, so an id moved between families reads as
// "only here in one family, only there in the other" rather than as two
// unrelated strays.
export function catalogDisagreement(md, html) {
  const mdFamilies = markdownCatalogFamilies(md);
  const htmlFamilies = htmlCatalogFamilies(html);
  const markdownOnly = [];
  const htmlOnly = [];
  // Each side that listed no ids for a family, named, so an emptied table
  // reads as "listed no armoury ids" and not only as every id one-sided.
  const emptyFamilies = [];
  for (const family of ['semantic', 'armoury']) {
    const mdIds = new Set(mdFamilies[family]);
    const htmlIds = new Set(htmlFamilies[family]);
    if (!mdIds.size) emptyFamilies.push(`COMPONENT-CATALOG.md listed no ${family} ids`);
    if (!htmlIds.size) emptyFamilies.push(`component-catalog.html listed no ${family} ids`);
    markdownOnly.push(...[...mdIds].filter((id) => !htmlIds.has(id)).map((id) => `${id} [${family}]`));
    htmlOnly.push(...[...htmlIds].filter((id) => !mdIds.has(id)).map((id) => `${id} [${family}]`));
  }
  return { markdownOnly, htmlOnly, empty: emptyFamilies.length > 0, emptyFamilies };
}

// A small CSS reader for C12, so the checks judge what the browser applies and
// not what a line pattern happens to match (Codex, #1316). It strips comments,
// honours quotes and parentheses, descends into @media/@supports/@container
// blocks, and yields each style rule as { selector, decls } where decls lists
// { prop, value } in source order (a last declaration without `;` counts).
// Nested rules (CSS nesting) are judged as `:is(parent) child`.
// BOUNDARY: it reads CSS as text, so it does not model
//   - the cascade: specificity, !important, @layer order and @scope limits
//     (`to (...)`) are ignored; within a rule the last declaration wins, and
//     every rule is judged on its own;
//   - var() substitution: a custom property is never resolved, so a var()
//     value is judged as unreadable (a failing grid, not a skip);
//   - per-property value grammar: an invalid later value, which a browser
//     drops, is read as the effective one.
// It parses styles/kit.css and styles/hud-visibility.css (the player's HUD
// preference hides, the one other sheet that writes the rail's display); it
// does not parse combat.css, ui.css, map.css or any other sheet. A further
// CSS form is fixed here only if the shipped CSS uses it; otherwise this note
// is the answer. Checked against the shipped sheets 2026-09-27: no @layer, no
// @scope, no CSS nesting, and no var() or invalid value in a property C12
// judges, and no escape in any selector. Two guard forms are therefore
// rejected (fail closed), not parsed:
//   - a preference guard written with CSS nesting is rejected; un-nest it;
//   - a hexadecimal escape in a quoted guard value (`'fal\73 e'`) is not
//     decoded, so the guard is rejected; write the value plainly.
function splitTop(text, sep) {
  const out = []; let depth = 0; let quote = null; let cur = ''; let escaped = false;
  for (const ch of text) {
    // A backslash escapes the next character, in or out of a string.
    if (escaped) { cur += ch; escaped = false; continue; }
    if (ch === '\\') { cur += ch; escaped = true; continue; }
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && sep.test(ch)) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

// At-rules whose blocks hold no style rules; every other block at-rule
// (@media, @supports, @container, @layer, @scope, @starting-style, and any
// new one) is descended into, so an unknown grouping rule is judged, not lost.
const NON_STYLE_AT = /^@(?:-webkit-)?(?:keyframes|font-face|property|page|counter-style|font-feature-values|font-palette-values|view-transition)\b/i;

function parseBlock(src, parent, rules, conditional = false, scopeBlock = false) {
  let depth = 0; let quote = null; let text = ''; let openAt = -1; let prelude = '';
  const decls = [];
  const flushDecls = (chunk) => splitTop(chunk, /;/).map((d) => d.trim()).filter(Boolean).forEach((d) => {
    const at = d.indexOf(':');
    if (at > 0) decls.push({ prop: d.slice(0, at).trim().toLowerCase(), value: d.slice(at + 1).replace(/!\s*important\s*$/i, '').trim() });
  });
  for (let j = 0; j < src.length; j++) {
    const ch = src[j];
    if (ch === '\\') { if (depth === 0) text += src.slice(j, j + 2); j++; continue; }
    if (quote) { if (depth === 0) text += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; if (depth === 0) text += ch; continue; }
    if (ch === '{') {
      if (depth++ === 0) {
        // The nested prelude is what follows the last top-level `;`; what
        // precedes it is this block's own declarations (or bare statements).
        const parts = splitTop(text, /;/);
        prelude = parts.pop().trim();
        if (parent !== null) flushDecls(parts.join(';'));
        text = ''; openAt = j + 1;
      }
      continue;
    }
    if (ch === '}' && depth > 0) {
      if (--depth === 0) {
        const body = src.slice(openAt, j);
        if (/^@scope\b/i.test(prelude)) {
          // @scope (root): the root is every inner rule's ancestor, `:scope`
          // inside is the root itself, and declarations written straight in
          // the block apply to the root. A prelude-less nested @scope's root
          // is its parent rule. The limit (`to (…)`) is not modelled.
          const root = scopeRoot(prelude);
          const scope = !root ? parent : parent === null ? root : `:is(${parent}) :is(${root})`;
          parseBlock(body, scope, rules, conditional, scope === null);
        } else if (prelude.startsWith('@')) {
          // A grouping rule applies only under its condition, so its rules
          // (and a nested copy of `parent`) are marked conditional. @layer
          // is an ordering, not a condition.
          if (!NON_STYLE_AT.test(prelude)) parseBlock(body, parent, rules, conditional || !/^@layer\b/i.test(prelude));
        } else if (prelude) {
          const selector = parent === null ? prelude
            : splitTop(prelude, /,/).map((part) => (/&|:scope(?![\w-])/.test(part) ? part.replace(/&|:scope(?![\w-])/g, `:is(${parent})`) : `:is(${parent}) ${part.trim()}`)).join(', ');
          parseBlock(body, selector, rules, conditional);
        }
      }
      continue;
    }
    if (depth === 0) text += ch;
  }
  if (parent !== null && !scopeBlock) {
    flushDecls(text);
    rules.push({ selector: parent, decls, conditional });
  }
  return rules;
}

// The root selector of an `@scope (root) [to (limit)]` prelude, read up to its
// balanced closing paren; null when the prelude names none.
function scopeRoot(prelude) {
  const open = prelude.indexOf('(');
  if (open < 0 || prelude.slice(6, open).trim()) return null;
  let depth = 0;
  for (let i = open; i < prelude.length; i++) {
    if (prelude[i] === '(') depth++;
    if (prelude[i] === ')' && --depth === 0) return prelude.slice(open + 1, i).trim() || null;
  }
  return null;
}

// Comments are dropped only outside strings (and escapes), so `content: "/*"`
// is a string, not the start of a comment that swallows the rules after it.
function stripComments(css) {
  return css.replace(/\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?(?:\*\/|$)/g,
    (m) => (m.startsWith('/*') ? '' : m));
}

export function cssRules(css) {
  return parseBlock(stripComments(css), null, []);
}

// The subject of one selector (no commas): its last top-level compound, so
// `.hud-bottom:has(> .x)` has subject `.hud-bottom` and `.hud-bottom .relic`
// has subject `.relic`; `:is(.hud-bottom)` has subject `.hud-bottom`.
function subjectOf(part) {
  return subjectAlternatives(part).join(' ');
}

// The same subject, kept as its alternatives: each is one compound that a
// single element matches whole, with every :is()/:where()/:matches() argument
// spliced in as its own alternative, so `.a:is(.b, .c)` is `.a.b` and `.a.c`,
// never `.a.b.c`. Used where two simple selectors must sit on one element.
function subjectAlternatives(part) {
  const compounds = splitTop(part.trim(), /[\s>+~]/).filter(Boolean);
  const compound = compounds.at(-1) || '';
  // A pseudo-element (`::before`, or the legacy one-colon four) is its own
  // box, so the compound names no element this check is about.
  if (/::|:(?:before|after|first-line|first-letter)(?![\w-])/i.test(compound.replace(/\([^()]*\)/g, ''))) return [];
  // :is() / :where() / :matches() match the element itself, so each of their
  // arguments contributes ITS OWN subject (recursively): `:is(.a > .b)` has
  // subject `.b`, not `.a .b`. Any other functional pseudo's arguments
  // (:has, :not, :nth-child) are not the subject and are dropped.
  let alts = ['']; let i = 0;
  const append = (text) => { alts = alts.map((alt) => alt + text); };
  while (i < compound.length) {
    const open = compound.indexOf('(', i);
    if (open < 0) { append(compound.slice(i)); break; }
    let depth = 0; let close = open;
    for (; close < compound.length; close++) {
      if (compound[close] === '(') depth++;
      if (compound[close] === ')' && --depth === 0) break;
    }
    const head = compound.slice(i, open);
    const matchesSelf = /:(?:is|where|matches|-webkit-any)$/i.test(head);
    append(head.replace(/:(?:is|where|matches|-webkit-any)$/i, ''));
    if (matchesSelf) {
      const inner = splitTop(compound.slice(open + 1, close), /,/).flatMap(subjectAlternatives);
      alts = alts.flatMap((alt) => inner.map((sub) => alt + sub));
    }
    i = close + 1;
  }
  return alts;
}
const hasClass = (compound, name) => new RegExp(`\\.${name}(?![\\w-])`).test(compound);
// `all` sets every property at once, so it counts as a write to each.
const lastValue = (decls, props) => decls.filter((d) => props.includes(d.prop) || d.prop === 'all').at(-1)?.value;

// Every shared-HUD grid (the base band, the compact and wide map headers, the
// narrow phone band) that sets its areas lays out a `meters` row and puts a
// `rail` row directly beneath it, in the same column, and the base band has
// such a grid. The effective value is the last of grid-template-areas and the
// grid-template / grid shorthands (which reset areas); a value with no quoted
// rows (none, var(), a shorthand without areas) is a failing grid, not a skip.
export function railUnderMeters(css) {
  const tops = cssRules(css)
    .filter((rule) => splitTop(rule.selector, /,/).some((part) => part.includes('.shared-hud') && hasClass(subjectOf(part), 'hud-top')));
  const grids = tops
    .map((rule) => ({ selector: rule.selector, decl: lastValue(rule.decls, ['grid-template-areas', 'grid-template', 'grid']) }))
    .filter((g) => g.decl !== undefined)
    .map((g) => ({ ...g, rows: g.decl.match(/"[^"]*"|'[^']*'/g)?.map((row) => row.slice(1, -1).trim().split(/\s+/)) ?? [] }));
  return grids.some((g) => g.selector === '.shared-hud > .hud-top')
    // A top rule that switches display off grid takes the areas with it.
    && tops.every((rule) => /^(?:inline-grid|(?:(?:block|inline)\s+)?grid|grid\s+(?:block|inline))$/i.test(lastValue(rule.decls, ['display']) ?? 'grid'))
    && grids.every(({ rows }) => validAreas(rows) && rows.some((row) => row.includes('meters'))
      && rows.every((row, i) => !row.includes('meters') || rows[i + 1]?.[row.indexOf('meters')] === 'rail'));
}

// CSS drops a grid-template-areas whose rows differ in width or whose named
// areas are not filled rectangles; such a template places nothing.
function validAreas(rows) {
  if (!rows.length || rows.some((row) => row.length !== rows[0].length)) return false;
  const boxes = new Map();
  rows.forEach((row, y) => row.forEach((name, x) => {
    if (/^\.+$/.test(name)) return;
    const b = boxes.get(name) || { x0: x, x1: x, y0: y, y1: y, n: 0 };
    boxes.set(name, { x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y), n: b.n + 1 });
  }));
  return [...boxes].every(([name, b]) => b.n === (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)
    && rows.slice(b.y0, b.y1 + 1).every((row) => row.slice(b.x0, b.x1 + 1).every((cell) => cell === name)));
}

// The relic rail is in flow: the base `.shared-hud .hud-bottom` rule's
// effective position is static and its effective grid-area is `rail`, and no
// rule whose subject compound carries `.hud-bottom` (the rail itself, in any
// state, layout or media override; not its children) hangs it again with an
// effective absolute or fixed position or moves it out of the `rail` area.
// A rail hide that a player's HUD preference allows (styles/hud-visibility.css):
// the rail holds only relics and potions, so it may be hidden when the
// preferences leave it empty, and only then. The guard must be positive: the
// selector's FIRST compound is `:root` plus attribute selectors alone, so a
// `:root:not([…])`, a `.hud-bottom:not([…])` or an `:is([…], .x)` never counts.
// Both relics and potions off empties the rail; one of them off empties it
// only when the rail's own compound also carries a top-level
// `:not(:has(.hud-<other>))`. Any other preference (vitality, currency,
// position, or a key that does not exist) leaves the rail full.
// The guard is compared as TOKENS, never as text: selectorTokens() reads the
// selector once (identifiers with CSS escapes decoded, strings, `.`/`#`,
// pseudo-classes, functions, delimiters) and keeps whitespace only where it
// is a descendant combinator. So `:not( :has(.hud-relics) )` and
// `[data-hud-show-relics = false]` read as their plain forms, while
// `:has(.hud- potions)` stays `.hud-` then a descendant `potions`.
function selectorTokens(text) {
  const toks = []; let i = 0; let brackets = 0;
  const identChar = (ch) => ch !== undefined && (/[\w-]/.test(ch) || ch >= '\u0080');
  const ident = () => {
    let out = '';
    while (i < text.length && (identChar(text[i]) || text[i] === '\\')) {
      if (text[i] !== '\\') { out += text[i++]; continue; }
      const hex = /^[0-9a-f]{1,6}\s?/i.exec(text.slice(i + 1));
      if (hex) { out += String.fromCodePoint(parseInt(hex[0], 16)); i += 1 + hex[0].length; } else { out += text[i + 1] ?? ''; i += 2; }
    }
    return out;
  };
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) { while (/\s/.test(text[i] ?? '')) i++; if (!brackets) toks.push({ t: 'ws', v: ' ' }); continue; }
    if (ch === '"' || ch === "'") {
      let v = ''; i++;
      while (i < text.length && text[i] !== ch) { if (text[i] === '\\') i++; v += text[i++] ?? ''; }
      i++; toks.push({ t: 'str', v }); continue;
    }
    if (ch === '.' || ch === '#') { i++; toks.push({ t: 'name', v: ch + ident() }); continue; }
    if (ch === ':') {
      i++; const colons = text[i] === ':' ? (i++, '::') : ':';
      const name = colons + ident().toLowerCase();
      if (text[i] === '(') { i++; toks.push({ t: 'fn', v: `${name}(` }); } else toks.push({ t: 'name', v: name });
      continue;
    }
    if (identChar(ch) || ch === '\\') { toks.push({ t: 'ident', v: ident() }); continue; }
    if (ch === '[') brackets++;
    if (ch === ']') brackets--;
    toks.push({ t: 'delim', v: ch }); i++;
  }
  // Whitespace next to a combinator, a comma or a bracket is not a combinator.
  const quiet = (tok, open) => !tok || (tok.t === 'delim' && /[>+~,]/.test(tok.v)) || (open ? tok.t === 'fn' || tok.v === '(' : tok.v === ')');
  return toks.filter((tok, k) => tok.t !== 'ws' || !(quiet(toks[k - 1], true) || quiet(toks[k + 1], false)));
}
const tokenText = (toks) => toks.map((tok) => (tok.t === 'str' ? JSON.stringify(tok.v) : tok.v)).join('');
// Split at top-level combinators: each compound is one token run.
function compoundsOf(toks) {
  const out = [[]]; let depth = 0;
  for (const tok of toks) {
    if (tok.t === 'fn' || tok.v === '(' || tok.v === '[') depth++;
    if (tok.v === ')' || tok.v === ']') depth--;
    if (!depth && (tok.t === 'ws' || (tok.t === 'delim' && /[>+~]/.test(tok.v)))) { out.push([]); continue; }
    out.at(-1).push(tok);
  }
  return out.filter((c) => c.length);
}
// One attribute selector's tokens mean "this preference is off" only as
// name `=` value [flag]: the attribute name in any case, the value quoted or
// bare and compared case-sensitively unless the `i` flag is given. `~=` and
// `|=` also match values that are not exactly `false`, so they never count.
function preferenceOff(body) {
  const [name, eq, value, flag, ...rest] = body;
  if (rest.length || name?.t !== 'ident' || eq?.v !== '=' || !['ident', 'str'].includes(value?.t)) return null;
  if (flag && !(flag.t === 'ident' && /^[is]$/i.test(flag.v))) return null;
  const which = /^data-hud-show-(relics|potions)$/i.exec(name.v)?.[1].toLowerCase();
  const off = flag?.v.toLowerCase() === 'i' ? value.v.toLowerCase() === 'false' : value.v === 'false';
  return which && off ? which : null;
}
function preferenceEmptiesRail(part) {
  const compounds = compoundsOf(selectorTokens(part.trim()));
  const [lead] = compounds;
  if (compounds.length < 2 || lead[0]?.v !== ':root' || lead.length < 2) return false;
  const off = new Set();
  for (let k = 1; k < lead.length;) {
    const close = lead.findIndex((tok, j) => j > k && tok.v === ']');
    if (lead[k].v !== '[' || close < 0) return false;
    off.add(preferenceOff(lead.slice(k + 1, close)));
    k = close + 1;
  }
  if (off.has('relics') && off.has('potions')) return true;
  const other = off.has('relics') ? 'potions' : off.has('potions') ? 'relics' : null;
  return other !== null && topLevel(compounds.at(-1)).includes(`:not(:has(.hud-${other}))`);
}
// The compound's top-level functional calls, each as its canonical text.
function topLevel(compound) {
  const calls = []; let depth = 0; let cur = null;
  for (const tok of compound) {
    if (!depth && tok.t === 'fn') cur = [];
    if (cur) cur.push(tok);
    if (tok.t === 'fn' || tok.v === '(' || tok.v === '[') depth++;
    if (tok.v === ')' || tok.v === ']') depth--;
    if (cur && !depth) { calls.push(tokenText(cur)); cur = null; }
  }
  return calls;
}
export function railInFlow(css) {
  const rules = cssRules(css)
    .filter((rule) => splitTop(rule.selector, /,/).some((part) => hasClass(subjectOf(part), 'hud-bottom')));
  // The base is every unconditional `.shared-hud .hud-bottom` rule, in order;
  // a copy a nested @media emits is conditional and is judged only below.
  const base = rules.filter((rule) => rule.selector === '.shared-hud .hud-bottom' && !rule.conditional).flatMap((rule) => rule.decls);
  return base.length > 0
    && /^static$/i.test(lastValue(base, ['position']) ?? '')
    && lastValue(base, ['grid-area']) === 'rail'
    && !rules.some((rule) => /^(?:absolute|fixed)\b/i.test(lastValue(rule.decls, ['position']) || '')
      // Placement too: a rail rule that sets grid-area keeps it `rail`, and
      // none re-places it by line (grid-row / grid-column and their longhands).
      || (lastValue(rule.decls, ['grid-area']) ?? 'rail') !== 'rail'
      || rule.decls.some((d) => /^grid-(?:row|column)(?:-start|-end)?$/.test(d.prop))
      // Display too: none or contents takes the rail out of the grid. Only a
      // rule whose subject is `:empty` may hide it (a rail with no relics), or
      // one whose HUD preferences leave it empty (preferenceEmptiesRail).
      || (/^(?:none|contents)$/i.test(lastValue(rule.decls, ['display']) ?? '')
        // `:empty` must sit on the rail's own compound alternative: in
        // `:is(.hud-bottom, .x:empty)` it is on `.x`, not on the rail.
        && !splitTop(rule.selector, /,/).every((part) => preferenceEmptiesRail(part) || subjectAlternatives(part)
          .filter((alt) => hasClass(alt, 'hud-bottom')).every((alt) => /:empty(?![\w-])/i.test(alt)))));
}

// Read the two authored render bodies separately: an action replaces and fits
// frames immediately, while a full render defers its one fit until the hand
// and zero-width-reserve toolbar have their final geometry. This is a bounded
// source-shape check, not JavaScript execution or a substitute for native QA.
export function stableCombatStageRendering(source) {
  const stage = [...source.matchAll(/^  function renderCombatantStage\(([^\n]*)\)\s*\{([\s\S]*?)^  \}/gm)];
  const full = [...source.matchAll(/^  function render\(\)\s*\{([\s\S]*?)^  \}/gm)];
  if (stage.length !== 1 || full.length !== 1) return false;
  // Calls mentioned only in comments or quoted strings cannot satisfy C8.
  const code = text => text.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g,
    match => match.replace(/[^\n]/g, ' '));
  const defaults = stage[0][1];
  if (!/\bfit\s*=\s*true\b/.test(defaults) || !/\brefreshTargets\s*=\s*true\b/.test(defaults)) return false;
  const action = code(stage[0][2]), render = code(full[0][1]);
  const once = (text, pattern) => [...text.matchAll(pattern)].length === 1;
  const fit = /battlefieldStage\.refresh\(\);/g, movement = /formationMovement\?\.refresh\(\);/g;
  if (!once(action, /\brenderPlayer\(\);/g) || !once(action, /\brenderEnemies\([^;]*\);/g)
      || !once(action, fit) || !once(action, movement)
      || !/renderPlayer\(\);\s*renderEnemies\(\{\s*refreshTargets\s*\}\);\s*if\s*\(fit\)\s*\{\s*battlefieldStage\.refresh\(\);\s*formationMovement\?\.refresh\(\);\s*\}/.test(action)) return false;
  if (!once(render, /\brenderCombatantStage\(/g) || !once(render, fit) || !once(render, movement) || !once(render, /\bsyncHitChances\(\);/g)
      || !/renderCombatantStage\(\{(?=[^}]*\bfit:\s*false)(?=[^}]*\brefreshTargets:\s*false)[^}]*\}\);\s*renderControls\(\);\s*renderCombatTools\(\);\s*renderHand\(\{\s*refreshHitChances:\s*false\s*\}\);\s*syncHitChances\(\);\s*combatTools\.flushGeometry\(\);\s*battlefieldStage\.refresh\(\);\s*formationMovement\?\.refresh\(\);\s*applyTargetLayer\(\);/.test(render)) return false;
  // Keep the original requirement for actual action-only call sites; neither
  // the declaration nor the deferred full-render call is counted here.
  const callers = code(source.replace(stage[0][0], '').replace(full[0][0], ''));
  return (callers.match(/\brenderCombatantStage\(\);/g) || []).length >= 2;
}

export function receipt() {
  return {
    registry: read('src/ui/models/UiComponentId.js'),
    componentModel: read('src/ui/models/ComponentModel.js'),
    behaviorModel: read('src/ui/models/BehaviorModel.js'),
    hudModels: [
      'HudPrimitiveModels', 'RunHeaderModel', 'VitalsPanelModel',
      'QuickAccessPanelModel', 'InventoryBeltModel', 'HudQuickSettingsModel',
    ].map((name) => read(`src/ui/models/${name}.js`)).join('\n'),
    hudViewModel: read('src/ui/viewModels/RunHudViewModel.js'),
    menuModels: read('src/ui/models/MenuModels.js'),
    armouryModels: read('src/ui/models/ArmouryModels.js'),
    trayModels: read('src/ui/models/TrayModels.js'),
    hud: read('src/ui/components/hudmeta.js'),
    quickSettings: read('src/ui/components/hudQuickSettings.js'),
    menuComponents: read('src/ui/components/menuComponents.js'),
    armouryComponents: read('src/ui/components/armouryComponents.js'),
    trayComponents: read('src/ui/components/trayComponents.js'),
    foldGlyph: read('src/ui/components/foldGlyph.js'),
    traySizeService: read('src/ui/services/TraySizeService.js'),
    armouryUiSource: read('games/ashenspire/content/armouryUi.json'),
    creationCards: read('src/ui/components/creationCards.js'),
    statAllocationCard: read('src/ui/components/statAllocationCard.js'),
    creationBrief: read('src/model/creationBrief.js'),
    customize: read('src/ui/screens/customize.js'),
    rest: read('src/ui/screens/rest.js'),
    restFrame: read('src/ui/components/restFrame.js'),
    configuredRest: read('src/ui/components/gameProfileRest.js'),
    smithSelectionModel: read('src/ui/models/SmithSelectionModel.js'),
    saveSlotSelectionModel: read('src/ui/models/SaveSlotSelectionModel.js'),
    smithUpgradeModal: read('src/ui/components/smithUpgradeModal.js'),
    // The Smith's door stands in the deck editor's desk, which owns the dialog frame and the two ways out.
    upgradeDesk: read('src/ui/components/upgradeDesk.js'),
    catalogMarkdown: read('docs/COMPONENT-CATALOG.md'),
    catalogHtml: read('docs/component-catalog.html'),
    frame: read('src/ui/components/combatantFrame.js'),
    overhead: read('src/ui/components/combatantOverhead.js'),
    health: read('src/ui/components/combatHealth.js'),
    battlefieldStage: read('src/ui/components/battlefieldStage.js'),
    battlefieldStageModel: read('src/ui/models/BattlefieldStageModel.js'),
    spriteScale: read('src/ui/models/CombatViewportSizeModel.js'),
    tooltip: read('src/ui/components/tooltip.js'),
    exposure: read('src/ui/components/arcaneExposure.js'),
    fx: read('src/ui/fx.js'),
    buildstamp: read('src/ui/components/buildstamp.js'),
    startupGate: read('src/ui/components/startupGate.js'),
    startupGateModel: read('src/ui/models/StartupGateModels.js'),
    title: read('src/ui/screens/title.js'),
    saveSlotSelector: read('src/ui/components/saveSlotSelector.js'),
    balance: read('games/ashenspire/content/settings/advanced-ui.json'),
    main: read('src/main.js'),
    displaySettings: read('src/ui/displaySettings.js'),
    runHud: read('src/ui/components/runHud.js'),
    shop: read('src/ui/screens/shop.js'),
    event: read('src/ui/screens/event.js'),
    // validate.js is an orchestrator now; its section validators live in src/model/validate/.
    validate: [read('src/model/validate.js'), ...readdirSync(resolve(ROOT, 'src/model/validate')).sort().map((f) => read(`src/model/validate/${f}`))].join('\n'),
    map: read('src/ui/screens/map.js'),
    combat: read('src/ui/screens/combat.js'),
    // The combat action row's one home since 2026-10-01.
    actionRow: read('src/ui/components/combatActionRow.js'),
    quicknav: read('src/ui/components/quicknav.js'),
    overlay: read('src/ui/components/overlay.js'),
    controls: read('src/ui/screens/controls.js'),
    input: read('src/ui/input.js'),
    equipment: read('src/ui/screens/equipment.js'),
    armouryStatsModel: read('src/ui/models/ArmouryStatsModel.js'),
    armouryInventory: read('src/ui/components/armouryInventory.js'),
    css: read('styles/combat.css'),
    kit: read('styles/kit.css'),
    hudVisibility: read('styles/hud-visibility.css'),
    uiCss: read('styles/ui.css'),
    kitCss: read('styles/kit.css'),
    spec: read('SPEC.md'),
  };
}

export function findings(r) {
  const bad = [];
  const ids = [...r.registry.matchAll(/:\s*'([a-z][a-z0-9-]+)'/g)].map((m) => m[1]);
  const missing = REQUIRED_IDS.filter((id) => !ids.includes(id));
  if (missing.length || new Set(ids).size !== ids.length) {
    bad.push(`C1 registry ids missing/duplicated: ${missing.join(', ') || 'duplicate value'}`);
  }
  const hudExports = [
    'identityClusterHtml', 'cindersCounterHtml', 'buildMetadataTrailHtml',
    'runHeaderStripHtml', 'vitalsPanelHtml', 'quickAccessPanelHtml',
    'primaryHudRowHtml', 'inventoryBeltHtml', 'sharedRunHudHtml',
  ];
  if (hudExports.some((name) => !r.hud.includes(`export function ${name}`))
      || !r.hud.includes('export const hudShellHtml = sharedRunHudHtml;')
      || !/export function hudQuickSettingsHtml/.test(r.quickSettings)
      || !/export function wireHudQuickSettings/.test(r.quickSettings)) {
    bad.push('C2 the shared HUD is no longer composed from exported reusable assets');
  }
  // C3 — ONE COMPOSITION. Combat renders `hudShellHtml(RunHudViewModel({…}))`
  // itself; the map and the three rooms (merchant, Shrine, event) render it
  // through components/runHud.js, which is the same call behind one function.
  // Each consumer is named so a room that grows its own band goes red here.
  const composes = (text) => /import \{ hudShellHtml \}/.test(text)
    && /import \{ RunHudViewModel \}/.test(text)
    && /hudShellHtml\(RunHudViewModel\(\{/.test(text);
  // The required bindings keep their local names because the call checks
  // below consume those names. Other helpers and import ordering are free.
  const importsRunHud = (text) => [...text.matchAll(/import\s*\{([^}]+)\}\s*from\s*(['"])(?:\.\.\/components\/|\.\/)runHud\.js\2/g)]
    .some((match) => {
      const names = new Set(match[1].split(',').map(name => name.trim()));
      return names.has('runHudHtml') && names.has('wireRunHud');
    });
  const viaRunHud = (text) => importsRunHud(text)
    && /\$\{[^`]*runHudHtml\(\{/.test(text) && /wireRunHud\(app, \{/.test(text);
  // The configured shop builds its band from a detached node (`band.innerHTML = runHudHtml({…})`), not a template string.
  const viaRunHudCall = (text) => importsRunHud(text)
    && /runHudHtml\(\{/.test(text) && /wireRunHud\(app, \{/.test(text);
  // Both Rest service policies compose through the same room frame; require
  // the complete chain so a new bare profile screen cannot pass by importing it.
  const viaRestFrame = (text) => /import \{[^}]*\bmountRestFrame\b[^}]*\} from '(?:\.\.\/components\/|\.\/)restFrame\.js'/.test(text)
    && /mountRestFrame\(app, \{/.test(text);
  if (!composes(r.combat) || !composes(r.runHud) || ![r.map, r.restFrame].every(viaRunHud) || !viaRunHudCall(r.shop)
      || ![r.rest, r.configuredRest].every(viaRestFrame)
      || !/runHudHtml\(\{/.test(r.event) || !/wireRunHud\(app, \{/.test(r.event)) {
    bad.push('C3 Map and Combat no longer consume the same shared HUD composition');
  }
  if (!/export function combatantFrame/.test(r.frame)
      // Player and enemy each build a `slots` bag and hand it to the ONE frame
      // component (or its updater on a reused box) — two consumers, no third.
      || (r.combat.match(/: combatantFrame\(slots\);/g) || []).length !== 2
      || /document\.createElement\('div'\);\s*\n\s*box\.className = `combatant/.test(r.combat)) {
    bad.push('C4 player and enemy no longer consume one Combatant Frame component');
  }
  // The Armoury's two catalogue-only art resolvers read no run or combat
  // state: armourMenuAsset (a piece's painted outfit) and, since 7688282ef,
  // armamentIconAsset (a piece's authored inventory-art alias, the ONE home
  // of that alias — inlining it here would be the bypass that commit
  // removed). Each is excused by its exact import line, so any other name
  // imported from either file, or any other model/engine module, is still red.
  const armouryArtImports = [
    "import { armamentIconAsset } from '../../model/equipmentArt.js';",
    "import { armourMenuAsset } from '../../model/paintedOutfitArt.js';",
  ];
  const armouryModelsSansArt = armouryArtImports.reduce((text, line) => text.replace(line, ''), r.armouryModels);
  if (/from ['"](?:\.\.\/)+(?:engine|model)\//.test(r.hud + r.quickSettings + r.frame + r.registry + r.componentModel + r.hudModels + r.hudViewModel + r.menuModels + armouryModelsSansArt + r.menuComponents + r.armouryComponents)
      || /\b(run|combat)\s*=/.test(r.hud + r.quickSettings + r.frame + r.hudModels + r.hudViewModel + r.menuModels + r.armouryModels)) {
    bad.push('C5 reusable component modules crossed the simulation-state boundary');
  }
  // The one-line header is class | Cinders | Act/Floor. Build/seed/source stay
  // off this compact surface, but their presentation-model fields remain for
  // consumers that need them.
  if (/buildStampHtml/.test(r.hud)
      || !/class: 'as-chip hud-class'/.test(r.hud)
      || !/class: 'hud-run-meta as-statstrip trail'/.test(r.hud)
      || !/ChildModel\(model, UI\.metadataField, 'act'\)[\s\S]*ChildModel\(model, UI\.metadataField, 'floor'\)/.test(r.hud)
      || !/metadataFieldModel\('act'[\s\S]*metadataFieldModel\('floor'[\s\S]*metadataFieldModel\('build'[\s\S]*metadataFieldModel\('seed'[\s\S]*metadataFieldModel\('source'/.test(r.hudModels)
      || !/\.as-statstrip, \.as-kitline \{ display: flex; flex-wrap: wrap;/.test(r.kit)
      || /\.hud-run-meta[^{]*\{/.test(r.css + r.uiCss)) {
    bad.push('C6 the run header is not the one-line Class, Cinders, Act/Floor composition');
  }
  // On a phone a trail keeps the HEAD of each compound fact and drops its TAIL,
  // and there are two shapes of fact in it: the build stamp keeps its number and
  // drops its source, and a progress Chip keeps its value and drops the "/ total"
  // — never the value itself, which one blanket `:nth-child(n+2)` did (measured
  // at 390x844: "ACT" and "FLOOR" with no numbers under them).
  if (!/@container game-viewport \(max-width: 640px\) \{[\s\S]*?\.as-statstrip\.trail > \.build-stamp > :nth-child\(n\+2\) \{ display: none; \}/.test(r.kit)
      || !/@container game-viewport \(max-width: 640px\) \{[\s\S]*?\.as-statstrip\.trail > \.as-chip > \.cv > \* \{ display: none; \}/.test(r.kit)
      || !/build-number[\s\S]*build-source/.test(r.buildstamp)) {
    bad.push('C7 metadata does not hide Source then Seed while preserving Build ink');
  }
  if (!/UI\.battlefieldStage/.test(r.combat)
      || !/centerHeightRatio/.test(r.battlefieldStageModel)
      // ONE SIZE RULE FOR THE STAGE (owner, 2026-11-02; replaces the 2026-09-04 shared
      // `base` fit). Every combatant's head-to-feet body is a share of the viewport
      // height times a capped stature (models/CombatViewportSizeModel.js
      // `fitViewportSprites`), whatever the enemy count, hand or HUD band. This
      // asserts the stage calls it and the model keeps the percentage rule, so a
      // return to per-frame or shared-base scaling is red.
      || !(/import \{ fitViewportSprites \} from '\.\.\/models\/CombatViewportSizeModel\.js';/.test(r.battlefieldStage)
        && /fitViewportSprites\(\{ width: fieldRect\.width, actors,/.test(r.battlefieldStage))
      || !/viewportHeight \* bodyHeightFraction\(portraitPhone, config\) \* statureMultiplier\(ratio, config\)/.test(r.spriteScale)
      || !stableCombatStageRendering(r.combat)
      || !/UI\.playerHandTray/.test(r.combat)
      || !/UI\.combatActionRail/.test(r.actionRow) || !/combatActionRowHtml\(/.test(r.combat)
      || !/markUiComponent\(frame, UI\.combatantFrame, role\)/.test(r.frame)
      || !/UI\.combatantSprite/.test(r.frame)
      || !/UI\.combatantNameplate/.test(r.frame)
      || !/UI\.healthStatusBar/.test(r.combat)
      || !/UI\.poiseStatusBar/.test(r.combat)
      || !/UI\.procStatusBar/.test(r.combat)
      || !/UI\.statusEffectTray/.test(r.combat)
      || !/UI\.intentIndicator/.test(r.overhead)
      || !/UI\.blockBadge/.test(r.health) || !/combatHealthRow\(/.test(r.combat)
      || !/UI\.arcaneExposureBar/.test(r.exposure)
      || !/UI\.tooltip/.test(r.tooltip)
      || !/UI\.guardedDamageIndicator/.test(r.fx)
      || !/UI\.healthDamageIndicator/.test(r.fx)) {
    bad.push('C8 combat composition lacks stable Battlefield/Frame/Hand/Action references');
  }
  if (!/UI\.quickMenuPanel/.test(r.menuModels)
      || !/UI\.quickMenuRow/.test(r.menuModels)
      || !/UI\.menuOverlay/.test(r.menuModels)
      || !/UI\.menuTab/.test(r.menuModels)
      || !/UI\.menuPanel/.test(r.menuModels)
      || !/UI\.menuFooter/.test(r.menuModels)
      || !/UI\.saveGameControl/.test(r.menuModels)
      || !/UI\.saveQuitControl/.test(r.menuModels)
      || !/UI\.armouryOverlay/.test(r.armouryModels)
      || !/UI\.armouryPanel/.test(r.armouryModels)
      || !/UI\.equipmentSlot/.test(r.armouryModels)
      || !/UI\.armouryInventory/.test(r.armouryModels)
      || !/UI\.equipmentComparison/.test(r.armouryInventory)) {
    bad.push('C8 menu and Armoury composition lacks stable component references');
  }
  if (!/\n\.player-zone\s*\{[^}]*justify-content:\s*center;/.test(r.css)
      || !/\n\.enemy-row\s*\{[^}]*align-items:\s*center;/.test(r.css)) {
    bad.push('C9 combatants are no longer vertically centered in the Battlefield Stage');
  }
  if (!REQUIRED_IDS.every((id) => r.spec.includes(`\`${id}\``))) {
    bad.push('C10 SPEC no longer codifies every public component id');
  }
  const startupParts = [
    'startup-gate', 'startup-ash-field', 'startup-ash-particle', 'startup-mark',
    'startup-wordmark', 'startup-subtitle', 'startup-divider', 'startup-prompt',
  ];
  const titleParts = [
    'title-brand-lockup', 'title-wordmark', 'title-subtitle', 'title-divider',
    'title-menu', 'title-menu-item', 'title-menu-gem', 'title-tagline',
    'title-menu-modal', 'title-modal-close-control', 'title-modal-heading',
    'title-modal-divider', 'title-save-slot-list', 'title-save-slot',
    'title-save-slot-copy', 'title-save-slot-state', 'title-save-slot-delete',
    'title-modal-actions', 'title-modal-back-control', 'title-modal-continue-control',
  ];
  if (!/export function startupGateModel/.test(r.startupGateModel)
      || !/ComponentModel\(UI\.startupGate/.test(r.startupGateModel)
      || !/export function mountStartupGate/.test(r.startupGate)
      || !/buildStampHtml\('startup'\)/.test(r.startupGate)
      // The gate's lockup is built by the kit's element factory now
      // (src/ui/kit/index.js `el`), which spells the same attribute as
      // `dataset: { component: '<id>' }`; the ash field and the section are
      // still template strings. Either spelling is the one attribute.
      || !startupParts.every((id) => r.startupGate.includes(`data-component="${id}"`) || r.startupGate.includes(`component: '${id}'`)
        || (() => {
          // A constant spelling counts only if the registry still maps it to this exact id.
          const key = id.replace(/-(\w)/g, (_, c) => c.toUpperCase());
          return UI_COMPONENTS[key] === id
            && (r.startupGate.includes(`component: UI.${key}`) || r.startupGate.includes(`data-component="\${UI.${key}}"`));
        })())
      || !titleParts.every((id) => mentionsId(r.title + r.saveSlotSelector, id))
      || ![...startupParts, ...titleParts].every((id) => r.catalogMarkdown.includes(`\`${id}\``)
        && r.catalogHtml.includes(`['${id}'`))
      || /from ['"](?:\.\.\/)+(?:engine|model)\//.test(r.startupGate + r.startupGateModel)) {
    bad.push('C18 startup/title compositions lost a stable subcomponent, immutable gate model, or shared build stamp');
  }
  if (!/"hudPresentation":\s*\{[\s\S]*"componentBackgroundOpacityPct":\s*0,[\s\S]*"metadataFontPx":\s*11,[\s\S]*"beltItemGapPx":\s*2,[\s\S]*"portraitScale":\s*0\.58,[\s\S]*"primaryRowGapPx":\s*4,[\s\S]*"controlGapPx":\s*0,[\s\S]*"resourceRowGapPx":\s*3,[\s\S]*"panelPadPx":\s*0,[\s\S]*"mobilePanelPadPx":\s*0,[\s\S]*"mobileControlGapPx":\s*1,[\s\S]*"mobileOuterPadPx":\s*4,[\s\S]*"mobileRowGapPx":\s*3,[\s\S]*"cindersMaxWidthPct":\s*30,[\s\S]*"metadataMaxWidthPct":\s*30,[\s\S]*"metadataShowTotals":\s*false[\s\S]*\}/.test(r.balance)
      || !/"hudQuickSettings":\s*\{[\s\S]*"places":\s*\[\s*"title",\s*"map",\s*"combat"\s*\],[\s\S]*"edgeGapPx":\s*4,[\s\S]*"stackGapPx":\s*0,[\s\S]*"cardSizePx":\s*40,[\s\S]*"glyphSizePx":\s*28,[\s\S]*"stateDotPx":\s*6,[\s\S]*"activeTintPct":\s*14,[\s\S]*"showCardBackground":\s*true,[\s\S]*"showLabels":\s*false[\s\S]*\}/.test(r.balance)
      || !/\.resbars\[data-surface="main"\]\s*\{[^}]*gap:\s*calc\(var\(--hud-resource-row-gap-px\)\s*\/\s*var\(--ui-zoom, 1\)\);/.test(r.kit)
      || !['--hud-component-background-opacity', '--hud-metadata-font-px', '--hud-belt-item-gap-px', '--hud-portrait-scale', '--hud-primary-row-gap-px', '--hud-control-gap-px', '--hud-resource-row-gap-px', '--hud-panel-pad-px', '--hud-mobile-panel-pad-px', '--hud-mobile-control-gap-px', '--hud-mobile-outer-pad-px', '--hud-mobile-row-gap-px', '--hud-cinders-max-width', '--hud-metadata-max-width', '--hud-quick-edge-gap', '--hud-quick-stack-gap', '--hud-quick-card-size', '--hud-quick-glyph-size', '--hud-quick-state-dot', '--hud-quick-active-tint'].every((name) => r.displaySettings.includes(`'${name}'`))
      || !['componentBackgroundOpacityPct', 'metadataFontPx', 'beltItemGapPx', 'portraitScale', 'primaryRowGapPx', 'controlGapPx', 'resourceRowGapPx', 'panelPadPx', 'mobilePanelPadPx', 'mobileControlGapPx', 'mobileOuterPadPx', 'mobileRowGapPx', 'cindersMaxWidthPct', 'metadataMaxWidthPct', 'metadataShowTotals', 'hudQuickSettings', 'edgeGapPx', 'stackGapPx', 'cardSizePx', 'glyphSizePx', 'stateDotPx', 'activeTintPct', 'showCardBackground', 'showLabels'].every((name) => r.validate.includes(name))) {
    bad.push('C11 HUD presentation defaults are no longer data-owned, projected, and validated');
  }
  // THE RENDERED HUD IS KIT ATOMS: a Band of rows, identity as a StatStrip,
  // receipts as StatChips, a smaller 2 × 2 Quick Access square with protected
  // tap regions, equal Slot faces in the detached under-HUD rail, resources as
  // Meters — and the map alone carries the act route strip.
  if (!/class="topbar combat-hud shared-hud as-band stack/.test(r.hud)
      || !/class: 'hud-identity as-statstrip'/.test(r.hud)
      || !/class: 'as-chip hud-cinders'/.test(r.hud)
      || !/class="hud-control-grid as-cluster stack"/.test(r.hud)
      || !/class="hud-resource-row as-band-row"/.test(r.hud)
      // ASSERT THE DERIVATION, NOT THE SPELLING (#645's lesson, again).
      // These two read `1.8rem` and `0.45rem` until #686 retuned the face to
      // `max(2.8rem, var(--tap-floor))` for the two navigation controls — a
      // deliberate design change that left C12 red on dev, because the check
      // was pinned to a number rather than to what the number has to mean.
      // What C12 is actually for is that Quick Access carries its OWN local
      // scale instead of falling back to the global IconButton, which is
      // exactly what the "restore oversized Quick Access tiles" plant does.
      // Any authored value passes; `var(--iconbtn-size)` does not.
      || !/--hud-quick-tile-size:(?!\s*var\(--iconbtn-size\))[^;]+;/.test(r.kit)
      || !/--hud-quick-tile-gap:(?!\s*var\(--iconbtn-size\))[^;]+;/.test(r.kit)
      || !/\.shared-hud \.hud-control-grid :is\(\.as-iconbtn, \.as-slot\) \{[\s\S]*?width: var\(--hud-quick-tile-size\); height: var\(--hud-quick-tile-size\);/.test(r.kit)
      // THE RELIC RAIL IS INSIDE THE HUD, beneath Vitals (SPEC "Primary and
      // inventory geometry": `inventory-belt` places Relics beneath Vitals).
      // It hung absolutely beneath the band's edge until f8d7d3257 ("Contain
      // the HUD") put it in the band's own grid, so the band grows with it;
      // this clause pinned the hang and left C12 red on dev. What it means
      // now: the rail is in flow in the `rail` area, and the shared grid
      // stacks a rail row directly under the meters row.
      || !railInFlow(`${r.kit}\n${r.hudVisibility ?? ''}`)
      || !railUnderMeters(r.kit)
      // The relic rail is the shared icon tray (components/iconTray.js), the
      // combatant card's status row its reference: the rail wears the tray's
      // classes and the tray sizes every icon from its own plan.
      || !/class="relics hud-relics as-pips icon-tray grow"/.test(r.hud)
      || !/\.icon-tray \.as-pip \{[\s\S]*?width: var\(--icon-tray-size[\s\S]*?height: var\(--icon-tray-size/.test(r.kit)
      || !/iconButton\(\{/.test(r.hud)
      || !/class="as-iconbtn modal-iconbtn hud-quick-setting/.test(r.quickSettings)
      || !/\.as-iconbtn, \.modal-iconbtn, \.modal-close \{[\s\S]*?width: var\(--iconbtn-size\); height: var\(--iconbtn-size\);/.test(r.kit)
      || !/\.as-slot \{[^}]*width: var\(--iconbtn-size\); height: var\(--iconbtn-size\);/.test(r.kit)
      || !/\.as-meter \{/.test(r.kit)
      || /^\s*\.(?:topbar|hud-top|hud-info-row|hud-resource-row|hud-bottom|hud-control-grid|hud-quick-setting)\b[^{]*\{/m.test(r.css)
      // The map titles its route strip with the act's own name. Since the
      // W4b header (#1052) ActTitle also takes the seat's name on a seated
      // climb, so the check pins the call and its first argument and lets the
      // rest of the argument list vary. An authored legacy dungeon mounts the
      // same map with its own title (ed4d7e6c9, `mapAdapter.title`); every
      // generated act still falls through to ActTitle. Both halves are
      // required: dropping the authored title is a defect too (Codex, #1316).
      || !(
        /actRouteStripHtml\(\{\s*title:\s*mapAdapter\?\.title\s*\|\|\s*(?:\(\s*parchment\s*\?\s*parchmentTitle\s*:\s*ActTitle\s*\)|ActTitle)\(run\.actNumber\b[^\n]*?\),\s*graph:\s*map,\s*path:[^\n]*?\bcurrent\s*\}\)/.test(r.map)
        || (/const\s+title\s*=\s*mapAdapter\?\.title\s*\|\|\s*(?:\(\s*parchment\s*\?\s*parchmentTitle\s*:\s*ActTitle\s*\)|ActTitle)\(run\.actNumber\b[^\n]*?\);/.test(r.map)
          && /actRouteStripHtml\(\{\s*title,\s*graph:\s*map,\s*path:[^\n]*?\bcurrent\s*\}\)/.test(r.map))
      )
      || /routeTitle|actRouteStripHtml|act-route-strip/.test(r.combat)) {
    bad.push('C12 rendered HUD no longer consumes the horizontal, transparent, uniformly spaced component tokens');
  }
  if (!/export function ComponentModel/.test(r.componentModel)
      || !/Object\.freeze\(\{[\s\S]*component,[\s\S]*properties:[\s\S]*tokens:[\s\S]*accessibility:[\s\S]*behaviors:[\s\S]*children:/.test(r.componentModel)
      || !/export function behaviorModel/.test(r.behaviorModel)
      || !/export function RunHudViewModel/.test(r.hudViewModel)
      // The composition is four children since 2026-09-05, not five: the
      // fullscreen/music pair left the band ("the full screen and music buttons
      // don't need to be there since we have it in the quick and main menu
      // settings"), so there is no `hudQuickSettingsModel` child to compose.
      // The ORDER of what remains is still pinned, which is what this line is
      // for, and the second clause pins the removal itself so the child cannot
      // reappear without a finding.
      // Since #1084 (WGH0 layers) each child is present only when its layer is
      // on and takes `layers`, and vitals + quick access are composed into the
      // `primary` row first. The rendered order is unchanged — header, the
      // primary row (vitals, then quick access), then the belt — and that order
      // is what is pinned here.
      || !/const primary = \[[\s\S]*vitalsPanelModel\(\)[\s\S]*quickAccessPanelModel\(controls\b[\s\S]*?\];[\s\S]*children: \[[\s\S]*runHeaderModel\([\s\S]*UI\.primaryHudRow, \{ children: primary \}[\s\S]*inventoryBeltModel\(place\b/.test(r.hudViewModel)
      || /hudQuickSettingsModel\(\{ place/.test(r.hudViewModel)
      || !/UI\.componentBackground/.test(r.hudModels)
      || !/\.NET-inspired application and Component Model contract/.test(r.spec)) {
    bad.push('C13 shared HUD no longer follows the immutable MVVM Component Model composition');
  }
  const presentationModels = r.menuModels + r.armouryModels;
  if (!/export function quickMenuPanelModel/.test(r.menuModels)
      || !/export function menuOverlayModel/.test(r.menuModels)
      || !/export function armouryPanelModel/.test(r.armouryModels)
      || !/export function equipmentSlotModel/.test(r.armouryModels)
      || !/export function inventoryItemCardModel/.test(r.armouryModels)
      || !/export function renderQuickMenu/.test(r.menuComponents)
      || !/export function renderMenuOverlay/.test(r.menuComponents)
      || !/export function renderArmouryPanel/.test(r.armouryComponents)
      || !/export function renderEquipmentSlot/.test(r.armouryComponents)
      || !/export function renderEquipmentSetCell/.test(r.armouryComponents)
      || !/export function renderInventoryItemCard/.test(r.armouryComponents)
      || !/quickMenuPanelModel\([\s\S]*renderQuickMenu\(/.test(r.quicknav)
      || !/menuOverlayModel\([\s\S]*renderMenuOverlay\(/.test(r.overlay)
      || !/armouryPanelModel\([\s\S]*renderArmouryPanel\(/.test(r.equipment)
      || !/equipmentSlotModel\([\s\S]*renderEquipmentSlot\(/.test(r.equipment)
      || /\b(document|window)\b|innerHTML|createElement/.test(presentationModels)) {
    bad.push('C14 Menu and Armoury no longer compose immutable models into renderer components');
  }
  if (!/export function trayModel/.test(r.trayModels)
      || !/UI\.trayHeader/.test(r.trayModels)
      || !/UI\.trayResizeHandle/.test(r.trayModels)
      || !/UI\.trayContent/.test(r.trayModels)
      || !/export function renderTray/.test(r.trayComponents)
      || /\btrayModel\s*\(/.test(r.armouryModels)
      || !/const regionModels = regions\.map\([\s\S]*return item;/.test(r.armouryModels)
      || !/renderArmouryPanel\([\s\S]*markUiComponent\(wrap\.querySelector\('\.armoury-inventory'\)/.test(r.armouryComponents)
      // THE EDGE TABLE MOVED, AND THE ASSERTION FOLLOWED IT RATHER THAN BEING
      // DROPPED. What C15 has always guarded is that a tray's mark is EDGE-AWARE
      // and frozen — four edges, each with a closed and an open answer — not
      // which file holds it or which characters it spends. Both changed on
      // 2026-09-02: the table is foldGlyph.js (one home for every disclosure
      // mark in the tree, after a census found four families for one idea) and
      // the ASCII letters `v ^ < >` became the triangle family `▾ ▴ ◂ ▸`. The
      // shape of the guard is identical; a hand that deletes an edge, unfreezes
      // the table, or lets trayComponents.js grow a second one still reds.
      || !/right: Object\.freeze\(\{ closed: '◂', open: '▸' \}\)/.test(r.foldGlyph)
      || !/top: Object\.freeze\(\{ closed: '▾', open: '▴' \}\)/.test(r.foldGlyph)
      || !/bottom: Object\.freeze\(\{ closed: '▴', open: '▾' \}\)/.test(r.foldGlyph)
      || !/left: Object\.freeze\(\{ closed: '▸', open: '◂' \}\)/.test(r.foldGlyph)
      || !/export const TRAY_FOLD_GLYPH = Object\.freeze\(/.test(r.foldGlyph)
      || !/TRAY_FOLD_GLYPH as GLYPHS/.test(r.trayComponents)
      || !/aria-expanded/.test(r.trayComponents)
      || !/aria-controls/.test(r.trayComponents)
      || !/content\.hidden = !tray\.expanded/.test(r.trayComponents)
      || !/if \(tray\.sortable && tray\.expanded\)/.test(r.trayComponents)
      || !/if \(renderContent\) renderContent\(content, contentModel\.children\)/.test(r.trayComponents)
      // 2026-09-04 (the sweep): the Folding Tray is the kit's `.as-tray`
      // (styles/kit.css FOLDING TRAY). Its header is a kit Row — the count is
      // the Row's StatusText, pushed to the trailing edge by the Row's own rule
      // — the side trays carry their margin on the kit frame, and the resize
      // grip's touch surface is the tap floor itself, not a typed 44px.
      || !/\.as-row > \.as-status, \.as-row > \.r-trail \{ margin-left: auto; \}/.test(r.kitCss)
      || !/\.as-tray > \.tray-header \{[^}]*gap: 0\.75rem;/.test(r.kitCss)
      || !/\.as-tray\[data-tray-edge="left"\] \{ margin-block: 0\.6rem; margin-left: 0\.6rem; \}/.test(r.kitCss)
      || !/\.as-tray > \.tray-resize-handle\[data-ui-variant="top"\], \.as-tray > \.tray-resize-handle\[data-ui-variant="bottom"\] \{[^}]*height: var\(--tap-floor\);/.test(r.kitCss)
      || !/pointerdown/.test(r.trayComponents)
      || !/sizeService\.write/.test(r.trayComponents)
      || !/reset\(\)/.test(r.traySizeService)
      || !/return null;/.test(r.traySizeService)
      || !/"defaultHeightRatio": 0\.45/.test(r.armouryUiSource)
      || !/"minimumHeightRatio": 0\.3/.test(r.armouryUiSource)
      || !/"snapRatios": \[0\.3, 0\.4, 0\.5, 0\.6, 0\.7, 0\.8, 0\.9\]/.test(r.armouryUiSource)
      || /meta\.settings\.armouryTrayHeights/.test(r.equipment)
      || !/resetArmouryTraySession/.test(r.equipment)
      // Armoury now uses natural-height native disclosures, not resizable trays.
      || /armoury-(?:hybrid-)?pane-splitter/.test(r.armouryComponents)
      || /\d\s*}?vh`/.test(r.equipment)
      || /\b(document|window)\b|innerHTML|createElement/.test(r.trayModels)) {
    bad.push('C15 shared trays or natural-height Armoury disclosures lost their component contract');
  }
  const creationExports = [
    'primaryStatCard', 'resourceStrip', 'viewModeToggle', 'booleanSettingToggle',
    'classChoiceCard', 'classPreviewPane', 'classResourceGrid', 'selectionSectionFace',
    'modeChoiceButton', 'spriteChoiceButton', 'tintChoiceButton', 'sigilChoiceButton',
    'relicChoiceButton',
  ];
  const creationIds = [
    'character-disclosure', 'class-preview-pane', 'class-resource-grid', 'class-choice-card',
    'view-mode-toggle', 'boolean-setting-toggle', 'selection-section-face', 'primary-stat-card',
    'stat-allocation-row', 'shrine-option-card', 'resource-strip', 'mode-choice',
    'sprite-choice', 'tint-choice', 'sigil-choice',
    'equipment-choice-card', 'relic-choice-card',
  ];
  if (!creationExports.every((name) => r.creationCards.includes(`export function ${name}`))
      || !['primaryStatCard', 'resourceStrip', 'viewModeToggle', 'booleanSettingToggle',
        'classChoiceCard', 'classPreviewPane', 'classResourceGrid', 'selectionSectionFace',
        'modeChoice', 'spriteChoice', 'tintChoice', 'sigilChoice',
        'relicChoiceCard'].every((name) => r.creationCards.includes(`UI.${name}`))
      || !/UI\.characterDisclosure/.test(r.customize)
      || !/UI\.equipmentChoiceCard/.test(r.customize)
      || !/export function attributeCardModels/.test(r.creationBrief)
      // Both of these were pinned to an exact call spelling and went stale the
      // day the call gained an argument and the renderer gained a plural. What
      // C16 is for is that the creation card mounts through the SHARED
      // disclosure with one model, and that the allocation card draws its rows
      // with the SHARED primary-stat renderer — not that either is spelled a
      // particular way. `{ structure: 'details' }` and `primaryStatCards` are
      // both the current spelling; neither changes what is being asserted.
      || !/mountDisclosure\(host, \[model\]/.test(r.creationCards)
      || !/primaryStatCards?\(/.test(r.statAllocationCard)
      || !/UI\.statAllocationRow/.test(r.statAllocationCard)
      || !/UI\.shrineOptionCard/.test(r.rest)
      || !/attributeCardModels\(registries, state\.attributes,/.test(r.customize)
      || !/attributeCardModels\(registries, values,/.test(r.rest)
      || !/attributeCardModels\(registries, run\.attributes/.test(r.armouryStatsModel)
      || !creationIds.every((id) => r.catalogMarkdown.includes(`\`${id}\``)
        && r.catalogHtml.includes(`'${id}'`))) {
    bad.push('C16 Character Creation renderers, stable ids, and both catalogs are no longer synchronized');
  }
  const smithIds = ['smith-upgrade-modal', 'smith-candidate-card', 'smith-upgrade-preview'];
  if (!/export function smithSelectionModel/.test(r.smithSelectionModel)
      || /\b(document|window)\b|innerHTML|createElement/.test(r.smithSelectionModel)
      || !/function groupedAffected\(cards\)/.test(r.smithSelectionModel)
      || !/itemRef,/.test(r.smithSelectionModel)
      || !/currentLevel:\s*candidate\.currentLevel[\s\S]*nextLevel:\s*candidate\.nextLevel[\s\S]*cost:\s*candidate\.cost[\s\S]*stones:\s*candidate\.stones[\s\S]*shortfall:\s*candidate\.shortfall[\s\S]*affordable:\s*candidate\.affordable/.test(r.smithSelectionModel)
      || !/affectedRows:\s*itemKind === 'armament'[\s\S]*groupedAffected\(candidate\.previewCards \|\| candidate\.affectedCards\)[\s\S]*genericAffected\(candidate\)/.test(r.smithSelectionModel)
      || !/canConfirm:\s*Boolean\(selected\?\.affordable && !selected\.needsBlacksmith\)/.test(r.smithSelectionModel)
      || !/export function mountSmithUpgradeModal/.test(r.smithUpgradeModal)
      || !/mountUpgradeDesk\(/.test(r.smithUpgradeModal)
      || !/role: 'dialog'/.test(r.upgradeDesk)
      || !/aria-modal/.test(r.upgradeDesk)
      // The two ways out are kit buttons now (builder form), or literal markup.
      || !/(<button[^>]+smith-back|className: '[^']*smith-back')/.test(r.upgradeDesk)
      || !/(<button[^>]+smith-confirm|className: '[^']*smith-confirm')/.test(r.upgradeDesk)
      || !/attachTooltip\(card/.test(r.smithUpgradeModal)
      || !/card\.dataset\.itemRef = item\.itemRef/.test(r.smithUpgradeModal)
      || !/Tier \$\{item\.currentLevel\} → \$\{item\.nextLevel\}/.test(r.smithUpgradeModal)
      || !/selected\.affectedRows\.map/.test(r.smithUpgradeModal)
      // A tapped row opens its confirmation modal (the control it is armed on is not in the page).
      || !/review\?\.\(\)/.test(r.smithUpgradeModal)
      || !/canCommit: \(\) => Boolean\(currentModel\.properties\.canConfirm\)/.test(r.smithUpgradeModal)
      || !/blockedTitle: `Cannot upgrade \$\{selected\.name\}`/.test(r.smithUpgradeModal)
      || !/onConfirm\(selectedId\)/.test(r.smithUpgradeModal)
      || !/returnFocusElement: smithOption/.test(r.rest)
      || !/const smith = smithingPlan\(registries, run\)/.test(r.rest)
      // #522: the Shrine hands the model its multi-use mode, and the model —
      // never the modal — derives every stay/leave sentence from it.
      || !/smithSelectionModel\(registries, smithingPlan\(registries, run\), selectedItemRef, \{ multiUse, repeatUpgrades: true, autoSelect: false \}\)/.test(r.rest)
      || !/mountSmithUpgradeModal\(app, model\(\)/.test(r.rest)
      || !/commitSmithing\(registries, run, itemRef\)/.test(r.rest)
      || !smithIds.every((id) => r.catalogMarkdown.includes(`\`${id}\``)
        && r.catalogHtml.includes(`'${id}'`))) {
    bad.push('C19 Smith selection no longer uses its model-driven list/confirmation modal contract');
  }
  if (!/export function saveSlotSelectionModel/.test(r.saveSlotSelectionModel)
      || /\b(document|window)\b|innerHTML|createElement/.test(r.saveSlotSelectionModel)
      || !/ComponentModel\(UI\.titleSaveSlotList/.test(r.saveSlotSelectionModel)
      || !/ComponentModel\(UI\.titleSaveSlot,/.test(r.saveSlotSelectionModel)
      || !/ComponentModel\(UI\.titleModalContinueControl/.test(r.saveSlotSelectionModel)
      || !/command: 'select-save-slot'/.test(r.saveSlotSelectionModel)
      || !/command: kind === 'new' \|\| !selected\.hasSave \? 'create-in-save-slot' : 'load-save-slot'/.test(r.saveSlotSelectionModel)
      || !/import \{ saveSlotSelectionModel \}/.test(r.title)
      || !/const selectionModel = \(kind = modal\) => saveSlotSelectionModel\(currentSlots, \{ kind, selectedSlot \}\)/.test(r.title)
      || !/openNewReview\(selectionModel\(\)\.properties\.actionSlot\)/.test(r.title)) {
    bad.push('C20 title save slots no longer derive selected styling and the primary command target from one immutable model');
  }
  const controlsIds = ['controls-rebind-capture', 'controls-key-rebind-control'];
  if (!/export const REBIND_CAPTURE_SERVICE_ID = 'rebind-capture-service'/.test(r.input)
      || !/ev\.stopImmediatePropagation\(\);[\s\S]*if \(k === 'Escape'\)/.test(r.input)
      || !/capture\.onCancel\?\.\(\)/.test(r.input)
      || !/UI\.controlsRebindCapture/.test(r.controls)
      || !/UI\.controlsKeyRebindControl/.test(r.controls)
      || !/captureNextKey\(onCaptured, \{ onCancel \}\),\s*shouldRestoreFocus: true/.test(r.controls)
      || !/const finishCapture = \(btn, rebindKind\) => \{\s*reset\(btn, idleLabelOf\(btn\)\);[\s\S]*?if \(rebindKind\.shouldRestoreFocus\) btn\.focus/.test(r.controls)
      || !/\}, \(\) => finishCapture\(btn, rebindKind\)\);/.test(r.controls)
      || !controlsIds.every((id) => r.catalogMarkdown.includes(`\`${id}\``)
        && r.catalogHtml.includes(`['${id}'`))) {
    bad.push('C21 Controls rebind capture lost its stable ids or armed-Escape ownership contract');
  }
  const split = catalogDisagreement(r.catalogMarkdown, r.catalogHtml);
  if (split.empty || split.markdownOnly.length || split.htmlOnly.length) {
    bad.push(`C22 the two component catalogs disagree — ${split.emptyFamilies.map((line) => `${line}; `).join('')}only in COMPONENT-CATALOG.md: ${split.markdownOnly.join(', ') || 'none'}; only in component-catalog.html: ${split.htmlOnly.join(', ') || 'none'}`);
  }
  return bad;
}

function selftest() {
  const clean = receipt();
  const plants = [
    ['remove Vitals id', 'C1 ', (r) => ({ ...r, registry: r.registry.replace("vitalsPanel: 'vitals-panel',", '') })],
    ['remove Vitals export', 'C2 ', (r) => ({ ...r, hud: r.hud.replace('export function vitalsPanelHtml', 'function vitalsPanelHtml') })],
    ['give Map a second HUD', 'C3 ', (r) => ({ ...r, map: r.map.replace('${runHudHtml({', '${(() => "")({') })],
    ['give the merchant its own band', 'C3 ', (r) => ({ ...r, shop: r.shop.replaceAll('wireRunHud(app, {', 'wireMerchantBand(app, {') })],
    ['detach Rest from the shared room frame', 'C3 ', (r) => ({ ...r, rest: r.rest.replace('mountRestFrame(app, {', 'mountBareRest(app, {') })],
    ['detach configured Rest from the shared room frame', 'C3 ', (r) => ({ ...r, configuredRest: r.configuredRest.replace('mountRestFrame(app, {', 'mountBareRest(app, {') })],
    ['give the shared Rest frame its own HUD', 'C3 ', (r) => ({ ...r, restFrame: r.restFrame.replace('wireRunHud(app, {', 'wireRestBand(app, {') })],
    ['detach the run HUD from the shared shell', 'C3 ', (r) => ({ ...r, runHud: r.runHud.replace('hudShellHtml(RunHudViewModel({', 'ownShell({') })],
    ['duplicate enemy frame', 'C4 ', (r) => ({ ...r, combat: r.combat.replace("const box = record ? record.box : combatantFrame(slots);", "const box = document.createElement('div');\n      box.className = `combatant enemy`;\n      void slots;") })],
    ['import model into component', 'C5 ', (r) => ({ ...r, hud: `${r.hud}\nimport { resourceBarPlan } from '../../model/resources.js';\n` })],
    ['import run state into the Armoury models beside their art resolvers', 'C5 ', (r) => ({ ...r, armouryModels: `import { resourceBarPlan } from '../../model/resources.js';\n${r.armouryModels}` })],
    ['remove Floor from the header trail', 'C6 ', (r) => ({ ...r, hud: r.hud.replace("ChildModel(model, UI.metadataField, 'floor')", "ChildModel(model, UI.metadataField, 'seed')") })],
    // Substitutes the declaration whatever its authored value, so this plant
    // site cannot drift out from under the corpus the way the check above did.
    ['restore oversized Quick Access tiles', 'C12 ', (r) => ({ ...r, kit: r.kit.replace(/--hud-quick-tile-size:[^;]+;/, '--hud-quick-tile-size: var(--iconbtn-size);') })],
    ['hang the relic rail beneath the HUD again', 'C12 ', (r) => ({ ...r, kit: r.kit.replace(/(\.shared-hud \.hud-bottom \{[^}]*)position: static;/, '$1position: absolute;') })],
    ['drop the rail row from under the meters', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('"meters actions" "rail actions" "route route"', '"meters actions" "route route"') })],
    ['put the phone band\'s rail beside the meters', 'C12 ', (r) => ({ ...r, kit: r.kit.replace(/(\[data-layout='narrow'\] \.shared-hud > \.hud-top \{[^}]*)"meters actions" "rail actions"/, '$1"meters rail" "actions actions"') })],
    // Review of #1316: the in-flow rule reads the LAST position declaration
    // and every rule on the rail, so a later override is still red.
    ['re-hang the relic rail later in its own rule', 'C12 ', (r) => ({ ...r, kit: r.kit.replace(/(\.shared-hud \.hud-bottom \{[^}]*)\}/, '$1  position: absolute;\n}') })],
    ['re-hang the relic rail from a later layout rule', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n:root[data-layout='narrow'] .shared-hud .hud-bottom { position: absolute; top: 100%; }\n` })],
    // Codex, #1316: an override grid that drops `meters` is judged, not skipped.
    ['drop the meters row from a map-header override', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('"info actions" "meters actions" "rail actions";', '"info actions" "rail actions";') })],
    ['single-quote a map-header grid that drops meters', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('"info actions" "meters actions" "rail actions";', "'info actions' 'rail actions';") })],
    ['drop the authored dungeon title from the map route strip', 'C12 ', (r) => ({ ...r, map: r.map.replace('const title = mapAdapter?.title || (parchment ? parchmentTitle : ActTitle)(', 'const title = (parchment ? parchmentTitle : ActTitle)(') })],
    ['end a map-header grid on an unparseable grid-template-areas', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('"info actions" "meters actions" "rail actions";', '"info actions" "meters actions" "rail actions";\n  grid-template-areas: none;') })],
    ['hang the rail again from a class-qualified .hud-bottom state', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud .hud-bottom.expanded { position: absolute; }\n` })],
    ['hang the rail from a :has() state on .hud-bottom', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud .hud-bottom:has(> .icon-tray.expanded) { position: absolute; }\n` })],
    ['drop meters in a semicolon-less final declaration', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud[data-x] > .hud-top { grid-template-areas: "info actions" "rail actions" }\n` })],
    ['drop meters through the grid-template shorthand', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud[data-x] > .hud-top { grid-template: "info actions" auto "rail actions" auto / 1fr auto; }\n` })],
    ['drop meters inside an @media override', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n@media (max-width: 1px) { .shared-hud[data-x] > .hud-top { grid-template-areas: "info actions" "rail actions"; } }\n` })],
    ['hang the rail inside @scope', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n@scope (.shared-hud) { .shared-hud .hud-bottom { position: absolute; } }\n` })],
    ['hang the rail inside @starting-style', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n@starting-style { .shared-hud .hud-bottom { position: absolute; } }\n` })],
    ['hang the rail through :is()', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud :is(.hud-bottom) { position: absolute; }\n` })],
    ['hang the rail from a nested & rule', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud .hud-bottom { &.expanded { position: absolute; } }\n` })],
    ['repeat grid-template-areas without meters after the good one', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('"info actions" "meters actions" "rail actions";', '"info actions" "meters actions" "rail actions";\n  grid-template-areas: "info actions" "rail actions";') })],
    ['title the map route strip with anything but the act', 'C12 ', (r) => ({ ...r, map: r.map.replace('(parchment ? parchmentTitle : ActTitle)(', 'String(') })],
    ['make phone metadata follow host width instead of the game viewport', 'C7 ', (r) => ({ ...r, kit: r.kit.replaceAll('@container game-viewport (max-width: 640px)', '@media (max-width: 640px)') })],
    ['remove Source priority', 'C7 ', (r) => ({ ...r, kit: r.kit.replace('.as-statstrip.trail > .build-stamp > :nth-child(n+2) { display: none; }', '.as-statstrip.trail > .build-stamp > :nth-child(n+1) { display: none; }') })],
    // The other half of the same rung: a phone that drops the chip's VALUE
    // instead of its total is the defect the photograph caught.
    ['the phone trail drops each fact value instead of its tail', 'C7 ', (r) => ({ ...r, kit: r.kit.replace('.as-statstrip.trail > .as-chip > .cv > * { display: none; }', '.as-statstrip.trail > .as-chip > :nth-child(n+2) { display: none; }') })],
    ['remove Hand reference', 'C8 ', (r) => ({ ...r, combat: r.combat.replace('UI.playerHandTray', "'anonymous-hand'") })],
    ['remove rendered player frames', 'C8 ', (r) => ({ ...r, combat: r.combat.replace(/    renderPlayer\(\);(?=\s*renderEnemies\()/, '') })],
    ['duplicate the deferred full-board fit', 'C8 ', (r) => ({ ...r, combat: r.combat.replace('    combatTools.flushGeometry();\n    battlefieldStage.refresh();', '    combatTools.flushGeometry();\n    battlefieldStage.refresh();\n    battlefieldStage.refresh();') })],
    ['measure full-board tools before the authored hand', 'C8 ', (r) => ({ ...r, combat: r.combat.replace(/(    renderHand\([^;]*\);)([\s\S]*?)    combatTools\.flushGeometry\(\);/, (_all, hand, between) => '    combatTools.flushGeometry();\n' + hand + between) })],
    ['bottom-align enemies', 'C9 ', (r) => ({ ...r, css: r.css.replace('align-items: center; justify-content: space-evenly;', 'align-items: flex-end; justify-content: space-evenly;') })],
    ['remove public id from spec', 'C10 ', (r) => ({ ...r, spec: r.spec.replace('`potion-tray`', 'Potion tray') })],
    ['change transparent default', 'C11 ', (r) => ({ ...r, balance: r.balance.replace('"componentBackgroundOpacityPct": 0', '"componentBackgroundOpacityPct": 25') })],
    ['drop meters from a scoped HUD grid', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n@scope (.shared-hud) { .hud-top { grid-template-areas: "info actions" "rail actions"; } }\n` })],
    ['hang the rail from a @media nested in its base rule', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('position: static; grid-area: rail; min-width: 0; width: 100%;', 'position: static; grid-area: rail; min-width: 0; width: 100%;\n  @media (width < 1px) { position: absolute; }') })],
    ['hang the rail from declarations straight in a nested @scope', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('position: static; grid-area: rail; min-width: 0; width: 100%;', 'position: static; grid-area: rail; min-width: 0; width: 100%;\n  @scope { position: absolute; }') })],
    ['move the rail off its grid area in a media override', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n@media (width < 1px) { .shared-hud .hud-bottom { grid-area: auto; } }\n` })],
    ['give a HUD top grid unequal rows', 'C12 ', (r) => ({ ...r, kit: r.kit.replace('"info actions" "meters actions" "rail actions";', '"info info" "meters actions" "rail actions" "route";') })],
    ['switch a HUD top layout off grid', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud[data-x] > .hud-top { display: flex; }\n` })],
    ['hide the rail behind an :empty on another :is() argument', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud :is(.hud-bottom, .x:empty) { display: none; }\n` })],
    ['hide an expanded rail with display: none', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud .hud-bottom.expanded { display: none; }\n` })],
    ['hide a rail rule behind a string holding an escaped quote', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.a::before { content: "\\""; }\n.shared-hud .hud-bottom.x { position: absolute; }\n` })],
    ['hide a rail rule between comment markers inside strings', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.a::before { content: "/*"; }\n.shared-hud .hud-bottom.x { position: absolute; }\n.b::before { content: "*/"; }\n` })],
    ['hide the rail behind a negated HUD preference', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n:root:not([data-hud-show-relics='false']) .hud-bottom { display: none !important; }\n` })],
    ['hide the rail behind an optional HUD preference', 'C12 ', (r) => ({ ...r, hudVisibility: `${r.hudVisibility}\n.shared-hud .hud-bottom:is([data-hud-show-relics='false'], .expanded) { display: none; }\n` })],
    ['hide the whole rail when only potions are off', 'C12 ', (r) => ({ ...r, hudVisibility: `${r.hudVisibility}\n:root[data-hud-show-potions='false'] .hud-bottom { display: none !important; }\n` })],
    ['hang the rail from the HUD preference sheet', 'C12 ', (r) => ({ ...r, hudVisibility: `${r.hudVisibility}\n:root[data-hud-show-relics='false'] .shared-hud .hud-bottom { position: absolute; }\n` })],
    ['reset an expanded rail with all: unset', 'C12 ', (r) => ({ ...r, kit: `${r.kit}\n.shared-hud .hud-bottom.expanded { all: unset; }\n` })],
    ['draw a fourth button weight for the HUD', 'C12 ', (r) => ({ ...r, hud: r.hud.replace(/iconButton\(\{/g, 'button({') })],
    ['make HUD ViewModel mutable', 'C13 ', (r) => ({ ...r, componentModel: r.componentModel.replace(/return Object\.freeze\(\{\r?\n\s*component,/, 'return ({\n    component,') })],
    ['flatten Menu model into Quick Nav', 'C14 ', (r) => ({ ...r, menuModels: r.menuModels.replace('export function quickMenuPanelModel', 'function quickMenuPanelModel') })],
    ['remove class resource renderer', 'C16 ', (r) => ({ ...r, creationCards: r.creationCards.replace('export function classResourceGrid', 'function classResourceGrid') })],
    ['detach startup from its component model', 'C18 ', (r) => ({ ...r, startupGateModel: r.startupGateModel.replace('export function startupGateModel', 'function startupGateModel') })],
    ['remove Smith Back control', 'C19 ', (r) => ({ ...r, upgradeDesk: r.upgradeDesk.replace('smith-back', 'smith-return') })],
    ['detach title from save-slot selection model', 'C20 ', (r) => ({ ...r, title: r.title.replace('import { saveSlotSelectionModel }', 'import { detachedSaveSlotSelectionModel }') })],
    ['let armed Escape reach the overlay', 'C21 ', (r) => ({ ...r, input: r.input.replace('ev.stopImmediatePropagation();\n    const capture = keyCapture;', 'ev.stopPropagation();\n    const capture = keyCapture;') })],
    ['list a component in the Markdown catalog only', 'C22 ', (r) => ({ ...r, catalogMarkdown: r.catalogMarkdown.replace('| `startup-gate` |', '| `markdown-only-component` | x | x | x | x |\n| `startup-gate` |') })],
    ['list a component in the interactive catalog only', 'C22 ', (r) => ({ ...r, catalogHtml: r.catalogHtml.replace("const SEMANTIC_COMPONENTS = [", "const SEMANTIC_COMPONENTS = [\n ['html-only-component','x','x','primitive','x','x','panel'],") })],
    ['list an armoury asset id in the interactive catalog only', 'C22 ', (r) => ({ ...r, catalogHtml: r.catalogHtml.replace('const RENDERED_ARMOURY_COMPONENTS = [', 'const RENDERED_ARMOURY_COMPONENTS = [\n ["armoury.htmlOnlyAsset",".x","x","x","x"],') })],
    // Moves, not additions: each id is still listed once in each catalog, so
    // only a per-family comparison sees them.
    ['move an armoury asset id into a Markdown Component-ID table', 'C22 ', (r) => ({ ...r, catalogMarkdown: r.catalogMarkdown.replace(', `armoury.disclosure` |', ' |').replace('| `startup-gate` |', '| `armoury.disclosure` | x | x | x | x |\n| `startup-gate` |') })],
    ['move an armoury record into SEMANTIC_COMPONENTS', 'C22 ', (r) => { const rec = ` ["armoury.shell",".armoury[data-composition='character-equipment']","Armoury shell and view routing","responsive shared shell","armouryPanel"],\n`; return { ...r, catalogHtml: r.catalogHtml.replace(rec, '').replace('const SEMANTIC_COMPONENTS = [\n', `const SEMANTIC_COMPONENTS = [\n${rec}`) }; }],
  ];
  let failures = 0;
  const cleanBad = findings(clean);
  if (cleanBad.length) { failures++; console.error(`FAIL clean source: ${cleanBad.join('; ')}`); }
  else console.log('PASS clean source: 22/22 reusable component contracts hold');
  for (const [name, code, mutate] of plants) {
    const got = findings(mutate(clean));
    const hit = got.find((line) => line.startsWith(code));
    if (hit) console.log(`RED  ${name}: ${hit}`);
    else { failures++; console.error(`MISS ${name}: ${got.join('; ') || 'no finding'}`); }
  }
  if (failures) process.exitCode = 1;
  else console.log(`ui-components --selftest: OK — ${plants.length}/${plants.length} plants observed red`);
  // The one line tests/run-node.mjs quotes (rung 94).
  console.log(`RESULT: ${failures ? `${failures} of ${plants.length + 1} selftest check(s) failed.` : `${plants.length}/${plants.length} known-bad plants observed red and the clean source holds.`}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (!isMain) { /* imported by a test: run nothing */ }
else if (process.argv.includes('--selftest')) selftest();
else {
  const bad = findings(receipt());
  bad.forEach((line) => console.error(`FAIL ${line}`));
  if (bad.length) process.exitCode = 1;
  else console.log('ui-components: OK — 22/22 reusable component contracts hold');
  // The one line tests/run-node.mjs quotes (rung 95).
  console.log(`RESULT: ${bad.length ? `${bad.length} reusable component contract(s) broken.` : '22/22 reusable component contracts hold.'}`);
}
