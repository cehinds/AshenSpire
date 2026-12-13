import { UiPaint } from '../../content/uiPaint.js';
import { ACTION_SIGILS, SCHOOL_SIGILS, TRADITION_SIGILS, mirrorSigil } from '../../content/combatSigils.js';
import { esc } from './tooltip.js';
import { t } from '../strings.js';
import { TokenColorStyle } from './tokenStyle.js';
import {
  FooterMarkDeclarations,
  FooterMarkLabels,
  FooterMarkOrder,
  FooterTagMarkIds,
} from '../../model/footerMarks.js';
import {
  FooterBoxStyle,
  FooterFitAttribute,
  WithDeclarations as withDeclarations,
} from './footerMarkBox.js';
import footerWords from './footerMarkBox.json' with { type: 'json' };
import { FillTemplate } from '../../model/textTemplate.js';

export function sigilHtml(id, kind = 'action', { tooltip = true, fit = footerWords.noFit } = {}) {
  const catalog = kind === 'school' ? SCHOOL_SIGILS : kind === 'tradition' ? TRADITION_SIGILS : ACTION_SIGILS;
  const mark = Object.hasOwn(catalog, id) ? catalog[id] : null;
  if (!mark) return '';
  return `<span class="combat-sigil combat-sigil-${kind}" role="img" aria-label="${esc(mark.label)}" aria-description="${esc(mark.help)}"${tooltip ? ` title="${esc(mark.label + ': ' + mark.help)}"` : ''}${TokenColorStyle(mark.color)} data-sigil="${esc(id)}"><svg viewBox="0 0 32 32" fill="${mark.solid ? 'currentColor' : 'none'}" fill-rule="evenodd" stroke="${mark.solid ? 'none' : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${fit} aria-hidden="true" focusable="false">${mark.shape}</svg></span>`;
}

// Under spell traditions only an Arcane or Divine Spell wears its category mark; Shared and schoolless Spells wear the Spell mark alone.
const categoryMark = identity => ['arcane', 'divine'].includes(identity.category) ? identity.category : null;
function subOverrideStyle(override)
{
  if (!override || typeof override !== 'object')
  {
    return '';
  }
  const parts = [];
  if (override.visible === false)
  {
    parts.push('display:none;');
  }
  const transforms = [];
  const x = Number.isFinite(override.x) ? override.x : 0;
  const y = Number.isFinite(override.y) ? override.y : 0;
  if (x !== 0 || y !== 0)
  {
    transforms.push(`translate(${x}%, ${y}%)`);
  }
  if (Number.isFinite(override.rotation) && override.rotation !== 0)
  {
    transforms.push(`rotate(${override.rotation}deg)`);
  }
  const baseScale = Number.isFinite(override.scale) ? override.scale : 1;
  const sx = (Number.isFinite(override.scaleX) ? override.scaleX : baseScale)
    * (override.flipX ? -1 : 1);
  const sy = (Number.isFinite(override.scaleY) ? override.scaleY : baseScale)
    * (override.flipY ? -1 : 1);
  if (sx !== 1 || sy !== 1)
  {
    transforms.push(`scale(${sx}, ${sy})`);
  }
  if (transforms.length)
  {
    parts.push(`transform:${transforms.join(' ')};`);
  }
  if (Number.isFinite(override.opacity))
  {
    parts.push(`opacity:${override.opacity};`);
  }
  const filters = [];
  if (Number.isFinite(override.hue) && override.hue !== 0)
  {
    filters.push(`hue-rotate(${override.hue}deg)`);
  }
  if (Number.isFinite(override.saturate) && override.saturate !== 100)
  {
    filters.push(`saturate(${override.saturate}%)`);
  }
  if (Number.isFinite(override.brightness) && override.brightness !== 100)
  {
    filters.push(`brightness(${override.brightness}%)`);
  }
  if (Number.isFinite(override.contrast) && override.contrast !== 100)
  {
    filters.push(`contrast(${override.contrast}%)`);
  }
  if (Number.isFinite(override.glowRadius) && override.glowRadius > 0)
  {
    filters.push(`drop-shadow(0 0 ${override.glowRadius}px ${override.glowColor || UiPaint.combatSigilView.glowColor})`);
  }
  if (filters.length)
  {
    parts.push(`filter:${filters.join(' ')};`);
  }
  if (override.blendMode && override.blendMode !== 'normal')
  {
    parts.push(`mix-blend-mode:${esc(override.blendMode)};`);
  }
  return parts.length ? ` style="${parts.join('')}"` : '';
}

