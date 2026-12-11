#!/usr/bin/env node
// Focused contract for #189. CHANGELOG.md is authored; the generated browser
// module must be an exact structured projection of it. Normal mode checks the
// projection and the real About disclosure. --selftest plants malformed and
// duplicated receipts. --write performs the mechanical projection only.
// --check-order runs the ordering rules alone, with no browser (tests.yml), and
// --check-order --selftest runs only that corpus.

import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { serve } from './serve.mjs';
import { catalogJSONExpression } from './catalog-json.mjs';
// THE ORDERING RULE HAS ONE HOME, AND IT IS NOT HERE. See stampKey below.
import { catalogVersionScanText, versionTuple, compareVersions } from './buildversion.mjs';
// The landing rule and the event's pull request number, from the modules that own them.
import { pullFromEnv } from './receipts.mjs';
import { landedSince } from './build-stamp.mjs';

const SCRIPT = fileURLToPath(import.meta.url);
const SCRIPT_ROOT = resolve(dirname(SCRIPT), '..');
const rootAt = process.argv.indexOf('--root');
const ROOT = resolve(rootAt >= 0 && process.argv[rootAt + 1] ? process.argv[rootAt + 1] : SCRIPT_ROOT);
const OWNER = resolve(ROOT, 'CHANGELOG.md');
const GENERATED = resolve(ROOT, 'src/content/changelog.generated.js');
const BUILD = resolve(ROOT, 'build/AshenSpire.html');
const REPO = 'https://github.com/cehinds/AshenSpire';
// Events that run on a branch tip rather than a pull request: --pending auto walks what landed.
const BRANCH_EVENTS = Object.freeze(['push', 'workflow_dispatch']);
const PHONE = Object.freeze({ tag: 'phone-390x844', width: 390, height: 844, mobile: true });
const DESKTOP = Object.freeze({ tag: 'desktop-1200x730', width: 1200, height: 730, mobile: false });

