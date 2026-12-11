// Builds and renders the card icon rail from balance.cardIconRail config and uiStrings.
import {
  CanonicalIconId,
  IconIdFor,
  IconMarkup,
} from './cardIconGlyphs.js';
import {
  ActiveRailConfig,
  MatchesTagPattern,
  TAG_NOT_MATCHED,
  TagPatternIndex,
} from '../../model/cardIconRailConfig.js';
import { uiStrings } from '../../content/generated/uiStrings.js';
import { UiFullText } from '../strings.js';
import { ACTION_SIGILS } from '../../content/combatSigils.js';
import { RailMarkKind } from '../../model/railMarks.js';
import { TokenColorValue } from './tokenStyle.js';
import { esc } from './tooltip.js';

const PERCENT = '%';
const CQW = 'cqw';
const PIXELS = 'px';
const TIP_SEPARATOR = ' ';
const NO_LIMIT = Infinity;
const COUNT_PLUS = '+';
const SIGIL_ICON_PREFIX = 'action:';
const OUTLINE_STROKE_WIDTH = 2;
const ICON_VIEW_BOX = '0 0 32 32';
const ICON_SIZE = 32;
const RAIL_LABEL = 'Primary card tags';
const UI_SHORT_TEXT = new Map(uiStrings.map(entry => [entry.id, entry.short]));

function resolveAssignedIconId(tag, config)
{
  const assignment = config.assign.find(entry =>
    entry.tags.some(pattern => MatchesTagPattern(pattern, tag.id)),
  );
  return assignment?.icon || null;
}

function sigilOf(tag)
{
  return tag.railMark?.kind === RailMarkKind.sigil
    ? ACTION_SIGILS[tag.railMark.sigil]
    : null;
}

// A custom icon keeps its own id; a built-in one is named by its shape so equal shapes merge.
// A tag whose right-edge mark names a sigil draws that sigil, before any assignment.
function resolveIconKey(tag, config)
{
  if (sigilOf(tag))
  {
    return SIGIL_ICON_PREFIX + tag.railMark.sigil;
  }
  const assigned = resolveAssignedIconId(tag, config);
  if (!assigned)
  {
    return IconIdFor(tag);
  }
  return config.icons[assigned] ? assigned : CanonicalIconId(assigned);
}

function resolveGroupPosition(tag, config)
{
  for (const [groupIndex, group] of config.groups.entries())
  {
    const patternIndex = TagPatternIndex(group.tags, tag.id);
    if (patternIndex !== TAG_NOT_MATCHED)
    {
      return {
        groupIndex,
        patternIndex,
      };
    }
  }
  return {
    groupIndex: config.groups.length,
    patternIndex: 0,
  };
}

function isHiddenRailTag(tag, iconId, config, footerWords)
{
  const { hide } = config;
  const hiddenByTag = hide.tags.some(pattern => MatchesTagPattern(pattern, tag.id));
  const hiddenByIcon = hide.icons.includes(iconId);
  const hiddenByFooter = hide.footerWord && footerWords.includes(tag.label.toLowerCase());
  return hiddenByTag || hiddenByIcon || hiddenByFooter;
}

function compareRailEntries(left, right)
{
  return left.groupIndex - right.groupIndex
    || left.patternIndex - right.patternIndex
    || left.position - right.position;
}

function buildOrderedEntries(tags, config, footerWords)
{
  const entries = tags.map((tag, position) =>
  {
    const iconId = resolveIconKey(tag, config);
    return {
      tag,
      iconId,
      position,
      ...resolveGroupPosition(tag, config),
    };
  });
  return entries
    .filter(entry => !isHiddenRailTag(entry.tag, entry.iconId, config, footerWords))
    .sort(compareRailEntries);
}

function mergeSharedIcons(entries, config)
{
  if (!config.dedupeByIcon)
  {
    return entries.map(entry => ({
      ...entry,
      tags: [entry.tag],
    }));
  }
  const byIcon = new Map();
  for (const entry of entries)
  {
    const first = byIcon.get(entry.iconId);
    if (first)
    {
      first.tags.push(entry.tag);
      continue;
    }
    byIcon.set(entry.iconId, {
      ...entry,
      tags: [entry.tag],
    });
  }
  return [...byIcon.values()];
}

function enforceGroupLimits(entries, config)
{
  const shown = new Map();
  return entries.filter(entry =>
  {
    const groupId = config.groups[entry.groupIndex]?.id;
    const limit = config.groupMax[groupId] ?? NO_LIMIT;
    const count = shown.get(groupId) || 0;
    shown.set(groupId, count + 1);
    return count < limit;
  });
}

function buildRailRow(entry, config)
{
  const override = config.icons[entry.iconId] || {};
  const sigil = sigilOf(entry.tag);
  const tag = override.label
    ? {
      ...entry.tag,
      label: override.label,
    }
    : entry.tag;
  return {
    iconId: entry.iconId,
    groupId: config.groups[entry.groupIndex]?.id || null,
    tag,
    tags: entry.tags,
    markup: IconMarkup(override.glyph || entry.iconId),
    asset: override.asset || null,
    color: override.color || TokenColorValue(sigil?.color) || null,
    outlined: sigil ? !sigil.solid : false,
    outlineColor: override.outlineColor || null,
    outlineWidthPx: override.outlineWidthPx ?? null,
  };
}

/** The icons the rail shows for a card's tags: hidden ones removed, merged, grouped, capped. */
export function CardIconRailRows(tags, config = ActiveRailConfig(), footerWords = [])
{
  const ordered = buildOrderedEntries(tags || [], config, footerWords);
  const merged = mergeSharedIcons(ordered, config);
  return enforceGroupLimits(merged, config)
    .slice(0, config.maxIcons)
    .map(entry => buildRailRow(entry, config));
}