function bandOverrideStyle(tagsOverride, boxStyle = '')
{
  const parts = boxStyle
    ? [boxStyle]
    : [];
  if (!tagsOverride || typeof tagsOverride !== 'object')
  {
    return parts.length ? ` style="${parts.join('')}"` : '';
  }
  if (tagsOverride.alignItems)
  {
    parts.push(`align-items:${esc(tagsOverride.alignItems)};`);
  }
  if (tagsOverride.justifyContent)
  {
    parts.push(`justify-content:${esc(tagsOverride.justifyContent)};`);
  }
  return parts.length ? ` style="${parts.join('')}"` : '';
}

const iconHtml = (inner, className = '', attributes = '', subId = '', subStyle = '') =>
  `<span class="card-action-icon${className}"${attributes}`
  + `${subId ? ` data-sub-component="${esc(subId)}"` : ''}`
  + `${subStyle} data-card-layer="7">${inner}</span>`;

// Under the stance triangle a tag with a look (Counter, Sweep) wears its own mark.
function stanceTagIconHtml(identity, subOverrides, boxFor)
{
  if (!identity.tagIcon)
  {
    return '';
  }
  const mark = sigilHtml(identity.tagIcon, 'action', { tooltip: false });
  const attributes = ` data-stance-tag="${esc(identity.stanceTag)}"`
    + ` title="${esc(identity.tagLabel)}"`;
  return iconHtml(
    mark,
    ' card-tag-icon',
    attributes,
    'tags.tag',
    withDeclarations(subOverrideStyle(subOverrides?.['tags.tag']), boxFor(identity.tagIcon)),
  );
}

// The word under the marks: the active stance's word, else a Spell's type label, else the Card
// Type's own face word, else the mark's.
function bandLabel(identity, mark)
{
  return identity.stanceLabel || identity.displayLabel || identity.typeLabel || mark.label;
}

/** The words the card footer prints, lower-cased, for the rail's hide-if-printed rule. */
export function CardFooterWords(identity)
{
  if (!identity)
  {
    return [];
  }
  const mark = identity.mirror ? mirrorSigil(identity.mirror).mark : ACTION_SIGILS[identity.action];
  return [bandLabel(identity, mark).toLowerCase()];
}

// The ids of the marks the card's own type draws; a tag mark naming one of them is dropped.
function ownMarkIds(identity, category)
{
  const mirrorId = identity.mirror
    ? mirrorSigil(identity.mirror).id
    : null;
  return [
    identity.action,
    category,
    mirrorId,
    identity.tagIcon,
  ].filter(Boolean);
}

function footerTagMarkIds(identity, category)
{
  return FooterTagMarkIds(identity.tagSigils, ownMarkIds(identity, category));
}

function tagMarkHtml(sigilId, subOverrides, fit, boxFor)
{
  return iconHtml(
    sigilHtml(sigilId, footerWords.kinds.action, { tooltip: false, fit }),
    footerWords.tagMark.className,
    FillTemplate(footerWords.tagMark.attribute, { id: esc(sigilId) }),
    footerWords.tagMark.subComponent,
    withDeclarations(
      subOverrideStyle(subOverrides?.[footerWords.tagMark.subComponent]),
      boxFor(sigilId),
    ),
  );
}