// The prose has ONE home — CHANGELOG.md — and TWO readers: GitHub, which renders
// Markdown, and Settings → About, which escapes every character as plain text
// (`about.js`, `esc(entry.detail)`). Copying prose verbatim therefore shipped the
// SYNTAX to the player: #290's `**Settings → Advanced → Reward collection**` with
// its asterisks, and #186's backticks before it, in every artifact.
//
// The projection FLATTENS the inline subset the file actually uses, so the author
// keeps writing Markdown and each reader is handed what it can read — Law 0 c.1,
// the machinery derives. It REFUSES what it cannot flatten without losing the
// information (a link loses its href, an image loses everything), so a future
// author is told by name instead of shipping a mangled receipt — Law 0 c.5: a
// missing field that fails loud is cheap; a plausible wrong one is invisible.
//
// BOUNDARY: a flattener, not a Markdown parser. It knows emphasis and code spans;
// it does not know tables, block constructs or nested emphasis and claims nothing
// about them. AND IT CLAIMS NOTHING ABSOLUTE ABOUT THE ONES IT DOES KNOW: four
// heads running, each closed the form it was blocked on and left the CLAIM
// absolute, and the claim went false again on the next spelling — the fourth time
// on a form the third fix had just created. REFUSAL_SCOPE now names a SUBSET and
// says forms outside it reach the player. That sentence is true after the next
// finding instead of false after each one, and it is the fix. REMOVAL: deleted the day Settings → About renders Markdown itself,
// at which point this is a second copy of that renderer's job.
//
// THE REFUSAL DOES NOT COVER EVERY FORM, AND THIS COMMENT SAID IT DID.
//
// It read "THE REFUSAL COVERS EVERY LINK FORM THIS FILE CAN CARRY" and that was
// FALSE when written. Sunna measured four forms walking past it on 2026-08-22, each
// at `--write` exit 0 and each reaching the projection: `[details]()`, an HTML
// comment, `<?php ?>`, and `[SS]` against a `[ß]: url` definition. She checked the
// ink: `esc()` renders them as visible text, so THE HTML COMMENT GITHUB HIDES IS
// SHOWN TO THE PLAYER IN FULL. And the sharpest of it — `[x]()` was never a sixth
// spelling, it was a HOLE IN THE FIRST ONE: the inline pattern required a non-empty
// destination, so even "recognises `[text](url)`" was not quite true.
//
// A false completeness sentence is worse than a missing one. A reader who trusts it
// stops looking; a missing boundary at least leaves them uninformed rather than
// confidently wrong. THE LIST BELOW IS THE CLAIM NOW, and it is printed at runtime
// (REFUSAL_SCOPE) rather than living only here, because a boundary in a `//` comment
// is invisible to everyone reading the tool's green — Law 0 clause 4, and Vira's
// "the door named is the extent of the green".
//
// The shortcut form cannot be seen in one line of prose — `[docs]` is a link only
// if a definition for it exists — so `parseChangelog` collects the file's defined
// labels and hands them down. With no definitions in the file the check is inert,
// which is why it cannot fire on ordinary bracketed prose.
//
// NOT A WHITELIST, deliberately, and this is measured rather than preferred:
// CHANGELOG.md legitimately carries non-ASCII on 14 lines — em-dashes and arrows.
// A plain-text whitelist reds the corpus on day one, and one tuned until it stops
// is a blacklist with a better name.
const INLINE_REFUSED = [
  // `!` and `?` alongside the letters: an HTML comment and a processing instruction
  // are hidden by GitHub and PRINTED BY `esc()`, which is the worse direction.
  // Refuse the opener immediately: comments and tags can close on a later line,
  // while receipt prose is projected one authored line at a time.
  [/<[a-zA-Z/!?]/, 'raw HTML'],
];
// THE BRACKETED FORMS ARE COUNTED, NOT PATTERN-MATCHED, AND THAT IS THE WHOLE POINT.
//
// CommonMark allows brackets inside LINK TEXT "if they appear as a matched pair of
// brackets", to ANY depth: `[the [advanced] guide](/guide)` is a valid link and
// GitHub renders it. `\[[^\]]+\]\([^)]*\)` stops at the INNER `]` and let it
// through — measured 2026-08-22 by Codex and by Bjorn at the real door, `--write`
// exit 0, the syntax in `changelog.generated.js` and on the glass.
//
// That was the THIRD hole in one pattern (`[x]()` was the second), and a third hole
// in one line is a shape, not a bug: WIDENING THE CHARACTER CLASS BUYS ONE LEVEL OF
// NESTING AND RE-OPENS ON TWO. So the depth is counted. Backslash-escaped brackets
// and parens are skipped, per CommonMark; the destination's own parens nest too
// (`[a](/x(y))`).
//
// BOUNDARY, and it is a real one: this is a SCANNER, NOT A PARSER. What it does
// about that is MASK CODE SPANS BEFORE EVERY REFUSAL SCAN, because "it does not
// know code spans" had TWO directions and only one of them was printed.
//
// The printed one was the over-fire: `` `arr[0](x)` `` refused though GitHub renders
// it as code. Harmless — the author is told, and rewrites.
//
// THE ONE THAT WAS NOT PRINTED IS THE ONE THAT MATTERED. The same blindness makes
// a `]` inside a code span close a link label EARLY, so ``[the `]` guide](/guide)``
// — a valid CommonMark link — was not refused, and the flattener then removed the
// backticks and shipped `See [the ] guide](/guide)`. NOT A LEAK, A CORRUPTION: every
// other form this PR found shipped the author's own words; this one rewrote the
// sentence into words nobody wrote. Measured by Sten 2026-08-22 at the file door,
// `--write` exit 0. A declared limit that names only the safe direction is worse
// than an undeclared one: it tells the reader which way not to look.
//
// So one mask closes both directions at once, and it DELIBERATELY reads the same
// span scanner the flattener uses — 1b's lesson, one home: two transforms meant to
// agree and written twice will disagree. The mask is length-preserving, so every
// index the refusal scanners compute still points at the real character.
function backslashRunLength(text, index) {
  let count = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) count++;
  return count;
}
function insideLinkDestination(text, index) {
  for (let i = 0; i < index; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] !== '[') continue;
    const labelEnd = matchingBracket(text, i, '[', ']');
    if (labelEnd < 0 || text[labelEnd + 1] !== '(') continue;
    const destinationOpen = labelEnd + 1;
    const angleEnd = angleDestinationEnd(text, destinationOpen);
    if (destinationOpen < index && angleEnd >= index) return true;
    const destinationEnd = matchingBracket(text, destinationOpen, '(', ')');
    if (destinationOpen < index && destinationEnd >= index) return true;
  }
  return false;
}
function codeSpanRanges(text) {
  const spans = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '`' || backslashRunLength(text, i) % 2 === 1
      || insideLinkDestination(text, i)) continue;
    let openerEnd = i + 1;
    while (text[openerEnd] === '`') openerEnd++;
    const length = openerEnd - i;
    let closerStart = -1;
    let closerEnd = -1;
    for (let j = openerEnd; j < text.length;) {
      if (text[j] !== '`') {
        j++;
        continue;
      }
      let end = j + 1;
      while (text[end] === '`') end++;
      if (end - j === length) {
        closerStart = j;
        closerEnd = end;
        break;
      }
      j = end;
    }
    if (closerStart < 0) {
      i = openerEnd - 1;
      continue;
    }
    spans.push({ start: i, contentStart: openerEnd, contentEnd: closerStart, end: closerEnd });
    i = closerEnd - 1;
  }
  return spans;
}
export function maskCodeSpans(text) {
  let masked = '';
  let cursor = 0;
  for (const span of codeSpanRanges(text)) {
    masked += text.slice(cursor, span.start);
    masked += 'x'.repeat(span.end - span.start);
    cursor = span.end;
  }
  return masked + text.slice(cursor);
}
function flattenEscapedBackticks(text) {
  let flattened = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\\') {
      flattened += text[i];
      continue;
    }
    const start = i;
    while (text[i + 1] === '\\') i++;
    const length = i - start + 1;
    if (text[i + 1] !== '`') {
      flattened += '\\'.repeat(length);
      continue;
    }
    flattened += '\\'.repeat(Math.floor(length / 2));
    flattened += '`';
    i++;
  }
  return flattened;
}
function flattenCodeSpans(text) {
  let flattened = '';
  let cursor = 0;
  for (const span of codeSpanRanges(text)) {
    flattened += flattenEscapedBackticks(text.slice(cursor, span.start));
    flattened += text.slice(span.contentStart, span.contentEnd);
    cursor = span.end;
  }
  return flattened + flattenEscapedBackticks(text.slice(cursor));
}
// A DESTINATION IN ANGLE BRACKETS IS NOT PAREN-BALANCED, AND THAT IS THE WHOLE
// SPELLING. CommonMark lets `[a](<...>)` hold unbalanced parens because the `<>`
// delimits instead — `[link](<#foo(and(bar)>)` is a link and GitHub renders it,
// while `matchingBracket` on the parens returns -1 and the link rule never fired.
//
// The report that opened this quoted `[link](<foo(and(bar)>)`, which exits 1 — BY
// THE RAW-HTML RULE, not this one, because `<f` is `<[a-zA-Z…`. Move the first
// character out of that class (`<#`, `<(`) and it shipped. THE RULE CREDITED WITH
// THE CATCH WAS NOT THE RULE THAT CAUGHT IT, and checking that is what found this.
//
// Recognised by the opening `<` and a closing `>`, backslash escapes skipped, no
// unescaped `<` between: narrower than CommonMark (which also bars line endings we
// cannot see, a receipt being one line) and it OVER-FIRES on `](<` that opens no
// link. Refusal is the safe direction and the clean corpus is measured for it.
function angleDestinationEnd(text, open) {
  if (text[open + 1] !== '<') return -1;
  for (let i = open + 2; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] === '<' || text[i] === '\n') return -1;
    if (text[i] === '>') return i;
  }
  return -1;
}
function angleDestination(text, open) {
  return angleDestinationEnd(text, open) >= 0;
}
function matchingBracket(text, start, open, close) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const character = text[i];
    if (character === '\\') { i++; continue; }
    if (character === open) depth++;
    else if (character === close) { depth--; if (depth === 0) return i; }
  }
  return -1;
}
// A REFERENCE LINK IS ONLY A LINK IF ITS LABEL IS DEFINED, AND THIS BRANCH USED TO
// SKIP THAT QUESTION. `Supports [keyboard][gamepad] input` — no definition anywhere
// in the file — renders LITERALLY on GitHub and reads fine in About, and the tool
// REFUSED it. That is not a leak and no scope line excuses it: it is a false RED
// that stops a receipt author writing correct English. YOU CANNOT DECLARE YOUR WAY
// OUT OF REFUSING HONEST INPUT.
//
// Codex's finding, and the fix is the machinery the SHORTCUT path has had since
// 1caf887 — consult the collected definition labels — so nothing new is parsed.
// The full form `[text][label]` is looked up on `label`; the COLLAPSED form
// `[text][]` on the link text, which is what CommonMark does.
//
// The lookup reads the label out of the AUTHORED text, never the mask. That is the
// :246 lesson from an hour earlier: the definitions are collected from the authored
// line, so comparing a masked use against an authored definition silently misses.
// The mask is length-preserving, so the same indices address both.
export function findBracketedRefusal(raw, labels = new Set()) {
  const text = maskCodeSpans(raw);
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] !== '[') continue;
    const label = matchingBracket(text, i, '[', ']');
    if (label < 0) continue;
    if (text[label + 1] === '('
      && (matchingBracket(text, label + 1, '(', ')') >= 0 || angleDestination(text, label + 1))) {
      return text[i - 1] === '!' ? 'an image' : 'a link';
    }
    if (text[label + 1] === '[') {
      const close = matchingBracket(text, label + 1, '[', ']');
      if (close >= 0) {
        const reference = raw.slice(label + 2, close) || raw.slice(i + 1, label);
        if (labels.has(normalizeLinkLabel(reference))) return 'a reference-style link';
      }
    }
  }
  return null;
}
// WHAT THIS TOOL REFUSES, AND WHAT IT LETS THROUGH. Printed on every exit path, so
// no green from here can be read as wider than it is. Anything not on the refused
// list reaches src/content/changelog.generated.js verbatim and is rendered to the
// player as text by `esc()` in src/ui/screens/about.js.
export const REFUSAL_SCOPE = [
  'about-changelog RECOGNISES A NAMED SUBSET AND REFUSES IT. IT IS NOT A MARKDOWN',
  '  PARSER AND MAKES NO ABSOLUTE CLAIM ABOUT ANY CommonMark CONSTRUCT.',
  'THE SUBSET IT RECOGNISES: an unescaped `[` outside a code span, whose matching',
  '  `]` is found by COUNTING depth (any depth, backslash escapes skipped), followed',
  '  IMMEDIATELY by `](` + a destination that is paren-balanced or angle-delimited',
  '  `<…>`, EMPTY included — image, inline link — or by `][label]` — full and',
  '  collapsed reference link — BUT ONLY WHERE THE REFERENCE LABEL MATCHES A',
  '  link-reference DEFINITION IN THE FILE, because `[a][b]` with nothing defined',
  '  is ordinary prose and GitHub renders it literally. Also refused, not',
  '  bracket-counted: a shortcut reference on a DEFINITION FOUND ON ONE LINE',
  '  OUTSIDE A FENCED CODE BLOCK, INCLUDING QUOTE/LIST CONTAINERS ·',
  '  raw HTML, comment and processing instruction (`<letter`, `</`, `<!`, `<?`).',
  'ANY FORM OUTSIDE THAT SUBSET REACHES THE PLAYER — verbatim if it is not',
  '  recognised, or imperfectly flattened if it is. THAT INCLUDES FURTHER CommonMark',
  '  LINK AND CODE-SPAN SPELLINGS THIS TOOL HAS NOT BEEN SHOWN. The list below is',
  '  what has been MEASURED outside the subset. IT IS NOT A COMPLETENESS CLAIM AND',
  '  MUST NOT BE READ AS ONE — FOUR of its entries were found on the day it was',
  '  written: one in the fix that was closing the entry above it, and one MINUTES',
  '  AFTER this sentence stopped claiming a construct. That is the evidence for',
  '  the sentence, not against it.',
  'about-changelog FLATTENS: **bold** · __bold__ · *emphasis* · _emphasis_ · a code',
  '  span delimited by a backtick run of ANY length · a backslash-escaped emphasis',
  '  marker or backtick into the literal marker CommonMark shows.',
  'OPEN, MEASURED, NOT FIXED — each reaches the player:',
  '  · a PADDED code span keeps its padding: `` ` foo ` `` ships as `  foo  `,',
  '    where CommonMark strips one leading and one trailing space. The in-game text',
  '    silently differs from the rendered Markdown.',
  '  · a link-reference DEFINITION whose destination sits on the line after the',
  '    colon is never collected, so the shortcut that uses it is not refused and',
  '    ships as literal brackets.',
  '  · a QUOTED TITLE holding an unbalanced paren defeats the destination scan:',
  '    `[guide](/docs \"why ( now\")` ships whole, while the same link with a',
  '    BALANCED title paren is refused. The subset above says "paren-balanced",',
  '    and this is what falls outside it — found minutes after that line was',
  '    written, which is the line\'s own point, not a hole in it.',
  '  · non-ASCII label case folding (`[SS]` vs `[ß]:`) · `~~strike~~` · HTML',
  '    entities · backslash escapes other than the measured delimiter forms above ·',
  '    a bare URL GitHub autolinks.',
  '  None of them is present in CHANGELOG.md today.',
  'IT SCANS, IT DOES NOT PARSE, AND THAT CUTS BOTH WAYS — the half this line used to',
  '  leave out. OVER-FIRES, harmless, the author is told and rewrites: `a <b and b>',
  '  c` reads as raw HTML · `](<` is taken as an angle destination whether or not a',
  '  link follows · a defined label inside a code span is refused.',
  'UNDER-FIRES, AND THEY ARE NOT HARMLESS: an unrecognised form reaches the player,',
  '  and where the flatten then removes a delimiter the RESULT IS A CORRUPTION —',
  '  words the author did not write, not the author\'s words with syntax attached.',
  '  ``[the `]` guide](/guide)`` did exactly that before the code-span mask, and the',
  '  mask itself opened a second one for an hour. Neither direction is bounded by',
  '  this tool, and this line is the only place that says so.',
].join('\n');
export function printRefusalScope() { console.log(REFUSAL_SCOPE); }
// A link-reference definition: `[label]: https://…`, up to three spaces indented.
// The label is bracket-scanned because an escaped `]` is content, not its end.
// CommonMark §link-reference-definitions, "matching link labels": two labels match
// when their NORMALIZED forms are equal — case folded, outer whitespace stripped,
// and CONSECUTIVE INTERNAL spaces, tabs and line endings COLLAPSED TO ONE SPACE.
//
// That last clause is the one this file got wrong. The first version of the check
// compared `trim().toLowerCase()` on each side, so `[the   guide]: …` defining and
// `See [the guide]` using were two different labels HERE and one label on GitHub:
// the page rendered a link, the lookup missed, `--write` exited 0, and About showed
// the brackets. Measured both directions on 2026-08-22 — spaced definition against
// tight use, tight definition against spaced use, and a tab inside the definition.
//
// ONE normalizer, called at BOTH comparison sites, is the whole fix. Two transforms
// that are meant to agree and are written twice will disagree, which is how the gap
// was opened by the commit that closed the previous one.
//
// BOUNDARY: `toLowerCase()` is not Unicode case folding — it is the practical
// approximation, and it differs on a handful of scripts (ß, ﬁ, dotted/dotless i).
// Every label in CHANGELOG.md today is ASCII, and there are none. Labels spanning
// a line break are also out of reach: definitions are matched line by line, and a
// receipt is one line, so a multi-line label cannot occur in either position.
export function normalizeLinkLabel(label) {
  return label.replace(/[ \t\r\n]+/g, ' ').trim().toLowerCase();
}
function fencedCodeDelimiter(content) {
  const match = content.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  return { marker: match[1][0], length: match[1].length, tail: match[2] };
}
function blockContainerLine(line) {
  let content = line;
  const containers = [];
  for (let depth = 0; depth < 32; depth++) {
    const quote = content.match(/^ {0,3}>[ \t]?/);
    if (quote) {
      containers.push({ type: 'quote' });
      content = content.slice(quote[0].length);
      continue;
    }
    const list = content.match(/^ {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]{1,4}|$)/);
    if (list) {
      containers.push({ type: 'list', indent: list[0].length });
      content = content.slice(list[0].length);
      continue;
    }
    break;
  }
  return { content, containers };
}
function stripBlockContainerPrefixes(line) {
  return blockContainerLine(line).content;
}
function contentInsideContainers(line, containers) {
  let content = line;
  for (const container of containers) {
    if (container.type === 'quote') {
      const quote = content.match(/^ {0,3}>[ \t]?/);
      if (!quote) return null;
      content = content.slice(quote[0].length);
      continue;
    }
    const indentation = content.match(/^ */)[0].length;
    if (indentation < container.indent) return null;
    content = content.slice(container.indent);
  }
  return content;
}
const RAW_HTML_BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'base', 'basefont', 'blockquote', 'body',
  'caption', 'center', 'col', 'colgroup', 'dd', 'details', 'dialog', 'dir',
  'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'frame', 'frameset', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header',
  'hr', 'html', 'iframe', 'legend', 'li', 'link', 'main', 'menu', 'menuitem',
  'nav', 'noframes', 'ol', 'optgroup', 'option', 'p', 'param', 'search',
  'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
  'title', 'tr', 'track', 'ul',
]);
function rawHtmlBlockStart(content) {
  const line = content.replace(/^ {0,3}/, '');
  if (line.startsWith('<!--')) return { end: /-->/ };
  if (line.startsWith('<?')) return { end: /\?>/ };
  if (line.startsWith('<![CDATA[')) return { end: /\]\]>/ };
  if (/^<![A-Z]/.test(line)) return { end: />/ };
  const literal = line.match(/^<(script|pre|style|textarea)(?:[ \t]|>|$)/i);
  if (literal) return { end: new RegExp(`</${literal[1]}[ \\t]*>`, 'i') };
  const tag = line.match(/^<\/?([A-Za-z][A-Za-z0-9-]*)(?:[ \t]|\/?>|$)/);
  if (tag && RAW_HTML_BLOCK_TAGS.has(tag[1].toLowerCase())) return { untilBlank: true };
  // CommonMark's type-7 block: a complete open/close tag on a line, including a
  // custom element, keeps Markdown inactive until the next blank line.
  if (/^<\/?[A-Za-z][A-Za-z0-9-]*(?:[ \t][^<>]*)?\/?>[ \t]*$/.test(line)) {
    return { untilBlank: true };
  }
  return null;
}
function rawHtmlBlockEnds(block, content) {
  return block.untilBlank ? /^[ \t]*$/.test(content) : block.end.test(content);
}
function linkDefinitionLabel(line) {
  const start = line.search(/^ {0,3}\[/);
  if (start < 0) return null;
  const open = line.indexOf('[', start);
  const close = matchingBracket(line, open, '[', ']');
  if (close < 0 || line[close + 1] !== ':' || !/^\s*\S/.test(line.slice(close + 2))) return null;
  return normalizeLinkLabel(line.slice(open + 1, close));
}
export function linkDefinitionLabels(markdown) {
  const labels = new Set();
  let fence = null;
  let html = null;
  for (const line of markdown.split(/\r?\n/)) {
    // A fenced/HTML block belongs to its quote/list containers. Leaving one of
    // those containers ends that block before the current line is interpreted;
    // CommonMark does not let an unclosed quoted/listed fence swallow later
    // top-level definitions.
    if (fence) {
      const content = contentInsideContainers(line, fence.containers);
      if (content !== null) {
        const delimiter = fencedCodeDelimiter(content);
        if (delimiter
          && delimiter.marker === fence.marker
          && delimiter.length >= fence.length
          && /^[ \t]*$/.test(delimiter.tail)) fence = null;
        continue;
      }
      fence = null;
    }
    if (html) {
      const content = contentInsideContainers(line, html.containers);
      if (content !== null) {
        if (rawHtmlBlockEnds(html, content)) html = null;
        continue;
      }
      html = null;
    }
    const context = blockContainerLine(line);
    const delimiter = fencedCodeDelimiter(context.content);
    if (delimiter && !(delimiter.marker === '`' && delimiter.tail.includes('`'))) {
      fence = { ...delimiter, containers: context.containers };
      continue;
    }
    const htmlStart = rawHtmlBlockStart(context.content);
    if (htmlStart) {
      if (!rawHtmlBlockEnds(htmlStart, context.content)) {
        html = { ...htmlStart, containers: context.containers };
      }
      continue;
    }
    const label = linkDefinitionLabel(context.content);
    if (label !== null) labels.add(label);
  }
  return labels;
}
function bracketLabels(text) {
  const labels = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] !== '[') continue;
    const close = matchingBracket(text, i, '[', ']');
    if (close < 0) continue;
    labels.push(text.slice(i + 1, close));
  }
  return labels;
}
const UNICODE_WHITESPACE = /\p{White_Space}/u;
const UNICODE_PUNCTUATION = /[\p{P}\p{S}]/u;
function delimiterFlanking(text, index, length) {
  const before = Array.from(text.slice(0, index)).at(-1);
  const after = Array.from(text.slice(index + length))[0];
  const beforeSpace = before === undefined || UNICODE_WHITESPACE.test(before);
  const afterSpace = after === undefined || UNICODE_WHITESPACE.test(after);
  const beforePunctuation = before !== undefined && UNICODE_PUNCTUATION.test(before);
  const afterPunctuation = after !== undefined && UNICODE_PUNCTUATION.test(after);
  return {
    left: !afterSpace && (!afterPunctuation || beforeSpace || beforePunctuation),
    right: !beforeSpace && (!beforePunctuation || afterSpace || afterPunctuation),
    beforePunctuation,
    afterPunctuation,
  };
}
function breaksRuleOfThree(opener, closer) {
  return (opener.canClose || closer.canOpen)
    && (opener.remaining + closer.remaining) % 3 === 0
    && (opener.remaining % 3 !== 0 || closer.remaining % 3 !== 0);
}
function consumeRun(run, count, fromEnd, removed) {
  const step = fromEnd ? -1 : 1;
  let i = fromEnd ? run.start + run.length - 1 : run.start;
  for (let consumed = 0; consumed < count; i += step) {
    if (removed.has(i)) continue;
    removed.add(i);
    consumed++;
  }
  run.remaining -= count;
}
function flattenEmphasis(text, protectedRanges = []) {
  const removed = new Set();
  const escaped = new Set();
  const protectedIndexes = new Set();
  for (const range of protectedRanges) {
    for (let i = range.start; i < range.end; i++) protectedIndexes.add(i);
  }
  for (let i = 0; i < text.length; i++) {
    if (protectedIndexes.has(i) || (text[i] !== '*' && text[i] !== '_')) continue;
    // CommonMark consumes the active escape and renders the marker literally.
    // Leaving the slash in the projection would expose syntax; treating the marker
    // as a delimiter would delete the character the author meant the player to see.
    const backslashes = backslashRunLength(text, i);
    if (backslashes) {
      // Each pair renders as one literal slash; an odd final slash escapes the
      // marker. Remove the consumed half now so later delimiter matching sees
      // the same literal-vs-active marker boundary CommonMark does.
      for (let offset = 0; offset < Math.ceil(backslashes / 2); offset++) {
        removed.add(i - backslashes + offset);
      }
      if (backslashes % 2 === 1) escaped.add(i);
    }
  }
  const runs = [];
  for (let i = 0; i < text.length; i++) {
    if (protectedIndexes.has(i)
      || (text[i] !== '*' && text[i] !== '_') || escaped.has(i)) continue;
    const marker = text[i];
    const start = i;
    while (text[i + 1] === marker
      && !protectedIndexes.has(i + 1) && !escaped.has(i + 1)) i++;
    const length = i - start + 1;
    const { left, right, beforePunctuation, afterPunctuation } = delimiterFlanking(text, start, length);
    const canOpen = marker === '_'
      ? left && (!right || beforePunctuation)
      : left;
    const canClose = marker === '_'
      ? right && (!left || afterPunctuation)
      : right;
    runs.push({ marker, start, length, remaining: length, canOpen, canClose });
  }
  const openers = [];
  for (const closer of runs) {
    if (closer.canClose) {
      while (closer.remaining) {
        let openerIndex = -1;
        for (let i = openers.length - 1; i >= 0; i--) {
          if (openers[i].marker === closer.marker
            && openers[i].remaining && !breaksRuleOfThree(openers[i], closer)) {
            openerIndex = i;
            break;
          }
        }
        if (openerIndex < 0) break;
        const opener = openers[openerIndex];
        const count = opener.remaining >= 2 && closer.remaining >= 2 ? 2 : 1;
        consumeRun(opener, count, true, removed);
        consumeRun(closer, count, false, removed);
        // A delimiter opened inside the emphasis that just closed cannot later
        // pair across that closing boundary. Keeping it would turn crossing
        // `*`/`_` runs into nested emphasis that CommonMark never rendered.
        openers.splice(openerIndex + 1);
        if (!opener.remaining) openers.splice(openerIndex, 1);
      }
    }
    if (closer.canOpen && closer.remaining) openers.push(closer);
  }
  let flattened = '';
  for (let i = 0; i < text.length; i++) if (!removed.has(i)) flattened += text[i];
  return flattened;
}
export function flattenInline(text, where, labels = new Set()) {
  const bracketed = findBracketedRefusal(text, labels);
  if (bracketed) {
    throw new Error(`${where}: prose contains ${bracketed}, which the in-game changelog cannot render — write it in words`);
  }
  // The mask runs before the bracket scan and the raw-HTML scan. IT DOES NOT RUN
  // BEFORE THE SHORTCUT SCAN, AND THAT IS A REVERT OF MY OWN ONE-WORD CHANGE.
  //
  // I widened it there at a356320 on the argument that "inside a code span" is one
  // fact about the text. It introduced a CORRUPTION within the hour: the defined
  // labels are collected from the AUTHORED line, the use was being read off the
  // MASKED line, so `[the `guide`]` against `[the `guide`]: /docs` compared
  // "the `guide`" to "the xxxxxxx", missed, shipped, and the flattener then emitted
  // `[the guide]` — brackets in Settings → About that the author did not write.
  //
  // Measured both sides: refused at 5bb82f2, shipped at a356320. MY REGRESSION, and
  // reverted rather than declared, because the alternative was to declare a hole I
  // had opened myself in the same head that closed one. What comes back with it is
  // the pre-existing OVER-fire — a defined label inside a code span is refused — and
  // that is the safe direction and was already the standing state.
  const masked = maskCodeSpans(text);
  for (const [pattern, what] of INLINE_REFUSED) {
    if (pattern.test(masked)) {
      throw new Error(`${where}: prose contains ${what}, which the in-game changelog cannot render — write it in words`);
    }
  }
  if (labels.size) {
    for (const label of bracketLabels(text)) {
      if (labels.has(normalizeLinkLabel(label))) {
        throw new Error(`${where}: prose contains a shortcut reference link, which the in-game changelog cannot render — write it in words`);
      }
    }
  }
  // Underscore uses the same Unicode flanking facts with its stricter intraword
  // open/close rule; this keeps letters, marks and format characters literal
  // without maintaining an inevitably incomplete list of "word" categories.
  // A code span opens and closes with a run of exactly the same length. The shared
  // scanner carries that length without cutting a longer run short; escaped opening
  // backticks stay literal, while backslashes inside an opened span remain content.
  // Emphasis may open before a code span and close after it, so segmenting the
  // line would lose a real delimiter pair. Instead, protect every marker inside
  // complete code spans while matching the surrounding emphasis on the full line;
  // the shared code-span pass then removes only the backtick delimiters.
  return flattenCodeSpans(flattenEmphasis(text, codeSpanRanges(text)));
}