function normalizeTagCount(tag)
{
  return Number.isInteger(tag.count) && tag.count >= 0 ? tag.count : null;
}

function formatCountFormula(tag)
{
  return tag.countFormula ? ` + ${tag.countFormula}` : '';
}

// The tooltip a symbol shows when selected: its name and blurb, from uiStrings.
function buildSymbolTooltip(tag)
{
  const count = normalizeTagCount(tag);
  const traitName = count === null
    ? tag.label
    : `${tag.label} ${count}${formatCountFormula(tag)}`;
  const blurb = (tag.blurb || tag.label).replace(/\bN\b/g, tag.count ?? 'N');
  return UiFullText('card.tag.tooltip', {
    name: traitName,
    blurb,
  });
}

function formatTagAriaLabel(tag)
{
  const count = normalizeTagCount(tag);
  return tag.label + (count === null ? '' : ` ${count}${formatCountFormula(tag)}`);
}

function buildGlyphStyleAttr(row)
{
  const parts = [];
  if (row.color)
  {
    parts.push(`color:${row.color}`);
  }
  if (row.outlineColor)
  {
    parts.push(`--combat-symbol-outline:${row.outlineColor}`);
  }
  if (row.outlineWidthPx !== null)
  {
    parts.push(`--combat-symbol-outline-width:${row.outlineWidthPx}${PIXELS}`);
  }
  return parts.length ? ` style="${esc(parts.join(';'))}"` : '';
}

function buildIconGlyphHtml(row)
{
  const body = row.asset
    ? `<image href="${esc(row.asset)}" width="${ICON_SIZE}" height="${ICON_SIZE}"/>`
    : row.markup;
  const paint = row.outlined
    ? `fill="none" stroke="currentColor" stroke-width="${OUTLINE_STROKE_WIDTH}"`
      + ' stroke-linecap="round" stroke-linejoin="round"'
    : 'fill="currentColor"';
  return `<svg viewBox="${ICON_VIEW_BOX}" ${paint} fill-rule="evenodd"`
    + ` aria-hidden="true" focusable="false"${buildGlyphStyleAttr(row)}>${body}</svg>`;
}

function buildCountBadgeHtml(tag)
{
  const count = normalizeTagCount(tag);
  if (count === null)
  {
    return '';
  }
  const plus = tag.countFormula ? COUNT_PLUS : '';
  return `<span class="card-tag-count" aria-hidden="true">${count}${plus}</span>`;
}

function buildTagSymbolHtml(row)
{
  const { tag } = row;
  const tips = row.tags.map(member =>
    buildSymbolTooltip(member.id === tag.id ? tag : member),
  );
  return '<span class="card-tag-symbol" role="img" tabindex="0"'
    + ` data-tip="${esc(tips.join(TIP_SEPARATOR))}" data-tag-id="${esc(tag.id)}"`
    + ` data-icon-id="${esc(row.iconId)}" aria-label="${esc(formatTagAriaLabel(tag))}"`
    + ` aria-description="${esc(tag.blurb || tag.label)}">`
    + `${buildIconGlyphHtml(row)}${buildCountBadgeHtml(tag)}</span>`;
}

function buildRailStyleVars(config)
{
  const { placement, dense } = config;
  return [
    `--rail-base-color:${config.baseColor}`,
    `--combat-symbol-outline:${config.outlineColor}`,
    `--combat-symbol-outline-width:${config.outlineWidthPx}${PIXELS}`,
    `--rail-size:${config.sizeCqw}${CQW}`,
    `--rail-gap:${config.gapCqw}${CQW}`,
    `--rail-offset-x:${placement.offsetXPercent}${PERCENT}`,
    `--rail-offset-y:${placement.offsetYPercent}${PERCENT}`,
    `--rail-dense-size:${dense.sizeCqw}${CQW}`,
    `--rail-dense-gap:${dense.gapCqw}${CQW}`,
    `--rail-dense-offset-y:${dense.offsetYPercent}${PERCENT}`,
  ].join(';');
}

// Looks up the range chip's display label from balanceCardIconRail.rangeLabels and uiStrings.
function resolveRangeChipLabel(range, config = ActiveRailConfig())
{
  const stringId = config.rangeLabels?.[range];
  return (stringId && UI_SHORT_TEXT.get(stringId)) || range;
}

/** Renders the hand range chip (Melee / Reach / Ranged) at the end of the tag rail. */
export function CardRangeChipHtml(range, config = ActiveRailConfig())
{
  if (!range)
  {
    return '';
  }
  return `<span class="as-tag card-range-chip" data-range="${esc(range)}">`
    + `${esc(resolveRangeChipLabel(range, config))}</span>`;
}

/** The rail's HTML: one symbol per row of CardIconRailRows, then the range chip. */
export function CardTagRailHtml(tags, range = null, options = {})
{
  const config = options.config || ActiveRailConfig();
  const rows = CardIconRailRows(tags, config, options.footerWords || []);
  if (!rows.length && !range)
  {
    return '';
  }
  const { placement } = config;
  const symbols = rows.map(buildTagSymbolHtml).join('');
  return `<div class="card-tag-rail" aria-label="${RAIL_LABEL}"`
    + ` data-rail-side="${esc(placement.side)}" data-rail-anchor="${esc(placement.anchor)}"`
    + ` style="${esc(buildRailStyleVars(config))}">`
    + `${symbols}${CardRangeChipHtml(range, config)}</div>`;
}