// The marks of the footer in the order it draws them, each as html.
function footerIcons(identity, category, subOverrides, fit)
{
  const count = ownMarkIds(identity, category).length + footerTagMarkIds(identity, category).length;
  const boxFor = id => FooterMarkDeclarations(id, count);
  const sigil = (id, kind = footerWords.kinds.action) => sigilHtml(id, kind, { tooltip: false, fit });
  const action = iconHtml(
    sigil(identity.action),
    '',
    '',
    'tags.action',
    withDeclarations(subOverrideStyle(subOverrides?.['tags.action']), boxFor(identity.action)),
  );
  const categoryIcon = category
    ? iconHtml(
      sigil(category, footerWords.kinds.tradition),
      ' card-tradition-icon',
      ` data-tradition="${esc(category)}"`,
      'tags.tradition',
      withDeclarations(subOverrideStyle(subOverrides?.['tags.tradition']), boxFor(category)),
    )
    : '';
  const mirror = identity.mirror
    ? iconHtml(
      sigil(mirrorSigil(identity.mirror).id),
      ' card-mirror-icon',
      '',
      'tags.mirror',
      withDeclarations(
        subOverrideStyle(subOverrides?.['tags.mirror']),
        boxFor(mirrorSigil(identity.mirror).id),
      ),
    )
    : '';
  const own = [
    action,
    categoryIcon,
    mirror,
    stanceTagIconHtml(identity, subOverrides, boxFor),
  ].filter(Boolean);
  const tagMarks = footerTagMarkIds(identity, category)
    .map(sigilId => tagMarkHtml(sigilId, subOverrides, fit, boxFor));
  return FooterMarkOrder(tagMarks, own);
}

// The footer's accessible name: the names of its marks, in the order they are drawn.
function footerLabel(identity, category)
{
  const tagIds = footerTagMarkIds(identity, category);
  const ids = FooterMarkOrder(tagIds, ownMarkIds(identity, category));
  const labelOf = id => ACTION_SIGILS[id]?.label ?? TRADITION_SIGILS[id]?.label ?? footerWords.blank;
  return FooterMarkLabels(ids, labelOf);
}

export function cardSigilsHtml(identity, subOverrides = null) {
  if (!identity) return '';
  const mark = identity.mirror ? mirrorSigil(identity.mirror).mark : ACTION_SIGILS[identity.action];
  // The existing bottom layer owns the footer. School and other tags use the rail.
  // Order: the action mark, the category mark (Arcane or Divine only), then a
  // mirrored Spell's basic mark. Tradition-aware cards use the type label;
  // generic callers retain the historical basic's word.
  const category = identity.traditions ? categoryMark(identity) : null;
  const attributes = (identity.traditions ? ` data-traditions="${esc(identity.traditions.join(' '))}" data-spell-category="${esc(identity.category || 'spell')}"` : '')
    + (identity.mirror ? ` data-mirror="${esc(identity.mirror)}"` : '')
    + (identity.stanceTag ? ` data-stance-tag="${esc(identity.stanceTag)}"` : '');
  const icons = identity.markHidden
    ? []
    : footerIcons(identity, category, subOverrides, FooterFitAttribute());
  const label = esc(bandLabel(identity, mark));
  const labelStyle = subOverrideStyle(subOverrides?.['tags.label']);
  const bandStyle = bandOverrideStyle(subOverrides?.tags, FooterBoxStyle(icons.length));
  const markNames = identity.markHidden || !footerTagMarkIds(identity, category).length
    ? footerWords.blank
    : footerLabel(identity, category);
  const nameAttribute = markNames
    ? FillTemplate(footerWords.groupAttributes, { label: esc(markNames) })
    : footerWords.blank;
  return `<div class="card-sigil-band" data-card-binding="tags"`
    + ` data-primary-sigil="${esc(identity.action)}"${attributes}${nameAttribute}${bandStyle}>`
    + icons.join('')
    + `<span class="card-type-name" data-sub-component="tags.label"${labelStyle} data-card-layer="8">${label}</span></div>`;
}