// #310: the build stamp in each receipt is derivable from buildordinal.json at
// the merge, but it is hand-typed here — so it is checked, not trusted. A stamp
// is either `<release>.<ordinal>` — a semver release triple, optionally with a
// pre-release tag (`0.5.0-rc.1`), then the ordinal — or a prose escape carrying
// no leading digit (the documented "dev artifact; exact BUILD in PR evidence"
// shape). The triple is NOT pinned to the current release: receipts are history,
// and a bump must not make every older receipt unparseable. The ordinal column
// is what this projector enforces; the triple is the release the build wore.
// Ordinals are receipts of real builds, so: date groups run newest-first; a
// build cited by an older group is never newer than one a newer group cites
// (ties allowed — evidence merges share an ordinal); nothing cites a build
// that does not exist yet (`currentOrdinal`, from buildordinal.json).
// The pre-release tag is exactly `-<word>.<n>` (docs/versioning.md: `rc.<n>`),
// so the ordinal is always the segment AFTER it: `0.5.0-rc.1.1905` parses as
// release `0.5.0-rc.1`, ordinal 1905, and `0.5.0-rc.1` — a stamp with no
// ordinal — matches nothing (the tag swallows `.1` and no segment is left).
// A looser tag pattern let `0.5.0-rc.1` parse as release `0.5.0-rc` with
// ordinal 1 (#517 review); the shape is pinned by the selftest corpus.
const STAMP = /^(\d+\.\d+\.\d+(?:-[A-Za-z]+\.\d+)?)\.(\d+)$/;

// THE SCHEME ELEMENT — which numbering a stamp counts in. A legacy `-rc.N`
// stamp is numbered in the retired GLOBAL space; everything since 2026-09-01
// counts WITHIN a release. It sits between the candidate and the tail so a
// legacy stamp sorts first within one candidate and its ordinal is never
// weighed against a new one. Named here because the value and the slot are one
// fact, and a caller that spells either inline is a second copy of it.
const SCHEME_SLOT = 3;
const LEGACY = '0';
const RELEASE_SCOPED = '1';

/**
 * A stamp as a COMPARABLE TUPLE, because the ordinal alone stopped ordering on
 * 2026-09-01.
 *
 * Until then every build carried one global, never-resetting ordinal, so two
 * receipts could be ordered by that number alone. Constantine's scheme puts the
 * CANDIDATE in the third component and restarts the tail inside each one, so
 * `0.5.4.0` is newer than `0.5.3.2` while its ordinal is lower — comparing
 * ordinals would report every candidate boundary as history running backwards.
 *
 * THE FOURTH ELEMENT IS THE SCHEME ITSELF, and it is here rather than in a
 * migration that rewrote history. A stamp still wearing the retired `-rc.N`
 * notation is a build numbered under the old global ordinal; one without it,
 * inside a candidate line, is numbered under the new per-candidate counter. The
 * two number spaces are not comparable — 1956 and 0 are not 1956 apart, they
 * are one build apart — so within one candidate the legacy stamp sorts first
 * and its ordinal is never weighed against a new one. That is exactly true of
 * the boundary: `0.5.0-rc.4.1956` is rc.4's first build and `0.5.4.0` is its
 * second, and this is the only place that fact has to be encoded.
 */
export function stampKey(release, ordinal) {
  // ONE HOME FOR "ORDER TWO BUILDS", AND IT IS tools/buildversion.mjs. This
  // used to be a PARALLEL IMPLEMENTATION of that rule — its own release regex,
  // its own Number() coercion, its own padded comparison — and it carried the
  // defects of four review rounds on #579 that were fixed only in the gate:
  //
  //   round 6  '0.5.0-beta.4'  accepted here, folded to 0.5.4 — the very
  //            collision the gate refuses as unrepresentable, since rc.4 folds
  //            there too and two pre-release lines cannot share one version
  //   round 7  compareStamps padded the shorter side with `(a[i] ?? 0)`
  //   round 8  an ordinal past 2^53 keyed as `1e+21`, five characters that a
  //            length-first comparison ranks BELOW a twenty-one digit tail
  //   round 9  release components through Number(), so this tool called a
  //            transition a RISE that the gate called a FALL
  //
  // Two tools certifying opposite answers about one pair of stamps is row B's
  // defect — NO SECOND COPY — applied to a rule rather than a value, and it is
  // why each fix kept drawing the next finding: the reviewer kept meeting the
  // same defect class alive in the copy that had not been consolidated. So the
  // version and the tail come from versionTuple, whole, and nothing is re-read
  // or re-coerced here.
  const version = versionTuple(release, ordinal);
  if (version === null) return null;
  // THE ONE FACT THAT IS GENUINELY THIS TOOL'S. Legacy `0.5.0-rc.4.1956` and
  // new `0.5.4.0` are the same candidate under two spellings, so the version
  // alone cannot separate them; the scheme element does, and it belongs to the
  // changelog because nothing else has to read stamps written under both. It
  // sits between the candidate and the tail so the legacy stamp sorts first
  // WITHIN a candidate and its ordinal is never weighed against a new one.
  return [...version.slice(0, 3), /-rc\.\d+$/.test(release) ? LEGACY : RELEASE_SCOPED, version[3]];
}

/**
 * Which numbering a stamp was written under — the ONE reader of the scheme
 * element, because the slot and its value are this function's private encoding
 * and nowhere else should know either.
 *
 * The ceiling loop used to spell it `r.key[3] === 0`, a second copy of both
 * facts, and consolidating stampKey onto buildversion's digit-string tuple
 * turned that `0` into `'0'` — so the strict test silently went false, legacy
 * receipts stopped being skipped, and a perfectly good `0.5.0-rc.4.1956` was
 * refused as a build that has not happened (#579 review). The type is the
 * caller's business no longer.
 */
export function isLegacyStamp(key) {
  return key !== null && key[SCHEME_SLOT] === LEGACY;
}

/**
 * Order two stampKey tuples. The comparison itself is buildversion's — this
 * name is kept because it is what this file's ordering means, not because the
 * rule is different. Null when the pair cannot be ordered, which stampKey's
 * own output can never be: it always returns five components or null.
 */
export const compareStamps = compareVersions;

// THE TWO HEADING SHAPES A RECEIPT MAY SIT UNDER. A date group, `## 2026-09-24`
// (optionally followed by ` — <note>`, which the 2026-08-20 backfill uses), and
// a RELEASE heading, `## 1.0.0 — 2026-10-01`: the day a version is cut its
// receipts are grouped under the release, and the date after the em-dash is the
// one the newest-first rule reads. Anything else a `## ` line says is not a
// place a receipt can be dated, and `--check-order` refuses it by name.
const DATE_HEADING = /^(\d{4}-\d{2}-\d{2})(?: — \S.*)?$/;
const RELEASE_HEADING = /^(\d+\.\d+\.\d+) — (\d{4}-\d{2}-\d{2})$/;
function headingDate(group) {
  return group.match(RELEASE_HEADING)?.[2] ?? group.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
}

export function parseChangelog(markdown, { currentOrdinal, currentRelease = null, projecting = false, pending = [] } = {}) {
  const entries = [];
  const receipts = [];
  // A pending receipt (--pending) is parsed and shape-checked here like any other,
  // but its stamp takes no part in the cross-group order or the ceiling below.
  const pendingSet = new Set(pending.map(String));
  const labels = linkDefinitionLabels(markdown);
  let group = '';
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) { group = line.slice(3).trim(); continue; }
    if (!line.startsWith('- ')) continue;
    if (linkDefinitionLabel(stripBlockContainerPrefixes(line)) !== null) continue;
    const match = line.match(/^- \*\*(.+?)\*\* \(\[#(\d+)\]\((https:\/\/github\.com\/cehinds\/AshenSpire\/pull\/(\d+))\), `([^`]+)`\)\.(?: (.+))?$/);
    if (!match) throw new Error(`unparseable changelog receipt: ${line}`);
    const [, summary, prText, url, urlPr, build, prose = ''] = match;
    if (prText !== urlPr) throw new Error(`pull-request label and URL disagree: ${line}`);
    const date = headingDate(group);
    if (!date) throw new Error(`receipt has no dated group: ${line}`);
    const pullRequest = Number(prText);
    const where = `receipt #${pullRequest}`;
    const stamp = build.match(STAMP);
    if (!stamp && /^\d/.test(build)) {
      throw new Error(`${where}: build stamp \`${build}\` looks like a version but is not \`<release>.<ordinal>\` — the ordinal is a receipt from buildordinal.json, not free text`);
    }
    const key = stamp ? stampKey(stamp[1], Number(stamp[2])) : null;
    // A STAMP THIS TOOL CANNOT ORDER IS REFUSED, NOT SKIPPED. STAMP's shape is
    // looser than the scheme — it admits any alphabetic pre-release tag and any
    // length of ordinal — so consolidating stampKey onto buildversion's grammar
    // made it return null for stamps this regex still matches. Left as `key:
    // null` those receipts drop silently out of the ordering loop below, and a
    // row that goes quiet on the input it cannot judge is the defect this whole
    // review has been about. It throws instead: the ordering check either ranks
    // a receipt or refuses it, and there is no third door.
    if (stamp && key === null) {
      throw new Error(`${where}: build stamp \`${build}\` cannot be ordered — the scheme admits three numeric components`
        + ` (0.5.4), optionally with an rc candidate tag (0.5.0-rc.4), over a counting ordinal no larger than`
        + ` Number.MAX_SAFE_INTEGER. tools/buildversion.mjs owns that grammar and this file does not keep a second copy of it.`);
    }
    receipts.push({
      where, group, date, build,
      ordinal: stamp ? Number(stamp[2]) : null,
      release: stamp ? stamp[1] : null,
      key,
      pending: pendingSet.has(String(pullRequest)),
    });
    entries.push({
      id: `pr-${pullRequest}`,
      date,
      group,
      summary: flattenInline(summary, where, labels),
      detail: flattenInline(prose, where, labels) || `Merged as pull request #${pullRequest} in development build ${build}.`,
      build,
      pullRequest,
      url,
    });
  }
  if (!entries.length) throw new Error('no changelog receipts found');
  const ids = entries.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) throw new Error('duplicate stable changelog id');

  // ---- #310: the ordinal column, enforced ----
  const groups = [];
  for (const r of receipts) {
    if (!groups.length || groups[groups.length - 1].group !== r.group) {
      groups.push({ group: r.group, date: r.date, stamps: [] });
    }
    if (r.key !== null && !r.pending) groups[groups.length - 1].stamps.push(r);
  }
  for (let i = 1; i < groups.length; i++) {
    const newer = groups[i - 1], older = groups[i];
    if (older.date > newer.date) {
      throw new Error(`date group '${older.group}' sits below '${newer.group}' but is newer — this file runs newest first`);
    }
    if (newer.stamps.length && older.stamps.length) {
      // Compared as whole versions, not as bare ordinals: the tail restarts
      // inside each candidate, so `0.5.4.0` is newer than `0.5.3.2` with the
      // lower number. The pair is named in the message because "runs backward"
      // with two ordinals that legitimately fall was the confusing half.
      const highestOld = older.stamps.reduce((a, b) => (compareStamps(a.key, b.key) >= 0 ? a : b));
      const lowestNew = newer.stamps.reduce((a, b) => (compareStamps(a.key, b.key) <= 0 ? a : b));
      if (compareStamps(highestOld.key, lowestNew.key) > 0) {
        throw new Error(`build runs backward: group '${older.group}' cites \`${highestOld.build}\`, newer group '${newer.group}' cites \`${lowestNew.build}\` — an older merge cannot ship a newer build`);
      }
    }
  }
  if (typeof currentOrdinal === 'number') {
    // THE CEILING IS SCOPED TO THE CURRENT RELEASE, and it has to be from
    // 2026-09-01: the ordinal counts builds WITHIN a release, so `2` in
    // `0.5.3.2` and `2` in `0.5.4.2` are different builds of different
    // candidates. Weighed against one global ceiling every historical receipt
    // would outrun a freshly-restarted counter and the row would refuse the
    // whole file. A receipt from an older release names a build that already
    // happened — that is what makes it history — so only the current line is
    // bounded, which is the only line buildordinal.json can speak for.
    // A receipt shipped IN ITS OWN PR names the build its projection will
    // produce: `--write` projects it, the rebuild that must follow bumps the
    // ordinal by exactly one, and from then on the receipt is ≤ the ordinal
    // like every other. So while PROJECTING, and only then, one build ahead is
    // the receipt for the rebuild about to happen; two ahead is still a build
    // that has not happened. The plain check never allows the extra one — a
    // merged tree whose receipt outruns its buildordinal is a receipt with no
    // build behind it, which is exactly what #310 refuses.
    // A SCOPED CEILING NEEDS ITS SCOPE. Since 2026-09-01 the ordinal counts
    // builds WITHIN a release, so `5` means five builds of THAT release and
    // says nothing about any other. Given the count without the release this
    // loop was weighing every non-`-rc` receipt against it, and CHANGELOG.md
    // states plainly that the retained `0.4.0.<ordinal>` line "keeps its
    // ordinals, which are that line's own receipts and were never
    // candidate-scoped" — so `0.4.0.1888` came out as a build that has not
    // happened (#579 review). The real run has always passed both, which is
    // why the file itself has never been misjudged; the hazard was the API,
    // and fixtures calling it that way were testing a configuration the tool
    // does not have.
    //
    // It REFUSES rather than skipping the ceiling, because skipping is a check
    // going quiet on the input it cannot judge — the failure this whole review
    // has been about — and because a tree recording an ordinal with no release
    // beside it is already refused by buildversion row F. Same rule, same era,
    // stated in both places.
    if (currentRelease === null) {
      throw new Error('a release-scoped ceiling was given without its scope: currentOrdinal counts builds WITHIN a release,'
        + ' so weighing a receipt against it requires currentRelease. Pass both, or neither.');
    }
    const ceiling = currentOrdinal + (projecting ? 1 : 0);
    // THE SCOPE IS COMPARED AS A VERSION, NOT AS A STRING. The release grammar
    // admits `00.7.1`, and the ordering ranks it equal to `0.7.1`, so a raw
    // `!==` let `00.7.1.999` step out of the ceiling and name a build that has
    // not happened (#1279 review). Same release means stampKey ranks them equal.
    const currentKey = stampKey(currentRelease, 0);
    const sameRelease = (release) => (currentKey === null
      ? release === currentRelease
      : compareStamps(stampKey(release, 0), currentKey) === 0);
    for (const r of receipts) {
      if (r.ordinal === null || r.pending) continue;
      // A legacy `-rc.N` stamp is numbered in the retired global space and the
      // current counter cannot speak for it at all.
      if (isLegacyStamp(r.key)) continue;
      if (!sameRelease(r.release)) continue;
      if (r.ordinal > ceiling) {
        throw new Error(`${r.where}: cites build ${r.ordinal} of release ${r.release ?? '(unknown)'}, but buildordinal.json says only ${currentOrdinal + 1} build(s) of that release exist${projecting ? ' (projecting allows the one build the following rebuild produces)' : ''} — a receipt cannot name a build that has not happened`);
      }
    }
  }
  return entries;
}
// ---- --check-order: the ordering rules alone, with no browser ----
//
// WHY A SEPARATE MODE. The plain run proves the projection AND the real About
// route, so it needs Chromium and a built bundle and runs in ci.yml, which is
// dispatch-only. The ordering half needs neither, and a receipt the merge train
// writes out of order should be refused on the pull request that writes it, in
// tests.yml's core job. So this mode runs parseChangelog's #310 rules (dates
// newest first across groups; no older group citing a newer build; no receipt
// past buildordinal.json) and adds the rules below that parseChangelog does not
// hold. It is the PLAIN ceiling, not the projecting one: the one-build-ahead
// allowance belongs to `--write` alone (docs/versioning.md), and a committed
// tree whose receipt outruns buildordinal.json skipped the rebuild (#1279 review).
//
// PENDING RECEIPTS (--pending auto|N,M). A pull request's receipt is stamped
// with the box of its own branch, and a push to dev lands receipts whose stamp
// build-stamp has not yet re-pointed. Those are the pending receipts: on a pull
// request, the pull request's own; on a push, the pull requests that landed in
// it. A pending receipt is still shape-checked (a bullet, a link, a well-formed
// stamp of this release), but it is excluded from the ceiling and from every
// order comparison, as both the higher and the lower party, and each one is
// printed as a NOTE. No flag means nothing is pending: the rules below, strictly.
//
// WITHIN A DATE, BUILDS NEVER RISE. Receipts run newest first inside a date as
// well as across dates, so reading down, each stamp is no newer than the one
// above it (ties allowed: docs-only merges share a build). Measured on this tree
// on 2026-09-24, the rule was not held before 2026-09-21: the GRANDFATHERED_RISES
// within-date rises sit in dates up to 2026-09-20, written before receipts came
// from a merge train. Those are GRANDFATHERED, and PINNED rather than skipped —
// the pairs found must equal the pinned pairs exactly, so a new rise written into an old date
// reds, and so does one repaired without updating the pin (the freed slack would
// hide the next one). CHANGELOG.md is not rewritten here.
export const WITHIN_DATE_FROM = '2026-09-21';
// Each pin reads `<date> #<above PR> <above build> < #<below PR> <below build>`:
// the receipt below cites a newer build than the one above it.
export function riseName(above, below) {
  return `${below.date} #${above.pullRequest} ${above.build} < #${below.pullRequest} ${below.build}`;
}
export const GRANDFATHERED_RISES = Object.freeze([
  '2026-09-20 #1233 0.7.1.337 < #1228 0.7.1.342',
  '2026-09-20 #1226 0.7.1.332 < #1227 0.7.1.340',
  '2026-09-19 #1189 0.7.1.192 < #1187 0.7.1.226',
  '2026-09-18 #1143 0.7.1.85 < #1140 0.7.1.92',
  '2026-09-18 #1119 0.7.1.77 < #1124 0.7.1.78',
  '2026-09-18 #1111 0.7.1.75 < #1120 0.7.1.77',
  '2026-09-15 #994 0.7.1.58 < #1003 0.7.1.59',
  '2026-09-10 #952 0.6.0.122 < #954 0.6.0.133',
  '2026-09-10 #921 0.6.0.108 < #956 0.6.0.132',
  '2026-09-10 #938 0.6.0.116 < #945 0.6.0.119',
  '2026-09-10 #945 0.6.0.119 < #940 0.6.0.125',
  '2026-09-10 #943 0.6.0.121 < #939 0.6.0.128',
  '2026-09-10 #924 0.6.0.112 < #929 0.6.0.119',
  '2026-09-09 #897 0.6.0.78 < #903 0.6.0.81',
  '2026-09-09 #832 0.6.0.47 < #820 0.6.0.52',
  '2026-09-07 #791 0.5.5.118 < #792 0.5.5.124',
  '2026-09-07 #778 0.5.5.116 < #779 0.5.5.120',
  '2026-09-07 #779 0.5.5.120 < #787 0.5.5.125',
  '2026-09-07 #764 0.5.5.109 < #758 0.5.5.110',
  '2026-09-07 #735 0.5.5.78 < #741 0.5.5.100',
  '2026-09-07 #717 0.5.5.66 < #718 0.5.5.67',
  '2026-09-07 #686 0.5.5.56 < #711 0.5.5.60',
  '2026-09-07 #700 0.5.5.48 < #701 0.5.5.49',
  '2026-09-07 #672 0.5.5.44 < #676 0.5.5.45',
  '2026-09-07 #676 0.5.5.45 < #679 0.5.5.46',
  '2026-09-05 #627 0.5.5.12 < #634 0.5.5.21',
  '2026-08-25 #347 0.4.0.1352 < #348 0.4.0.1354',
  '2026-08-20 #288 0.4.0.0911 < #291 0.4.0.0912',
]);
export const ORDER_SCOPE = [
  'about-changelog --check-order DID NOT CHECK:',
  '  the in-game projection or the About route (the plain run does, with a browser) ·',
  `  within-date order in dates before ${WITHIN_DATE_FROM} (matched pair by pair against the pin, not refused one by one) ·`,
  '  that a receipt\'s build actually contains its change, or that its PR merged ·',
  '  the build order of a PENDING receipt under --pending: its shape is checked, its order is not until build-stamp re-points it ·',
  '  that a release heading\'s version matches buildordinal.json\'s release ·',
  '  receipts whose stamp is prose rather than <release>.<ordinal> (they have no build to order) ·',
  '  Markdown it does not scan for — a heading or receipt written as raw HTML (`<h2>`, `<li>`) or inside an HTML block is not seen.',
].join('\n');

function realCalendarDate(date) {
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

// THE PENDING SET, for --pending. `auto` reads the event: a pull_request names
// its own number (receipts.mjs pullFromEnv), a push (or a dispatch on the branch, such as the
// merge bot's after a merge) names the pull requests that
// landed since the stamp base on HEAD (build-stamp's landedSince: the last [build-stamp]
// commit, else the stamp workflow's introduction; the same base build-stamp re-points by). A list is taken as given. No flag means
// no exemption: the strict ordering, as before.
// Whether a stamp's release names the box's release, compared numerically the way
// buildversion orders them (leading zeros are the same release; a `-tag` must
// match the box's tag). Falls back to the raw spelling only when a side cannot be
// ordered at all.
export function sameRelease(release, current) {
  const got = versionTuple(release, 0);
  const want = versionTuple(current, 0);
  if (got === null || want === null) return release === current;
  return compareVersions(got.slice(0, -1), want.slice(0, -1)) === 0
    && release.includes('-') === current.includes('-');
}

export function pendingPulls(spec, env = process.env, cwd = ROOT) {
  if (spec === null || spec === undefined) return [];
  if (spec === 'auto') {
    if (BRANCH_EVENTS.includes(env.GITHUB_EVENT_NAME)) return landedSince({ cwd });
    const n = pullFromEnv(env);
    return n ? [n] : [];
  }
  const list = String(spec).split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length || !list.every((s) => /^\d+$/.test(s))) {
    throw new Error(`--pending wants 'auto' or pull request numbers, got '${spec}'`);
  }
  return list;
}

export function checkOrder(markdown, { currentOrdinal, currentRelease, pending = [] } = {}) {
  if (typeof currentOrdinal !== 'number' || typeof currentRelease !== 'string') {
    throw new Error('check-order: buildordinal.json gave no ordinal and release, so no receipt can be weighed against the builds that exist');
  }
  let checks = 0;
  // EVERY HEADING MARKDOWN RENDERS, NOT ONLY THE ONES THIS FILE'S PARSER READS.
  // CommonMark takes up to three spaces of indent, and a tab or nothing after
  // the `##`, as the same level-2 heading; parseChangelog groups only on a line
  // that starts `## `, so ` ## 2020-01-01` rendered as a date the ordering never
  // saw (#1279 review). Such a line is refused, since the file writes `## `.
  // And EVERY heading's date is ordered, not only a heading with receipts under
  // it: an empty `## 2020-01-01` on top rendered an old date above the newest
  // group and passed, because the receipt groups never held it (#1279 review).
  // The same holds for a SETEXT heading (a line underlined with `-` or `=`),
  // for an ATX heading of any other level, and for any heading or receipt
  // inside a BLOCK CONTAINER (`> `, a list item, deeper indent): each renders,
  // and none is grouped or read by parseChangelog, so its date and its build
  // went unweighed (#1279 review, six shapes in turn). So the class is closed
  // rather than the shapes: every line is stripped of container prefixes —
  // any run of `>`, list markers (`-` `*` `+` `1.` `1)`) and whitespace, nested
  // to any depth — and then
  //   · a stripped line shaped as a heading (ATX `#`…, or a setext `-`/`=`
  //     underline after a non-blank line) must be a bare `## ` line at column
  //     0; the `# ` title on line 1 is the one exception;
  //   · a line carrying a receipt (a pull-request link and a four-part build
  //     stamp) must be a top-level `- ` bullet.
  // It over-fires on purpose: a `-`/`=` line CommonMark would read as a
  // thematic break, or `##` in an indented code block, is refused too, since
  // this file uses neither.
  const stripContainers = (text) => {
    let rest = text;
    for (;;) {
      const next = rest.replace(/^[ \t]*(?:>|[-*+](?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$))/, '');
      if (next === rest) return rest.replace(/^[ \t]+/, '');
      rest = next;
    }
  };
  const RECEIPT_LINK = /\[#\d+\]\([^)\s]*\/pull\/\d+\)/;
  const RECEIPT_STAMP = /`\d+\.\d+\.\d+(?:-[A-Za-z]+\.\d+)?\.\d+`/;
  let newerHeading = null;
  let priorContent = '';
  const lines = markdown.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const content = stripContainers(line);
    const prior = priorContent;
    priorContent = content;
    if (/^#{1,6}(?:[ \t]|$)/.test(content) && !line.startsWith('## ') && !(index === 0 && line.startsWith('# '))) {
      throw new Error(`check-order: heading '${line}' is not written as a bare '## ' group heading at the start of the line — it renders as a heading this file does not group on, so the receipts under it would be dated by the heading above`);
    }
    if (/^(?:=+|-+)[ \t]*$/.test(content) && prior.trim() !== '') {
      throw new Error(`check-order: line '${line}' underlines '${prior}' as a setext heading, which this file does not use — a date is a '## ' heading, and the receipts under this one would be dated by the heading above`);
    }
    if (RECEIPT_LINK.test(line) && RECEIPT_STAMP.test(line) && !line.startsWith('- ')) {
      throw new Error(`check-order: line '${line}' carries a receipt but is not a top-level '- ' bullet, so no check would read its build`);
    }
    if (!line.startsWith('## ')) continue;
    const heading = line.slice(3).trim();
    const date = heading.match(RELEASE_HEADING)?.[2] ?? heading.match(DATE_HEADING)?.[1];
    if (!date) {
      throw new Error(`check-order: heading '${line}' is neither a date group ('## YYYY-MM-DD') nor a release heading ('## X.Y.Z — YYYY-MM-DD', em-dash)`);
    }
    if (!realCalendarDate(date)) throw new Error(`check-order: heading '${line}' names ${date}, which is not a calendar date`);
    if (newerHeading && date > newerHeading.date) {
      throw new Error(`check-order: heading '${line}' sits below '${newerHeading.line}' but is newer — headings run newest first, with or without receipts under them`);
    }
    newerHeading = { line, date };
    checks++;
  }
  const entries = parseChangelog(markdown, { currentOrdinal, currentRelease, projecting: false, pending });
  checks += entries.length;
  // PENDING RECEIPTS ARE SHAPE-CHECKED AND NOT ORDERED. A receipt whose pull
  // request has landed or is landing on dev, and whose stamp build-stamp has not
  // yet re-pointed, carries the box of its own branch. Ordered against the newer
  // receipts above and below it, that stale stamp reads as a rise, though the
  // merge is about to fix it. So a pending receipt must still be a bullet, a
  // link and a well-formed stamp of this release (the shape checks above and
  // below), but it is left out of the ceiling, the within-date and the
  // cross-group comparisons, as both the higher and the lower party. It is named
  // on every run, so the exemption is visible, never silent.
  const pendingSet = new Set(pending.map(String));
  const exempt = [];
  for (const e of entries) {
    if (!pendingSet.has(String(e.pullRequest))) continue;
    const m = STAMP.exec(e.build);
    if (!m || stampKey(m[1], Number(m[2])) === null) {
      throw new Error(`check-order: pending #${e.pullRequest} is stamped \`${e.build}\`, not a build — a pending receipt is still shape-checked`);
    }
    // Compared as versions, as stampVerdict and the ordering compare them: a leading
    // zero (`00.7.1`) is the same release, and a pre-release tag must match the box's.
    if (!sameRelease(m[1], currentRelease)) {
      throw new Error(`check-order: pending #${e.pullRequest} is stamped release ${m[1]}; buildordinal.json is ${currentRelease} — a pending receipt is still shape-checked`);
    }
    exempt.push(e);
  }
  const judged = pendingSet.size ? entries.filter((e) => !pendingSet.has(String(e.pullRequest))) : entries;
  // NO RECEIPT NEWER THAN THE NEWEST BUILD. parseChangelog bounds only receipts
  // of the current release, so `0.8.0.3` under a `0.7.1` tree was never weighed
  // and named a build of a release that does not exist yet (#1279 review). Every
  // ordered stamp is held under buildordinal.json's own release and ordinal. A
  // legacy `-rc` stamp sorts below a release-scoped one of its candidate, so the
  // same comparison is safe for it.
  const ceilingKey = stampKey(currentRelease, currentOrdinal);
  if (ceilingKey === null) throw new Error(`check-order: buildordinal.json's ${currentRelease}.${currentOrdinal} is not a build this tool can order`);
  for (const e of judged) {
    const m = e.build.match(STAMP);
    const key = m ? stampKey(m[1], Number(m[2])) : null;
    if (key !== null && compareStamps(key, ceilingKey) > 0) {
      throw new Error(`check-order: #${e.pullRequest} cites \`${e.build}\`, past buildordinal.json's ${currentRelease}.${currentOrdinal} — a receipt cannot name a build that has not happened`);
    }
  }
  // PROSE STAMPS DO NOT BREAK A CHAIN. A receipt whose stamp is prose has no
  // build to order, so it is stepped over rather than ending the comparison:
  // each stamped receipt is weighed against the nearest STAMPED one above it in
  // its date, and each stamped group against the nearest stamped group above it
  // (parseChangelog compares only adjacent groups, so a prose-only group
  // between two stamped ones hid an inversion across it — #1279 review).
  const keyOf = (build) => { const m = build.match(STAMP); return m ? stampKey(m[1], Number(m[2])) : null; };
  const rises = [];
  let above = null;
  for (const below of judged) {
    if (above && above.date !== below.date) above = null;
    const older = keyOf(below.build);
    if (older === null) continue;
    if (above) {
      const newer = keyOf(above.build);
      if (compareStamps(older, newer) > 0) {
        if (below.date < WITHIN_DATE_FROM) rises.push(riseName(above, below));
        else throw new Error(`check-order: build rises within ${below.date}: #${below.pullRequest} cites \`${below.build}\` below #${above.pullRequest}'s \`${above.build}\` — receipts run newest first inside a date too`);
      }
    }
    above = below;
  }
  const groups = [];
  for (const e of judged) {
    if (!groups.length || groups[groups.length - 1].group !== e.group) groups.push({ group: e.group, stamps: [] });
    const key = keyOf(e.build);
    if (key !== null) groups[groups.length - 1].stamps.push({ build: e.build, key });
  }
  let newerGroup = null;
  for (const g of groups) {
    if (!g.stamps.length) continue;
    if (newerGroup) {
      const highestOld = g.stamps.reduce((a, b) => (compareStamps(a.key, b.key) >= 0 ? a : b));
      const lowestNew = newerGroup.stamps.reduce((a, b) => (compareStamps(a.key, b.key) <= 0 ? a : b));
      if (compareStamps(highestOld.key, lowestNew.key) > 0) {
        throw new Error(`check-order: build runs backward across groups: '${g.group}' cites \`${highestOld.build}\`, newer stamped group '${newerGroup.group}' cites \`${lowestNew.build}\` — an older merge cannot ship a newer build`);
      }
    }
    newerGroup = g;
  }
  // THE PIN IS THE PAIRS, NOT THEIR COUNT. A count alone let a receipt
  // backfilled into an old date AT an existing rise swap that rise for a new
  // one (337 → 342 became 337 → 343) and leave the total unchanged (#1279
  // review). Each grandfathered rise is named by its date and both receipts, and
  // the set found must equal the pin exactly.
  const pinned = new Set(GRANDFATHERED_RISES);
  const found = new Set(rises);
  const unpinned = rises.filter((x) => !pinned.has(x));
  const gone = GRANDFATHERED_RISES.filter((x) => !found.has(x));
  if (unpinned.length || gone.length || rises.length !== GRANDFATHERED_RISES.length) {
    throw new Error(`check-order: the within-date rises before ${WITHIN_DATE_FROM} do not match GRANDFATHERED_RISES pins`
      + (unpinned.length ? ` — not pinned: ${unpinned.join('; ')}` : '')
      + (gone.length ? ` — pinned but no longer present: ${gone.join('; ')}` : '')
      + ' — a rise written into an old date is refused like any other; if one was repaired, remove its pin in the same change');
  }
  return { entries, checks: checks + 1, pending: exempt };
}