// The word an inspection row names its mark by: the triangle's own word for the stance and its tag.
function inspectionLabel(identity, kind, mark)
{
  const stanceWords = {
    action: identity.stanceLabel,
    tag: identity.tagLabel,
  };
  return stanceWords[kind] || mark.label;
}

export function sigilExplanationHtml(identity) {
  if (!identity) return '';
  const category = identity.traditions ? categoryMark(identity) : null;
  if (identity.markHidden) return '';
  const ownRows = [['action', identity.action], ...(category ? [['tradition', category]] : []),
    ['mirror', identity.mirror], ['tag', identity.tagIcon]];
  const tagRows = footerTagMarkIds(identity, category).map(id => [footerWords.kinds.footerTag, id]);
  const identities = [...FooterMarkOrder(tagRows, ownRows), ['school', identity.school]];
  return `<div class="inspection-sigils">${identities.map(([kind, rawId]) => {
    const catalog = kind === 'school' ? SCHOOL_SIGILS : kind === 'tradition' ? TRADITION_SIGILS : ACTION_SIGILS;
    const sigilKind = kind === 'tag'
      ? 'action'
      : kind;
    const id = kind === 'mirror' && rawId ? mirrorSigil(rawId).id : rawId;
    const mark = kind === 'mirror' && rawId ? mirrorSigil(rawId).mark : Object.hasOwn(catalog, id) ? catalog[id] : null;
    const label = mark
      ? inspectionLabel(identity, kind, mark)
      : '';
    return mark
      ? `<div class="inspection-sigil-row">${sigilHtml(id, sigilKind)}`
        + `<span><b>${esc(label)}</b>: ${esc(mark.help)}</span></div>`
      : '';
  }).join('')}</div>`;
}

// Shorten repeated prose, keeping numeric markup, target scope, turn limits,
// charge expiry/stacking and HP-payment floors intact.
export function compactCardRules(html) {
  // "Deal" drops only before its amount ("Deal 6 damage" reads "6 damage"); "Deal damage equal to ..." keeps its verb.
  return html.replace(/\s+/g, ' ').replace(/(^|\. |: )Deal (?=(?:<[^>]+>)*\d)/g, '$1')
    .replace(/, plus (\d+) for each ((?:<span class="st-bleed">)?[A-Za-z][A-Za-z ]*?(?:<\/span>)?) on the target(?=[.;]|$)/g, ', +$1 per target $2')
    .replace(/At the start of your turn, gain (\d+) ([A-Za-z][A-Za-z ]*?) and take (\d+) damage(?=[.;]|$)/g, 'Your turn start: +$1 $2; take $3 damage')
    .replace(/to the selected enemy/g, 'to target')
    .replace(/to every living enemy/g, 'to all enemies')
    .replace(/card\(s\)/g, 'cards')
    .replace(/Draw ((?:<[^>]+>)*\d+(?:<\/[^>]+>)*) cards/g, 'Draw $1')
    .replace(/If you have (?:starstoneCharge|Starstone Charge)/g, 'With Starstone')
    .replace(/Apply (<span\b[^>]*>[^<]*<\/span>|\{starstoneCharge\}|\d+) starstoneCharge to yourself/g, 'Gain $1 Starstone')
    .replace(/Starstone Charge/g, 'Starstone')
    // Concealed's amount and duration stay on the face; inspection owns its
    // shared definition, including the effects that reveal it.
    .replace(/\. Concealment\. Sweep and Holy revelation clear it\./g, '.')
    .replace(/If you previously played at least (\d+) ([\w-]+) cards this turn/g, 'If $1+ $2 cards played this turn')
    .replace(/ and If /g, ' and ')
    .replace(/once per turn from this family/g, 'once per turn per family')
    .replace(/HP; the payment must leave at least one HP/g, 'HP (leave at least 1 HP)')
    .replace(/Your next /g, t('combat.sigil.nextShort') + ' ')
    .replace(/minimum zero/g, 'min 0')
    .replace(/this charge cannot stack with itself/g, 'cannot stack with itself').trim();
}