// The plants are FILE BYTES: each writes a CHANGELOG.md and buildordinal.json
// into an empty root and runs this tool whole against it (`--root`), as CI does.
// The corpus owns its headings and receipts. Only the explicit grandfathered
// rise pins are imported into its historical tail, so editorial changes to
// CHANGELOG.md cannot remove a plant site or accidentally mask a known-bad.
//
// THE CORPUS RUNS TWICE: against buildordinal.json as it stands, and against the
// same file with the release cut to the next major at ordinal 1 — the tree the
// day a version ships. Every plant is built from what the file holds rather than
// from the current release, and the second pass is what proves it: a plant that
// needed stamps of the current release in an old group went red on exactly the
// 1.0.0 cut this mode must survive (#1279 review).
async function orderSelftest() {
  const ordinalFile = readFileSync(resolve(ROOT, 'buildordinal.json'), 'utf8');
  const parsed = JSON.parse(ordinalFile);
  const major = Number(String(parsed.release).split('.')[0]);
  const bumped = JSON.stringify({ ...parsed, release: `${major + 1}.0.0`, ordinal: 1 }, null, 2);
  let caught = 0, total = 0;
  for (const [label, file] of [['as built', ordinalFile], [`release cut to ${major + 1}.0.0`, bumped]]) {
    console.log(`-- check-order corpus, buildordinal.json ${label}`);
    const pass = await orderCorpus(file);
    caught += pass.caught; total += pass.total;
  }
  return { caught, total };
}

async function orderCorpus(ordinalFile) {
  const { ordinal: built, release: rel } = JSON.parse(ordinalFile);
  // ROOM FOR A RISE UNDER THE CEILING. Every plant runs against buildordinal.json
  // one build further on, so `${rel}.${n + 1}` is newer than `${rel}.${n}` and
  // still names a build that exists. A later release names none: the check
  // bounds every stamp by buildordinal.json, not only the current release's.
  // ROOM FOR A FALL TOO. Right after a release cut the box restarts at ordinal
  // 0 (version-advance.yml), and the stale-receipt plants stamp `${rel}.${n - 1}`;
  // at 0 that is `-1`, not a build, and the corpus went red on its own shape
  // (2026-11-07, 0.7.5.0). The corpus box is this selftest's own file, so it
  // stands at least one build in: the plants' arithmetic, not the tree's box,
  // is what the corpus proves.
  const n = Math.max(1, built);
  const roomy = JSON.stringify({ ...JSON.parse(ordinalFile), ordinal: n + 1 }, null, 2);
  const next = `${Number(rel.split('.')[0]) + 1}.0.0`;
  const r = (pr, ord, rl = rel) => `- **P${pr}** ([#${pr}](https://github.com/cehinds/AshenSpire/pull/${pr}), \`${rl}.${ord}\`).`;
  const rv = (pr, build) => `- **P${pr}** ([#${pr}](https://github.com/cehinds/AshenSpire/pull/${pr}), \`${build}\`).`;
  const history = new Map();
  for (const rise of GRANDFATHERED_RISES) {
    const pair = rise.match(/^(\S+) #(\d+) (\S+) < #(\d+) (\S+)$/);
    if (!pair) throw new Error(`check-order selftest: malformed grandfathered pin ${rise}`);
    const [, date, abovePr, aboveBuild, belowPr, belowBuild] = pair;
    const rows = history.get(date) || [];
    const above = rv(abovePr, aboveBuild);
    // Consecutive rises can share a receipt (A < B < C); write B only once.
    if (rows.at(-1) !== above) rows.push(above);
    rows.push(rv(belowPr, belowBuild));
    history.set(date, rows);
  }
  const firstPin = GRANDFATHERED_RISES[0].match(/^(\S+) #\d+ (\S+) < #\d+ (\S+)$/);
  const oldDate = `\n## ${firstPin[1]}\n\n`;
  const oldLow = { build: firstPin[2] }, oldHigh = { build: firstPin[3] };
  const real = `# Changelog ordering fixture\n\n## 2098-01-01\n\n${r(989999, n)}\n${rv(989998, oldHigh.build)}\n\n`
    + [...history].map(([date, rows]) => `## ${date}\n\n${rows.join('\n')}\n`).join('\n');
  // Validate the control first: all required pins must be present and no
  // accidental rise may have been introduced while assembling the fixture.
  checkOrder(real, { currentOrdinal: n + 1, currentRelease: rel });
  const at = real.indexOf('\n## ');
  const top = (block) => `${real.slice(0, at)}\n${block}\n${real.slice(at)}`;
  // A grandfathered rise SWAPPED for a new one: the pinned pair's lower build,
  // then a receipt tying the higher one written between them. The count of
  // rises is unchanged; the pair is not.
  const pin = GRANDFATHERED_RISES[0]?.match(/^\S+ #\d+ \S+ < #(\d+) (\S+)$/);
  const pinLine = pin && real.split('\n').find((l) => l.includes(`[#${pin[1]}](`));
  if (!pinLine) throw new Error('check-order selftest: grandfathered fixture is missing its pinned receipt');
  const plants = [
    ['date group above a newer one', top(`## 2020-01-01\n\n${r(990001, n)}\n`), null, 'newest first'],
    ['release heading dated older than the group below it', top(`## 1.0.0 — 2020-01-01\n\n${r(990001, n)}\n`), null, 'newest first'],
    ['build rising within a date', top(`## 2099-01-01\n\n${r(990001, n)}\n${r(990002, n + 1)}\n`), null, 'build rises within 2099-01-01'],
    // Two groups sharing a date are ordered by the cross-group rule, which a
    // release heading must not slip past.
    ['release heading and date group sharing a date, build rising', top(`## 1.0.0 — 2099-01-01\n\n${r(990001, n)}\n\n## 2099-01-01\n\n${r(990002, n + 1)}\n`), null, 'an older merge cannot ship a newer build'],
    // The group's own lowest then highest build, on top of it: one more rise,
    // and the group's range — so every cross-group rule — unchanged.
    ['rise written into a grandfathered date', real.replace(oldDate, (m) => `${m}${rv(990001, oldLow.build)}\n${rv(990002, oldHigh.build)}\n`), null, 'GRANDFATHERED_RISES pins'],
    // A prose-stamped receipt between two stamped ones, and a prose-only group
    // between two stamped groups, must not hide the inversion across them.
    ['rise in a grandfathered date swapped for a new one, count unchanged', real.replace(pinLine, `${rv(990001, pin[2])}\n${pinLine}`), null, 'not pinned: '],
    ['build rising within a date across a prose-stamped receipt', top(`## 2099-01-01\n\n${r(990001, n)}\n${rv(990002, 'evidence-only')}\n${r(990003, n + 1)}\n`), null, 'build rises within 2099-01-01'],
    ['build rising across a prose-only group', top(`## 2099-01-03\n\n${r(990001, n)}\n\n## 2099-01-02\n\n${rv(990002, 'evidence-only')}\n\n## 2099-01-01\n\n${r(990003, n + 1)}\n`), null, 'runs backward across groups'],
    ['receipt past buildordinal.json spelling the release with a leading zero', top(`## 2099-01-01\n\n${r(990001, n + 2, `0${rel}`)}\n`), null, 'a receipt cannot name a build that has not happened'],
    ['receipt one build past buildordinal.json (the allowance is --write\'s, not the check\'s)', top(`## 2099-01-01\n\n${r(990001, n + 2)}\n`), null, 'a receipt cannot name a build that has not happened'],
    ['receipt citing a later release than buildordinal.json\'s', top(`## 2099-01-01\n\n${r(990001, 0, next)}\n`), null, 'a receipt cannot name a build that has not happened'],
    ['heading indented one space (Markdown still renders it)', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m} ## 2020-01-01\n\n${r(990001, n)}\n\n`), null, 'bare \'## \' group heading'],
    ['heading written with a tab after the hashes', top(`##\t2020-01-01\n\n${r(990001, n)}\n`), null, 'bare \'## \' group heading'],
    ['setext date heading under a real group', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}2020-01-01\n----------\n\n${r(990001, n)}\n\n`), null, 'as a setext heading'],
    ['setext level-1 date heading under a real group', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}2020-01-01\n===\n\n${r(990001, n)}\n\n`), null, 'as a setext heading'],
    ['level-3 date heading under a real group', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}### 2020-01-01\n\n${r(990001, n)}\n\n`), null, 'bare \'## \' group heading'],
    ['heading inside a block quote', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}> ## 2020-01-01\n>\n> ${r(990001, n)}\n\n`), null, 'bare \'## \' group heading'],
    ['receipt inside a block quote, naming a build that does not exist', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}> ${r(990001, 999, '9.9.9')}\n\n`), null, 'not a top-level \'- \' bullet'],
    ['heading inside a list item', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}- ## 2020-01-01\n\n`), null, 'bare \'## \' group heading'],
    ['heading inside a block quote inside an ordered list item', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}1. > ## 2020-01-01\n\n`), null, 'bare \'## \' group heading'],
    ['heading indented four spaces under a list item', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}${r(990001, n)}\n\n    ## 2020-01-01\n\n`), null, 'bare \'## \' group heading'],
    ['receipt nested as a sub-bullet', real.replace(/\n## (\d{4}-\d{2}-\d{2})\n\n/, (m) => `${m}  ${r(990001, 999, '9.9.9')}\n\n`), null, 'not a top-level \'- \' bullet'],
    ['empty date heading above the newest group', top(`## 2020-01-01\n`), null, 'headings run newest first'],
    ['release heading with a hyphen, not an em-dash', top(`## 1.0.0 - 2099-01-01\n\n${r(990001, n)}\n`), null, 'neither a date group'],
    ['release heading with a two-part version', top(`## 1.0 — 2099-01-01\n\n${r(990001, n)}\n`), null, 'neither a date group'],
    ['release heading with no date', top(`## 1.0.0\n\n${r(990001, n)}\n`), null, 'neither a date group'],
    ['date that is not on the calendar', top(`## 2099-02-30\n\n${r(990001, n)}\n`), null, 'not a calendar date'],
    ['no buildordinal.json to weigh receipts against', real, 'absent', 'buildordinal.json gave no ordinal'],
  ];
  // Must PASS: a release heading on top, a receipt AT buildordinal.json's
  // ordinal, a build one past it (the room every plant runs with), a tie, and a
  // descent inside the one date. (A descent ACROSS releases inside a date is
  // proven by the fixture's modern date, which descends into a historical stamp.)
  const good = top(`## 1.0.0 — 2099-01-02\n\n${r(990001, n + 1)}\n${r(990002, n + 1)}\n${r(990003, n)}\n\n## 2099-01-01\n\n${r(990004, n)}\n`);
  // The scope blocks print on every exit, so the tail of the output is never the
  // reason; the one line that names it is.
  const redLine = (out) => out.split('\n').find((l) => /RED —|Error:/.test(l)) ?? '(no red line)';
  let caught = 0;
  const runAt = (markdown, ordinal, extra = []) => {
    const parent = mkdtempSync(join(tmpdir(), 'about-changelog-order-'));
    try {
      writeFileSync(join(parent, 'CHANGELOG.md'), markdown);
      if (ordinal !== 'absent') writeFileSync(join(parent, 'buildordinal.json'), roomy);
      const child = spawnSync(process.execPath, [SCRIPT, '--root', parent, '--check-order', ...extra], { encoding: 'utf8', timeout: 60000 });
      return { code: child.status, out: `${child.stdout || ''}\n${child.stderr || ''}` };
    } finally { rmSync(parent, { recursive: true, force: true }); }
  };
  for (const [name, markdown, ordinal, expect] of plants) {
    const { code, out } = runAt(markdown, ordinal);
    if (code !== 0 && out.includes(expect)) { caught++; console.log(`CAUGHT ${name}`); }
    else { console.error(`MISS ${name}: exit=${code}; expected ${expect}; said: ${redLine(out)}`); process.exitCode = 1; }
  }
  const pass = runAt(good, null);
  if (pass.code === 0) { caught++; console.log('CAUGHT (inverted) a planted 1.0.0 release heading, a receipt at the ordinal, a tie and a descent pass'); }
  else { console.error(`MISS legitimate release heading refused: exit=${pass.code}; said: ${redLine(pass.out)}`); process.exitCode = 1; }
  // THE PENDING EXEMPTION. A stale-stamped pending receipt on top of the newest
  // date must pass with --pending, and the same file must still fail without it.
  // A pending receipt that is not a build, or that cites another release, still
  // fails. A non-pending rise still fails while another receipt is pending.
  const PEND = ['--pending', '990001'];
  const pendingPlants = [
    // [name, markdown, args, expected: null (must pass) or a substring of the red line]
    ['pending stale receipt above a newer one in its date passes with --pending', top(`## 2099-01-01\n\n${r(990001, n)}\n${r(990002, n + 1)}\n`), PEND, null],
    ['the same receipt without --pending is still a rise', top(`## 2099-01-01\n\n${r(990001, n)}\n${r(990002, n + 1)}\n`), [], 'build rises within 2099-01-01'],
    ['pending stale receipt across a date group passes with --pending', top(`## 2099-01-01\n\n${r(990001, n - 1)}\n`), PEND, null],
    ['the same receipt across a date group without --pending runs backward', top(`## 2099-01-01\n\n${r(990001, n - 1)}\n`), [], 'build runs backward'],
    ['pending receipt past buildordinal.json passes with --pending (exempt from the ceiling)', top(`## 2099-01-01\n\n${r(990001, n + 2)}\n`), PEND, null],
    ['pending receipt with a malformed stamp still fails', top(`## 2099-01-01\n\n${rv(990001, 'evidence-only')}\n${r(990002, n)}\n`), PEND, 'a pending receipt is still shape-checked'],
    ['pending receipt citing another release still fails', top(`## 2099-01-01\n\n${r(990001, 0, next)}\n`), PEND, 'a pending receipt is still shape-checked'],
    ['pending receipt with a leading zero on the same release passes with --pending', top(`## 2099-01-01\n\n${r(990001, n, `0${rel}`)}\n${r(990002, n + 1)}\n`), PEND, null],
    ['a non-pending rise still fails while another receipt is pending', top(`## 2099-01-01\n\n${r(990001, n)}\n${r(990003, n)}\n${r(990002, n + 1)}\n`), PEND, 'build rises within 2099-01-01'],
  ];
  for (const [name, markdown, args, expect] of pendingPlants) {
    const { code, out } = runAt(markdown, null, args);
    if (expect === null) {
      if (code === 0) { caught++; console.log(`CAUGHT ${name}`); }
      else { console.error(`MISS ${name}: exit=${code}; said: ${redLine(out)}`); process.exitCode = 1; }
    } else if (code !== 0 && out.includes(expect)) { caught++; console.log(`CAUGHT ${name}`); }
    else { console.error(`MISS ${name}: exit=${code}; expected ${expect}; said: ${redLine(out)}`); process.exitCode = 1; }
  }
  return { caught, total: plants.length + 1 + pendingPlants.length };
}
// Compact generated JS data keeps the standalone pack small; authored sources stay readable.
function generatedText(entries) {
  const packed = catalogJSONExpression(entries);
  const decoderImport = packed.encoded ? "import { DecodeCatalogJSON as decodeCatalogJSON } from '../config/catalogJson.js';\n" : '';
  return `// GENERATED from /CHANGELOG.md by tools/about-changelog.mjs --write.\n// Do not edit: the focused check refuses any drift from the authoritative Markdown.\n\n${decoderImport}export const GENERATED_CHANGELOG = Object.freeze(${packed.expression});\n`;
}

async function generatedEntries() {
  return (await import(`${pathToFileURL(GENERATED).href}?t=${Date.now()}`)).GENERATED_CHANGELOG;
}

function currentOrdinal() {
  try { return JSON.parse(readFileSync(resolve(ROOT, 'buildordinal.json'), 'utf8')).ordinal; }
  catch { return undefined; } // absent in a plant root; the other #310 checks still run
}

/** The release the current ordinal counts within — the ceiling's scope. */
function currentRelease() {
  try { return JSON.parse(readFileSync(resolve(ROOT, 'buildordinal.json'), 'utf8')).release ?? null; }
  catch { return null; }
}

async function checkProjection() {
  const expected = parseChangelog(readFileSync(OWNER, 'utf8'), { currentOrdinal: currentOrdinal(), currentRelease: currentRelease() });
  const got = await generatedEntries();
  if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error('generated changelog drifted from CHANGELOG.md; run --write');
  return expected;
}

async function browserRoute(entries, {
  artifact = false,
  shape = PHONE,
  screenshotDir = null,
} = {}) {
  const { server, port } = await serve({ root: ROOT, port: 8239, open: false });
  // The same candidate list tools/uprightgate.mjs uses (BROWSERS): env override
  // first, then the Linux runner and container paths, then Windows and macOS.
  // The old list was $CHROME plus two Windows paths — on a Linux runner with
  // $CHROME unset it could never find a browser (#498, run 296).
  const browserPath = [
    process.env.CHROME,
    '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((candidate) => candidate && existsSync(candidate));
  if (!browserPath) { server.close(); throw new Error('UNKNOWN: no Chrome/Edge found for real-browser check'); }
  let browser;
  try {
    browser = await launchBrowser({ prefix: 'about-change-', browser: browserPath, headless: '--headless=new', timeoutMs: 20000 });
    const portCdp = Number(new URL(browser.wsUrl.replace(/^ws:/, 'http:')).port);
    let tabs;
    for (let i = 0; i < 100; i++) {
      try { tabs = await (await fetch(`http://127.0.0.1:${portCdp}/json/list`)).json(); if (tabs.length) break; } catch { /* retry */ }
      await new Promise((ok) => setTimeout(ok, 100));
    }
    const socket = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
    await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
    let id = 0; const waiting = new Map();
    socket.onmessage = (message) => {
      const data = JSON.parse(message.data);
      if (data.id != null && waiting.has(data.id)) {
        const pair = waiting.get(data.id); waiting.delete(data.id);
        data.error ? pair.no(new Error(data.error.message)) : pair.ok(data.result);
      }
    };
    const send = (method, params = {}) => new Promise((ok, no) => {
      const next = ++id; waiting.set(next, { ok, no }); socket.send(JSON.stringify({ id: next, method, params }));
    });
    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'browser evaluation failed');
      return result.result.value;
    };
    const until = async (expression, label, timeoutMs = 12000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await evaluate(expression)) return;
        await new Promise((ok) => setTimeout(ok, 100));
      }
      const body = await evaluate('document.body?.innerText?.slice(0, 800) || "<empty body>"');
      const location = await evaluate('({ href: location.href, readyState: document.readyState })');
      throw new Error(`${label}; location=${JSON.stringify(location)}; body=${JSON.stringify(body)}`);
    };
    await send('Page.enable'); await send('Runtime.enable'); await send('Accessibility.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: shape.width, height: shape.height, deviceScaleFactor: 1, mobile: shape.mobile,
    });
    const entry = `${artifact ? '/build/AshenSpire.html' : '/'}?shot=title`;
    const navigation = await send('Page.navigate', { url: `http://127.0.0.1:${port}${entry}` });
    if (navigation.errorText) throw new Error(`Settings navigation failed: ${navigation.errorText}`);
    // The standalone includes its artwork and needs longer to parse on a busy
    // machine. Keep the shorter interaction deadline after the page has loaded.
    await until('document.readyState === "complete" && !!document.querySelector("#settings")', 'title Settings control is unreachable', 60000);
    const title = await evaluate(`(() => ({
      settingsCount: document.querySelectorAll('.title-menu #settings').length,
      changelogTopLevel: [...document.querySelectorAll('.title-menu button')].some((button) => /changelog/i.test(button.textContent)),
      titleText: document.querySelector('.as-titlemenu .tm-name, .title-big')?.textContent?.trim()
    }))()`);
    if (title.settingsCount !== 1 || title.changelogTopLevel || title.titleText !== 'ASHEN SPIRE') {
      throw new Error(`title route changed (${JSON.stringify(title)})`);
    }
    await evaluate('document.querySelector("#settings").click()');
    await until('!!document.querySelector(".settings-modal .set-tab[data-member=\\"Advanced\\"]")', 'Settings modal or Advanced tab is unreachable');
    await evaluate('document.querySelector(".settings-modal .set-tab[data-member=\\"Advanced\\"]").click()');
    await until('!!document.querySelector(".settings-modal [data-advanced-group=\\"About\\"]")', 'About section is unreachable');
    await evaluate('document.querySelector(".settings-modal [data-advanced-group=\\"About\\"]").click()');
    await until('!!document.querySelector(".settings-modal .about-ai")', 'About disclosure did not mount');
    const aboutState = await evaluate(`(() => {
      const host = document.querySelector('.settings-modal');
      const sourceLink = host.querySelector('.about-debug-version');
      return {
        disclosureBlocks: host.querySelectorAll('.about-block').length,
        hasCopy: !!host.querySelector('.about-copy'),
        source: { href: sourceLink?.href, target: sourceLink?.target, rel: sourceLink?.rel }
      };
    })()`);
    await evaluate('document.querySelector(".settings-modal [data-advanced-group=\\"Changelog\\"]").click()');
    await until('!!document.querySelector(".settings-modal .about-changelog details.about-change summary")', 'Changelog did not mount');
    const initial = await evaluate(`(() => {
      const host = document.querySelector('.settings-modal');
      const all = [...host.querySelectorAll('details.about-change')];
      const summary = all[0]?.querySelector('summary');
      if (summary) summary.focus();
      return {
        count: all.length,
        initiallyClosed: all.every((item) => !item.open),
        minHeight: summary ? parseFloat(getComputedStyle(summary).minHeight) : null,
        summaryName: summary?.textContent?.trim().replace(/\\s+/g, ' ') || '',
        summaryTabIndex: summary?.tabIndex,
        hasDone: !!host.querySelector('#set-close'),
        changeLinks: [...host.querySelectorAll('a.about-change-pr')].map((link) => ({ href: link.href, target: link.target, rel: link.rel })),
        changeInert: host.querySelectorAll('span.about-change-pr').length,
        source: ${JSON.stringify(aboutState.source)},
        disclosureBlocks: ${JSON.stringify(aboutState.disclosureBlocks)},
        hasCopy: ${JSON.stringify(aboutState.hasCopy)}
      };
    })()`);
    if (!initial.summaryName || initial.summaryTabIndex !== 0) throw new Error(`changelog summary is not keyboard reachable (${JSON.stringify(initial)})`);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const afterKeyboard = await evaluate(`(() => ({
      keyboardOpened: document.querySelector('details.about-change').open,
      focusedSummary: document.activeElement === document.querySelector('details.about-change summary')
    }))()`);
    const summaryObject = await send('Runtime.evaluate', {
      expression: 'document.querySelector("details.about-change summary")', returnByValue: false,
    });
    const ax = await send('Accessibility.getPartialAXTree', {
      objectId: summaryObject.result.objectId, fetchRelatives: false,
    });
    const axNode = ax.nodes?.[0];
    const axExpanded = axNode?.properties?.find((property) => property.name === 'expanded')?.value?.value;
    const axFocused = axNode?.properties?.find((property) => property.name === 'focused')?.value?.value;
    const contexts = artifact ? {
      pages: true,
      releaseHasLink: !!initial.source.href,
      releaseChangelogHasLink: initial.changeLinks.length > 0,
    } : await evaluate(`(async () => {
      const { shouldLinkDebugVersion, shouldLinkChangelog } = await import('/src/ui/screens/about.js');
      return {
        pages: shouldLinkDebugVersion({ runPath: 'standalone file', locationLike: { protocol: 'https:', hostname: 'cehinds.github.io' } }),
        releaseHasLink: shouldLinkDebugVersion({ runPath: 'standalone file', locationLike: { protocol: 'file:', hostname: '' } }),
        releaseChangelogHasLink: shouldLinkChangelog({ runPath: 'standalone file', locationLike: { protocol: 'file:', hostname: '' } })
      };
    })()`);
    const failures = [];
    if (initial.count !== entries.length) failures.push(`rendered ${initial.count}/${entries.length} entries`);
    if (!initial.initiallyClosed) failures.push('an entry starts expanded');
    if (!afterKeyboard.keyboardOpened || !afterKeyboard.focusedSummary) failures.push(`summary keyboard activation failed (${JSON.stringify(afterKeyboard)})`);
    if (!Number.isFinite(initial.minHeight) || initial.minHeight < 44) failures.push(`mobile summary target is ${initial.minHeight}px`);
    if (!axNode?.name?.value || axExpanded !== true || axFocused !== true) failures.push(`summary accessibility state failed (${JSON.stringify({ role: axNode?.role?.value, name: axNode?.name?.value, expanded: axExpanded, focused: axFocused })})`);
    if (!initial.disclosureBlocks || !initial.hasCopy || !initial.hasDone) failures.push('existing About content or Done navigation was lost');
    if (!artifact && (initial.source.href?.replace(/\/$/, '') !== REPO || initial.source.target !== '_blank' || !initial.source.rel.includes('noopener'))) failures.push('source debug link is missing or unsafe');
    if (artifact && initial.source.href) failures.push('release standalone gained repository link');
    if (!artifact && (initial.changeLinks.length !== entries.length || initial.changeInert !== 0
      || initial.changeLinks.some((link) => !link.href.startsWith(`${REPO}/pull/`) || link.target !== '_blank' || !link.rel.includes('noopener')))) {
      failures.push('development changelog links are missing or unsafe');
    }
    if (artifact && (initial.changeLinks.length !== 0 || initial.changeInert !== entries.length)) failures.push('release standalone changelog gained navigable anchor');
    if (!contexts.pages) failures.push('Pages development bundle has no repository link');
    if (contexts.releaseHasLink) failures.push('release file silently gained repository link');
    if (contexts.releaseChangelogHasLink) failures.push('release standalone changelog gained navigable anchor');
    if (failures.length) throw new Error(failures.join('; '));
    if (screenshotDir) {
      await evaluate(`(() => {
        document.querySelector('details.about-change summary').scrollIntoView({ block: 'center' });
        const label = document.createElement('div');
        label.id = 'about-evidence-label';
        label.textContent = ${JSON.stringify(`ISSUE #189 · ${shape.tag.toUpperCase()} · SOURCE`)};
        label.style.cssText = 'position:fixed;right:8px;top:8px;z-index:2147483647;padding:7px 10px;background:#070806;color:#ead79d;border:1px solid #ad9151;font:700 12px/1.2 system-ui;letter-spacing:.08em';
        document.body.appendChild(label);
      })()`);
      await new Promise((ok) => setTimeout(ok, 150));
      const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
      writeFileSync(resolve(screenshotDir, `about-changelog-${shape.tag}.png`), Buffer.from(shot.data, 'base64'));
      await evaluate('document.querySelector("#about-evidence-label")?.remove()');
    }
    await evaluate('document.querySelector("#set-close").click()');
    await until('!!document.querySelector(".set-export-body") || !document.querySelector(".settings-modal")', 'Done did not return to title');
    await evaluate(`(() => {
      const prompt = document.querySelector('.set-export-body')?.closest('[role="dialog"]');
      [...(prompt?.querySelectorAll('button') || [])].find(button => button.textContent.trim() === 'Not now')?.click();
    })()`);
    await until('!document.querySelector(".settings-modal") && !!document.querySelector(".title-screen #settings")', 'Done did not return to title');
    socket.close();
  } finally {
    if (browser) await browser.close();
    await new Promise((ok) => server.close(ok));
  }
}

async function browserCheck(entries, { sourceOnly = false, screenshotDir = null } = {}) {
  await browserRoute(entries, { shape: PHONE, screenshotDir });
  if (screenshotDir) await browserRoute(entries, { shape: DESKTOP, screenshotDir });
  if (!sourceOnly) {
    if (!existsSync(BUILD)) throw new Error('selected standalone root is missing: build/AshenSpire.html');
    await browserRoute(entries, { artifact: true, shape: PHONE });
  }
}

async function selftest() {
  const good = parseChangelog(readFileSync(OWNER, 'utf8'), { currentOrdinal: currentOrdinal(), currentRelease: currentRelease() });
  const parserPlants = [
    ['malformed receipt', '- **No metadata**'],
    ['mismatched PR', '- **Mismatch** ([#1](https://github.com/cehinds/AshenSpire/pull/2), `0.4.0.1`).'],
    ['duplicate ID', '- **A** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`).\n- **B** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.2`).'],
  ];
  let caught = 0;
  for (const [name, body] of parserPlants) {
    try { parseChangelog(`# Test\n\n## 2026-08-20\n\n${body}\n`); console.error(`MISS ${name}`); }
    catch { caught++; console.log(`CAUGHT ${name}`); }
  }

  // #310 plants: the ordinal column can refuse. EVERY entry below must be
  // CAUGHT; the inverted case after the loop proves the shapes the real file
  // uses (within-group ascent, a shared ordinal across groups, a prose stamp)
  // still PASS. The header said "Four" while the list held seven — a count
  // spelled beside a corpus instead of read from it, which is the defect #579
  // fixed in buildversion-selftest and which had a second copy right here.
  // Rises where an inverted case is actually counted, so the census below reads
  // the corpus instead of spelling it — and EXPECTED_INVERTED stays a literal
  // beside it, because `inverted++` sits on the same statement as `caught++`.
  // Derived alone, that term is a TAUTOLOGY: the census `caught !== grandTotal`
  // can never fire for it, so an inverted case that stops running is invisible.
  // Measured: stubbing that line reports `OK — 68 known-bads, 68 caught` at
  // exit 0 without this declaration, and exit 1 with it.
  const EXPECTED_INVERTED = 1;
  let inverted = 0;
  const receipt = (pr, stamp) => `- **E${pr}** ([#${pr}](https://github.com/cehinds/AshenSpire/pull/${pr}), \`${stamp}\`).`;
  const ordinalPlants = [
    ['version-shaped stamp that is not <release>.<ordinal>', `## 2026-08-20\n\n${receipt(1, '0.4.77')}\n`, {}],
    ['pre-release stamp with no ordinal (the tag must not be read as one)', `## 2026-08-20\n\n${receipt(1, '0.5.0-rc.1')}\n`, { currentOrdinal: 5, currentRelease: '0.5.4' }],
    ['pre-release stamp whose ordinal is missing after the tag', `## 2026-08-20\n\n${receipt(1, '0.5.0-rc.1905')}\n`, { currentOrdinal: 5, currentRelease: '0.5.4' }],
    ['ordinal rising into an older group', `## 2026-08-21\n\n${receipt(1, '0.4.0.5')}\n\n## 2026-08-20\n\n${receipt(2, '0.4.0.9')}\n`, {}],
    ['date groups out of order', `## 2026-08-19\n\n${receipt(1, '0.4.0.9')}\n\n## 2026-08-20\n\n${receipt(2, '0.4.0.5')}\n`, {}],
    ['receipt citing a build that does not exist yet', `## 2026-08-20\n\n${receipt(1, '0.4.0.101')}\n`, { currentOrdinal: 100, currentRelease: '0.4.0' }],
    ['receipt two builds ahead even while projecting (one is the rebuild to come; two is not)', `## 2026-08-20\n\n${receipt(1, '0.4.0.102')}\n`, { currentOrdinal: 100, currentRelease: '0.4.0', projecting: true }],
    // THE THREE THE SECOND COPY USED TO LET THROUGH (#579 review). STAMP's
    // shape is looser than the scheme, so each of these matched it, keyed
    // cleanly under the old parallel implementation, and was ordered on a
    // value nobody could defend. Delegating to buildversion refuses them —
    // and they are refused rather than dropped, which is why they are plants
    // and not a quiet gap.
    ['pre-release tag the notation cannot represent (rc.4 and beta.4 would fold to one version)',
      `## 2026-08-20\n\n${receipt(1, '0.5.0-beta.4.1')}\n`, {}],
    ['ordinal past the point a JSON number keeps its digits',
      `## 2026-08-20\n\n${receipt(1, '0.5.4.9007199254740993')}\n`, {}],
    // The pair from the round-9 report: two candidates one apart across the
    // double's integer ceiling. The gate called this transition BACKWARD while
    // this tool called it a rise — two checks certifying opposite answers about
    // one pair of stamps. It is caught here now because both read one rule.
    ['candidates one apart past the safe-integer ceiling, running backward across groups',
      `## 2026-08-21\n\n${receipt(1, '0.5.9007199254740992.3')}\n\n## 2026-08-20\n\n${receipt(2, '0.5.9007199254740993.2')}\n`, {}],
    // A SCOPED CEILING WITH NO SCOPE. `5` means five builds of one release and
    // says nothing about any other, so weighing a receipt against it without
    // naming that release is a question with no referent. It used to answer
    // anyway, and the retained `0.4.0.<ordinal>` line — global receipts that
    // were never candidate-scoped — came out as builds that had not happened.
    //
    // THE ORDINAL HERE IS BELOW THE CEILING ON PURPOSE. The obvious plant uses
    // `0.4.0.1888`, the receipt review named — but that throws either way, the
    // old code for the wrong reason and the new code for the right one, so it
    // proves nothing about this change. Drafted exactly that and caught it only
    // because the pre-fix run came back clean. A receipt UNDER the ceiling is
    // silently accepted by the old form and refused by the new, which is the
    // difference this plant is for.
    ['a release-scoped ceiling given without the release it counts within',
      `## 2026-08-20\n\n${receipt(1, '0.4.0.3')}\n`, { currentOrdinal: 5 }],
  ];
  for (const [name, body, opts] of ordinalPlants) {
    try { parseChangelog(`# Test\n\n${body}`, opts); console.error(`MISS ${name}`); process.exitCode = 1; }
    catch { caught++; console.log(`CAUGHT ${name}`); }
  }
  try {
    parseChangelog(`# Test\n\n## 2026-08-21\n\n${receipt(1, '0.5.0-rc.1.7')}\n${receipt(2, '0.4.0.7')}\n\n## 2026-08-20\n\n${receipt(3, '0.4.0.5')}\n${receipt(4, 'dev artifact; exact BUILD in PR evidence')}\n`, { currentOrdinal: 7, currentRelease: '0.4.0' });
    // The in-PR receipt shape: one build ahead is legal while projecting.
    parseChangelog(`# Test\n\n## 2026-08-21\n\n${receipt(1, '0.5.0-rc.1.8')}\n\n## 2026-08-20\n\n${receipt(3, '0.4.0.5')}\n`, { currentOrdinal: 7, currentRelease: '0.4.0', projecting: true });
    // A LEGACY STAMP FAR ABOVE THE RELEASE-SCOPED CEILING MUST PASS. Its 1956
    // counts in the retired GLOBAL space, which the current counter cannot
    // speak for at all, so the ceiling has to skip it. Nothing exercised that
    // skip: the case above sits AT the ceiling, where the skip and its absence
    // look identical. Consolidating stampKey turned the scheme element from
    // numeric 0 into '0' and the strict test silently went false — legacy
    // receipts stopped being skipped and this receipt was refused as a build
    // that has not happened, with the whole corpus still green (#579 review).
    parseChangelog(`# Test\n\n## 2026-08-20\n\n${receipt(1, '0.5.0-rc.4.1956')}\n`, { currentOrdinal: 5, currentRelease: '0.5.4' });
    // AND THE RETAINED 0.4 LINE, which CHANGELOG.md says "keeps its ordinals,
    // which are that line's own receipts and were never candidate-scoped". Its
    // 1888 dwarfs any release-scoped ceiling and must still pass: the scope
    // names 0.5.4, and a counter for 0.5.4 cannot speak for a 0.4.0 receipt.
    // Nothing exercised a retained 0.4 receipt against a ceiling at all.
    parseChangelog(`# Test\n\n## 2026-08-20\n\n${receipt(1, '0.4.0.1888')}\n`, { currentOrdinal: 5, currentRelease: '0.5.4' });
    caught++; inverted++; console.log('CAUGHT (inverted) legitimate ordinal shapes still parse, legacy global ordinals included');
  } catch (error) {
    console.error(`MISS legitimate shapes refused: ${error.message}`); process.exitCode = 1;
  }
  const { validateChangelog } = await import('../src/content/changelog.js');
  const modelPlants = [
    ['unsafe URL', [{ ...good[0], url: 'https://example.test/not-the-repository' }]],
    ['duplicate model ID', [good[0], { ...good[1], id: good[0].id }]],
  ];
  for (const [name, entries] of modelPlants) {
    try { validateChangelog(entries); console.error(`MISS ${name}`); }
    catch { caught++; console.log(`CAUGHT ${name}`); }
  }
  // Build numbers are deliberately not identities: evidence batches may
  // share one, while their PR-derived stable entry IDs remain distinct.
  try { validateChangelog([good[0], { ...good[1], build: good[0].build }]); console.log('PASS duplicate build accepted with distinct stable IDs'); }
  catch (error) { console.error(`FAIL duplicate build rejected: ${error.message}`); process.exitCode = 1; }
  // A refusal that over-fires on ordinary prose is its own defect. Bracketed words
  // with NO link definition in the file are not a link, and must survive untouched.
  try {
    const [plain] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). The row reads [no reward] and stops there.\n');
    if (plain.detail !== 'The row reads [no reward] and stops there.') throw new Error(`rewrote it to: ${plain.detail}`);
    console.log('PASS bracketed prose with no link definition is accepted unchanged');
  } catch (error) { console.error(`FAIL bracketed prose refused or altered: ${error.message}`); process.exitCode = 1; }
  // …and the normalizer must not invent a match either: internal spacing is only
  // collapsed for COMPARISON, never in the prose the player reads.
  try {
    const [spaced] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). It reads [the   guide] and stops.\n');
    if (spaced.detail !== 'It reads [the   guide] and stops.') throw new Error(`rewrote it to: ${spaced.detail}`);
    console.log('PASS internal spacing is normalized for comparison only, never in the prose');
  } catch (error) { console.error(`FAIL spaced bracketed prose refused or altered: ${error.message}`); process.exitCode = 1; }
  // The widened raw-HTML class must not swallow ordinary prose: `<` followed by a
  // space is arithmetic, not markup. (The preamble's own `0.4.0.<ordinal>` WOULD
  // match, and is unreachable by construction — only `- ` and `## ` lines are read.)
  try {
    const [cmp] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Costs 3 < 5 and 9 > 2, both fine.\n');
    if (cmp.detail !== 'Costs 3 < 5 and 9 > 2, both fine.') throw new Error(`rewrote it to: ${cmp.detail}`);
    console.log('PASS bare comparison signs are not read as markup');
  } catch (error) { console.error(`FAIL comparison prose refused or altered: ${error.message}`); process.exitCode = 1; }
  // The bracket SCANNER's own over-fire edge. CommonMark requires `](` to be
  // adjacent: a bracketed phrase followed by a SPACE and a parenthesis is ordinary
  // prose on GitHub, and counting depth must not turn it into a link here.
  try {
    const [gap] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). The row reads [no reward] (and stops).\n');
    if (gap.detail !== 'The row reads [no reward] (and stops).') throw new Error(`rewrote it to: ${gap.detail}`);
    console.log('PASS a bracketed phrase and a separated parenthesis is not read as a link');
  } catch (error) { console.error(`FAIL separated bracket and parenthesis refused or altered: ${error.message}`); process.exitCode = 1; }
  // A reference-style SHAPE with NO definition behind it is ordinary English and
  // GitHub renders it literally. This is the positive that guards the narrowing —
  // the three reference PLANTS all supply a definition, so they would still be
  // caught by a branch that refused unconditionally, and only this can tell.
  try {
    const [full] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Supports [keyboard][gamepad] input.\n');
    if (full.detail !== 'Supports [keyboard][gamepad] input.') throw new Error(`rewrote it to: ${full.detail}`);
    const [collapsed] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Supports [keyboard][] input.\n');
    if (collapsed.detail !== 'Supports [keyboard][] input.') throw new Error(`rewrote the collapsed form to: ${collapsed.detail}`);
    const [escapedLabel] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Supports [guide][foo\\]bar] input.\n');
    if (escapedLabel.detail !== 'Supports [guide][foo\\]bar] input.') throw new Error(`rewrote the escaped-label form to: ${escapedLabel.detail}`);
    console.log('PASS a reference-style shape with NO definition is prose, not a link');
  } catch (error) { console.error(`FAIL undefined reference shape refused or altered: ${error.message}`); process.exitCode = 1; }
  // Underscores have stricter delimiter rules than asterisks: intraword runs
  // are literal, including around non-ASCII letters, while standalone pairs
  // still mean emphasis or strong emphasis.
  try {
    const [underscores] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Keeps foo__bar__baz and café_mode_écran, but flattens __bold__ and _emphasis_.\n');
    if (underscores.detail !== 'Keeps foo__bar__baz and café_mode_écran, but flattens bold and emphasis.') throw new Error(`rewrote it to: ${underscores.detail}`);
    console.log('PASS intraword underscores stay literal while standalone emphasis flattens');
  } catch (error) { console.error(`FAIL underscore flanking: ${error.message}`); process.exitCode = 1; }
  try {
    const [marks] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Keeps e\u0301_mode\u0301_ and a\u200d_mode\u200d_ as decomposed identifiers.\n');
    if (marks.detail !== 'Keeps e\u0301_mode\u0301_ and a\u200d_mode\u200d_ as decomposed identifiers.') throw new Error(`rewrote it to: ${marks.detail}`);
    console.log('PASS non-punctuation Unicode neighbours keep intraword underscores literal');
  } catch (error) { console.error(`FAIL combining-mark underscore flanking: ${error.message}`); process.exitCode = 1; }
  // Asterisks may delimit intraword emphasis, but punctuation edges still have
  // to be left- or right-flanking for both ordinary and strong emphasis.
  try {
    const [asterisks] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Flattens foo*bar*baz and foo**strong**baz; keeps a*"quoted"* and a**"strong"**.\n');
    if (asterisks.detail !== 'Flattens foobarbaz and foostrongbaz; keeps a*"quoted"* and a**"strong"**.') throw new Error(`rewrote it to: ${asterisks.detail}`);
    console.log('PASS intraword asterisk emphasis flattens and non-flanking edges stay literal');
  } catch (error) { console.error(`FAIL asterisk flanking: ${error.message}`); process.exitCode = 1; }
  try {
    const [crossing] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Reads *foo _bar* baz_ exactly.\n');
    if (crossing.detail !== 'Reads foo _bar baz_ exactly.') throw new Error(`rewrote it to: ${crossing.detail}`);
    console.log('PASS emphasis markers cannot pair across another marker boundary');
  } catch (error) { console.error(`FAIL crossing emphasis: ${error.message}`); process.exitCode = 1; }
  try {
    const [escaped] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Keeps \\*literal\\* and flattens \\**adjacent** plus \\__under__ correctly.\n');
    if (escaped.detail !== 'Keeps *literal* and flattens *adjacent* plus _under_ correctly.') throw new Error(`rewrote it to: ${escaped.detail}`);
    const parity = flattenInline('\\\\**bold**', 'backslash parity positive');
    if (parity !== '\\bold') throw new Error(`even escape parity rewrote to: ${JSON.stringify(parity)}`);
    console.log('PASS escaped markers stay literal while adjacent run characters still delimit');
  } catch (error) { console.error(`FAIL escaped asterisks: ${error.message}`); process.exitCode = 1; }
  try {
    const [ticks] = parseChangelog('# T\n\n## 2026-08-20\n\n- **S** ([#1](https://github.com/cehinds/AshenSpire/pull/1), `0.4.0.1`). Keeps \\`literal\\` backticks.\n');
    if (ticks.detail !== 'Keeps `literal` backticks.') throw new Error(`rewrote it to: ${ticks.detail}`);
    console.log('PASS escaped backticks stay literal instead of opening a code span');
  } catch (error) { console.error(`FAIL escaped backticks: ${error.message}`); process.exitCode = 1; }
  // Census over EVERY family that does caught++ — the ordinal plants and the
  // inverted legitimate-shapes control count themselves too; omitting them made
  // the selftest exit 1 with all plants caught and zero MISS (#498). `inverted`
  // is checked against its declaration above, since this term alone cannot.
  const total = parserPlants.length + ordinalPlants.length + inverted + modelPlants.length;
  // Same door as the UI plants below: a real CHANGELOG.md in a copied tree, read
  // by a child process through `--probe-source`, so the refusal is exercised from
  // the file rather than from a string handed to the parser. All three of these
  // reached the projection at exit 0 before 2026-08-22.
  const treePlants = [
    {
      name: 'crossing emphasis delimiters preserve the unmatched marker pair', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads *foo _bar* baz_ here.',
      write: { detail: 'Docs only. It reads foo _bar baz_ here.' },
    },
    {
      name: 'backslash-escaped asterisks survive as literal characters', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads \\*literal\\* here.',
      write: { detail: 'Docs only. It reads *literal* here.' },
    },
    {
      name: 'only the escaped star is withheld from an adjacent delimiter run', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads \\**literal** here.',
      write: { detail: 'Docs only. It reads *literal* here.' },
    },
    {
      name: 'only the escaped underscore is withheld from an adjacent delimiter run', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads \\__literal__ here.',
      write: { detail: 'Docs only. It reads _literal_ here.' },
    },
    {
      name: 'backslash pairs collapse before an active emphasis delimiter', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads \\\\**bold** here.',
      write: { detail: 'Docs only. It reads \\bold here.' },
    },
    {
      name: 'backslash-escaped backticks survive as literal characters', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads \\`literal\\` here.',
      write: { detail: 'Docs only. It reads `literal` here.' },
    },
    {
      name: 'reference-style link in prose', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the guide][docs] for the rest.\n\n[docs]: https://example.invalid/guide',
      expect: 'prose contains a reference-style link',
    },
    {
      name: 'reference definition with an escaped closing bracket', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [guide][foo\\]bar] for the rest.\n\n[foo\\]bar]: /docs',
      expect: 'prose contains a reference-style link',
    },
    {
      name: 'shortcut definition with an escaped closing bracket', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [foo\\]bar] for the rest.\n\n[foo\\]bar]: /docs',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'defined shortcut nested inside literal outer brackets', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [outer [docs]] for the rest.\n\n[docs]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'collapsed reference link in prose', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [docs][] for the rest.\n\n[docs]: https://example.invalid/guide',
      expect: 'prose contains a reference-style link',
    },
    {
      name: 'shortcut reference link in prose', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [docs] for the rest.\n\n[docs]: https://example.invalid/guide',
      expect: 'prose contains a shortcut reference link',
    },
    // The label normalizer's own neighbourhood, one cell either side of it, both
    // through the file. CommonMark collapses consecutive internal whitespace when
    // matching labels; comparing raw `trim().toLowerCase()` on each side missed
    // both of these while GitHub rendered a link. Delete the collapse from
    // normalizeLinkLabel and these two are the plants that go MISS.
    {
      name: 'shortcut link, spaced definition against tight use', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the guide] for the rest.\n\n[the   guide]: https://example.invalid/guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'shortcut link, tight definition against spaced use', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the   guide] for the rest.\n\n[the guide]: https://example.invalid/guide',
      expect: 'prose contains a shortcut reference link',
    },
    // Sunna's four, 2026-08-22. Three are closed and planted here; the fourth
    // (non-ASCII case folding) is DECLARED OPEN in REFUSAL_SCOPE and has no plant,
    // because a plant for a form the tool does not refuse would have to assert the
    // leak — and the honest home for that is the printed scope, not a green.
    {
      name: 'inline link with an EMPTY destination', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [details]() for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'HTML comment in prose — hidden by GitHub, PRINTED to the player', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Note.<!-- maintainer note -->',
      expect: 'prose contains raw HTML',
    },
    {
      name: 'HTML comment opener whose close is on the following line', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Note.<!-- maintainer note\n-->',
      expect: 'prose contains raw HTML',
    },
    {
      name: 'processing instruction in prose', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Note.<?php ?>',
      expect: 'prose contains raw HTML',
    },
    {
      name: 'shortcut link, TAB inside the definition label', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the guide] for the rest.\n\n[the\tguide]: https://example.invalid/guide',
      expect: 'prose contains a shortcut reference link',
    },
    // Codex `3836350414` and Bjorn's BLOCK, 2026-08-22, at `a7f1424`. A nested-bracket
    // label is valid CommonMark link text and GitHub renders it; the old character
    // class stopped at the inner `]`. Counting depth closes the FORM rather than one
    // more level of it, so a plant two deep is planted beside the plant one deep.
    // Stop the label scan at the first `]` and exactly these four go MISS.
    {
      name: 'inline link with a NESTED-BRACKET label', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the [advanced] guide](/guide) for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'inline link with a label nested TWO deep', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the [very [advanced]] guide](/guide) for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'reference-style link with a NESTED-BRACKET label', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the [advanced] guide][docs] for the rest.\n\n[docs]: https://example.invalid/guide',
      expect: 'prose contains a reference-style link',
    },
    {
      name: 'image with a NESTED-BRACKET alt text', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See ![the [wide] shot](/i.png) for the rest.',
      expect: 'prose contains an image',
    },
    // Codex `3836350419`, same head. NOT a refusal — a FLATTEN, so the plant reads
    // what reached the projection instead of reading an error. `` `([^`]+)` ``
    // matched the inner pair and left the outer backticks standing: a two-backtick
    // span became a ONE-backtick span in `changelog.generated.js`, which is literal
    // backticks reaching the player. Revert the run-length backreference and exactly
    // these two go MISS.
    {
      name: 'two-backtick code span, flattened whole', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads ``foo`` here.',
      write: { detail: 'Docs only. It reads foo here.' },
    },
    {
      name: 'three-backtick code span, flattened whole', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads ```bar``` here.',
      write: { detail: 'Docs only. It reads bar here.' },
    },
    {
      name: 'emphasis can span a code span without consuming its marker', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads *foo `*` bar* here.',
      write: { detail: 'Docs only. It reads foo * bar here.' },
    },
    // Sten's BLOCK at `5bb82f2`, 2026-08-22. `REFUSAL_SCOPE` said `inline link`
    // unqualified and TWO valid CommonMark inline links walked past it. The first
    // is the only form this PR ever found that CORRUPTS rather than leaks: the
    // scanner stopped the label at the `]` inside a code span, refused nothing, and
    // the flattener then took the backticks off — `See [the ] guide](/guide)`, words
    // nobody wrote. Blank out `maskCodeSpans` and exactly these two go MISS, one by
    // exit code and one by the projection, because removing the mask restores the
    // OVER-fire in the same stroke as the under-fire and only a write plant sees it.
    {
      name: 'code-span `]` closing a link label EARLY — a corruption, not a leak', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the `]` guide](/guide) for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'a link-shaped code span is code, not a refusal', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. It reads `arr[0](x)` here.',
      write: { detail: 'Docs only. It reads arr[0](x) here.' },
    },
    {
      name: 'a code span cannot open inside a bare link destination', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [x](foo`)` for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'a code span cannot cross an angle-bracket link destination', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [x](<#foo(`>)` for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'a link definition inside a fenced code block is only an example', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Keeps [docs] literal.\n\n   ```text\n[docs]: /guide\n````',
      write: { detail: 'Docs only. Keeps [docs] literal.' },
    },
    {
      name: 'a definition inside a tilde fence is only an example', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Keeps [more] literal.\n\n~~~text\n[more]: /more\n~~~~',
      write: { detail: 'Docs only. Keeps [more] literal.' },
    },
    {
      name: 'a real definition after a closed fence is still collected', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [docs].\n\n```text\n[example]: /example\n```\n\n[docs]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'a reference definition inside a block quote remains active', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [docs].\n\n> [docs]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'a reference definition inside an ordered list remains active', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [ordered].\n\n1. [ordered]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'a definition behind nested quote and list prefixes remains active', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [nested].\n\n> 1. [nested]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'an unused bullet-list definition is metadata, not a malformed receipt', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only.\n\n- [unused]: /guide',
      write: { detail: 'Docs only.' },
    },
    {
      name: 'a definition inside a quoted fence remains only an example', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Keeps [quoted] literal.\n\n> ```text\n> [quoted]: /guide\n> ```',
      write: { detail: 'Docs only. Keeps [quoted] literal.' },
    },
    {
      name: 'a quoted fence ends when the quote container ends', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [docs].\n\n> ```text\n> [example]: /example\n\n[docs]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'a listed fence ends when the list container ends', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [docs].\n\n1. ```text\n   [example]: /example\n\n[docs]: /guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'a definition inside a raw HTML block is not active', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. Keeps [docs] literal.\n\n<div>\n[docs]: /guide\n</div>',
      write: { detail: 'Docs only. Keeps [docs] literal.' },
    },
    // Same block, second form. A destination in `<…>` need not balance its parens,
    // so `matchingBracket` returned -1 and the link rule never ran. The report that
    // opened it quoted `[link](<foo(and(bar)>)`, which exits 1 BY THE RAW-HTML RULE
    // — `<f` is a letter — so the finding reads as unreproduced until you check
    // WHICH rule caught it. Both plants below start the destination with a character
    // outside `[a-zA-Z/!?]`, so raw HTML cannot fire and only the link rule can.
    // Make `angleDestination` return false and exactly these two go MISS.
    {
      name: 'angle-bracket destination with unbalanced parens', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [link](<#foo(and(bar)>) for the rest.',
      expect: 'prose contains a link',
    },
    {
      name: 'angle-bracket destination, no letter to trip the raw-HTML rule', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [link](<(a>) for the rest.',
      expect: 'prose contains a link',
    },
    // MY OWN REGRESSION, PLANTED SO IT CANNOT COME BACK QUIETLY. I widened the
    // code-span mask onto the shortcut scan at a356320 and it shipped `[the guide]`
    // — brackets the author did not write — within the hour. Reverted; this is the
    // plant the revert did not have. Read `masked` instead of `text` in the shortcut
    // loop and exactly this one goes MISS.
    {
      name: 'shortcut link whose DEFINED LABEL contains a code span', file: 'CHANGELOG.md',
      find: '). Docs only.',
      replace: '). Docs only. See [the `guide`] for the rest.\n\n[the `guide`]: https://example.invalid/guide',
      expect: 'prose contains a shortcut reference link',
    },
    {
      name: 'missing title Settings route', file: 'src/ui/screens/title.js',
      find: "entry('Settings', 'settings', { id: 'settings' })", replace: "entry('Settings', 'settings', { id: 'settings-missing' })", expect: 'title Settings control is unreachable',
    },
    {
      name: 'missing About mount', file: 'src/ui/screens/settings.js',
      find: "if (aboutMount) renderAboutSection(aboutMount);", replace: "if (false) renderAboutSection(aboutMount);", expect: 'About disclosure did not mount',
    },
    {
      name: 'missing Changelog mount', file: 'src/ui/screens/settings.js',
      find: "if (changelogMount) renderChangelogSection(changelogMount);", replace: "if (false) renderChangelogSection(changelogMount);", expect: 'Changelog did not mount',
    },
    {
      // The Done control is BUILT here now rather than found in a template —
      // the settings modal wears the shared chrome (src/ui/components/
      // modalShell.js), which puts the way forward in a footer instead of a
      // `.set-actions` div. Same plant, same assertion: sever Done's click and
      // the door stops returning to the title.
      name: 'broken Done navigation', file: 'src/ui/screens/settings.js',
      find: "  done.addEventListener('click', () => {",
      replace: "  done.addEventListener('click', () => { return;",
      expect: 'Done did not return to title',
    },
    {
      // The changelog row is the kit's Fold (src/ui/kit/index.js): a <details>
      // whose summary is a Row. The tag is decided in ONE place, so the plant
      // lands there — a Row that is a <div> instead of a <summary> is a fold
      // no keyboard can open, and the tool's wait for `details.about-change
      // summary` is what catches it.
      name: 'non-keyboard changelog row', file: 'src/ui/kit/index.js',
      find: "row({ glyph: '›', label, status, tag: 'summary',", replace: "row({ glyph: '›', label, status, tag: 'div',", expect: 'Changelog did not mount',
    },
    {
      name: 'missing Pages development link', file: 'src/ui/screens/about.js',
      find: "locationLike?.hostname === 'cehinds.github.io'", replace: "locationLike?.hostname === 'example.invalid'", expect: 'Pages development bundle has no repository link',
    },
    {
      name: 'release standalone link leak', file: 'src/ui/screens/about.js',
      find: "return runPath === 'standalone file'\n    && locationLike?.protocol === 'https:'\n    && locationLike?.hostname === 'cehinds.github.io';",
      replace: "return runPath === 'standalone file';", expect: 'release file silently gained repository link',
    },
    {
      name: 'release standalone changelog anchor leak', file: 'src/ui/screens/about.js',
      find: 'export function shouldLinkChangelog(options = {}) {\n  return shouldLinkDebugVersion(options);\n}',
      replace: 'export function shouldLinkChangelog() {\n  return true; // planted: release artifact can navigate externally\n}',
      expect: 'release standalone changelog gained navigable anchor',
    },
  ];
  // SHARDS (tools/doorplant.mjs SHARDS; `--shard i/n` or DOORPLANT_SHARD). The
  // copied-tree plants are the slow half — a whole-repo copy and a browser child
  // each — so CI spreads them across parallel jobs by index mod count. The
  // in-process corpora above and the order corpus below are seconds and run in
  // every shard. Unsharded runs every tree plant, as before.
  const { resolveShard, selectShard } = await import('./doorplant.mjs');
  const shard = resolveShard();
  const shardPlants = selectShard(treePlants, shard);
  if (shard) console.log(`about-changelog selftest: shard ${shard.index}/${shard.count} runs ${shardPlants.length} of ${treePlants.length} copied-tree plants`);
  for (const plant of shardPlants) {
    const tempParent = mkdtempSync(join(tmpdir(), 'about-changelog-plant-'));
    const tempRoot = join(tempParent, 'repo');
    try {
      cpSync(ROOT, tempRoot, {
        recursive: true,
        filter: (source) => {
          const rel = relative(ROOT, source).replace(/\\/g, '/');
          return rel !== '.git' && rel !== 'build' && !rel.startsWith('build/')
            && rel !== 'dist' && !rel.startsWith('dist/') && rel !== 'AshenSpire.html'
            && rel !== 'docs' && !rel.startsWith('docs/');
        },
      });
      const target = resolve(tempRoot, plant.file);
      const before = readFileSync(target, 'utf8');
      if (!before.includes(plant.find)) throw new Error(`${plant.name}: plant site drifted`);
      writeFileSync(target, before.replace(plant.find, plant.replace));
      // A REFUSAL plant reads the error; a FLATTEN plant reads the projection. The
      // second kind cannot be checked by an exit code — the tool is SUPPOSED to
      // accept the prose — so it goes through `--write` in the copied tree and the
      // written module is read back. That is the same door and the same child.
      const mode = plant.write ? '--write' : '--probe-source';
      const child = spawnSync(process.execPath, [SCRIPT, '--root', tempRoot, mode], {
        cwd: tempRoot, encoding: 'utf8', timeout: 120000,
      });
      const output = `${child.stdout || ''}\n${child.stderr || ''}`;
      if (plant.write) {
        const projection = 'src/content/changelog.generated.js';
        const projected = child.status === 0
          ? catalogVersionScanText(projection, readFileSync(resolve(tempRoot, projection), 'utf8'))
          : '';
        if (child.status !== 0 || !projected.includes(JSON.stringify(plant.write.detail).slice(1, -1))) {
          console.error(`MISS ${plant.name}: exit=${child.status}; expected detail ${JSON.stringify(plant.write.detail)}; output=${output.slice(-600)}`);
          process.exitCode = 1;
        } else {
          caught++;
          console.log(`CAUGHT ${plant.name}`);
        }
      } else if (child.status === 0 || !output.includes(plant.expect)) {
        console.error(`MISS ${plant.name}: exit=${child.status}; expected ${plant.expect}; output=${output.slice(-1200)}`);
        process.exitCode = 1;
      } else {
        caught++;
        console.log(`CAUGHT ${plant.name}`);
      }
    } finally {
      rmSync(tempParent, { recursive: true, force: true });
    }
  }
  const order = await orderSelftest();
  caught += order.caught;
  const grandTotal = total + shardPlants.length + order.total;
  if (inverted !== EXPECTED_INVERTED) {
    console.error(`about-changelog selftest: RED — ${inverted} inverted case(s) ran, ${EXPECTED_INVERTED} declared.`
      + ' Update EXPECTED_INVERTED in this file, or restore the case that stopped running.');
    process.exitCode = 1;
  }
  if (caught !== grandTotal || !good.length) process.exitCode = 1;
  // Terminal line in a verdict.mjs-accepted form ("label: OK — N <words>, N caught").
  else if (!process.exitCode) console.log(`about-changelog selftest: OK — ${caught} known-bads, ${caught} caught`);
}

// EVERY exit path names the scope — the greens by printing it after their verdict,
// the reds by printing it before the error goes up. A verdict a reader can see and
// a boundary they cannot is how a narrow check gets cited as a wide one.
try {
  if (process.argv.includes('--write')) {
    const entries = parseChangelog(readFileSync(OWNER, 'utf8'), { currentOrdinal: currentOrdinal(), currentRelease: currentRelease(), projecting: true });
    writeFileSync(GENERATED, generatedText(entries));
    console.log(`wrote ${entries.length} receipts to ${GENERATED}`);
  } else if (process.argv.includes('--check-order')) {
    if (process.argv.includes('--selftest')) {
      const { caught, total } = await orderSelftest();
      if (caught === total && !process.exitCode) console.log(`about-changelog check-order selftest: OK — ${caught} known-bads, ${caught} caught`);
      else process.exitCode = 1;
    } else {
      // A refused order is a FINDING (exit 1), not a harness death: the door
      // (verdict.mjs) reads an unhandled throw as "could not run" (exit 2).
      const pi = process.argv.indexOf('--pending');
      let pending;
      try { pending = pendingPulls(pi >= 0 ? (process.argv[pi + 1] ?? 'auto') : null); }
      catch (error) {
        console.error(`about-changelog check-order: ${error.message}`);
        process.exit(2);
      }
      try {
        const { entries, checks, pending: exempt } = checkOrder(readFileSync(OWNER, 'utf8'), { currentOrdinal: currentOrdinal(), currentRelease: currentRelease() ?? undefined, pending });
        for (const e of exempt) console.log(`  NOTE  pending: #${e.pullRequest} (\`${e.build}\`) — build-stamp re-points it after merge`);
        console.log(`about-changelog check-order: ${entries.length} receipts ordered newest first; ${GRANDFATHERED_RISES.length} pre-${WITHIN_DATE_FROM} within-date rises match the pin`);
        console.log(`about-changelog check-order: OK — ${checks} checks passed`);
      } catch (error) {
        console.error(`about-changelog check-order: RED — ${error.message}`);
        process.exitCode = 1;
      }
    }
    console.log(ORDER_SCOPE);
  } else if (process.argv.includes('--selftest')) {
    await selftest();
  } else if (process.argv.includes('--probe-source')) {
    const entries = await checkProjection();
    await browserCheck(entries, { sourceOnly: true });
    console.log(`about-changelog source probe: ${entries.length} receipts; real Settings route PASS`);
    console.log(`about-changelog source probe: OK — ${entries.length} checks passed`);
  } else {
    const entries = await checkProjection();
    const shotsAt = process.argv.indexOf('--shots');
    const screenshotDir = shotsAt >= 0 && process.argv[shotsAt + 1] ? resolve(ROOT, process.argv[shotsAt + 1]) : null;
    await browserCheck(entries, { screenshotDir });
    console.log(`about-changelog: ${entries.length} receipts match CHANGELOG.md; source + selected standalone Settings routes PASS`);
    console.log(`about-changelog: OK — ${entries.length} checks passed`);
  }
  printRefusalScope();
} catch (error) {
  printRefusalScope();
  throw error;
}
