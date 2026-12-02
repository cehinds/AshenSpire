import { balance } from '../../content/balance.js';
import { StatusTreatmentFilter } from '../cardArtTreatmentCss.js';
import { ConfiguredCardArtRules, MatchingCardArtRules } from '../globalCardArtLayers.js';
import { esc } from './tooltip.js';

// Engravings follow the 360 × 540 illustrated frame. The upper-left corner is
// deliberately open for either cost ribbon layout.
const engravings = {
    runes: {
        edge: 'M0-35V-19L7-10 0 0-7-10 0-19M0 0L6 10 0 19-6 10ZM0 19V35',
        corner: 'M-15 0H0L19 19V33M-5 3L2-3 8 3 2 9ZM11 12L17 10 22 15 19 21Z',
        crest: 'M-34 0H-16L-9-5 0 0 9-5 16 0H34M-17 0L-10 4-4 0M4 0L10 4 17 0',
        jewel: 'M0-6 6 0 0 6-6 0Z',
    },
    sunburst: {
        edge: 'M0-35V-13M0 13V35M0-12Q11 0 0 12Q-11 0 0-12ZM-8 0H8M0-7V7',
        corner: 'M-19 1Q3-4 18 17L21 34M0-5V3M7-3 4 5M13 1 7 8M18 7 11 11M21 14 14 15',
        crest: 'M-33 2H-14Q0-12 14 2H33M-15 0-20-4M-11-5-14-10M-5-7-6-13M0-8V-15M5-7 6-13M11-5 14-10M15 0 20-4',
        jewel: 'M-5 1A5 5 0 0 1 5 1A5 5 0 0 1-5 1Z',
    },
    leaves: {
        edge: 'M0-38C10-20-6-10 1 2S-6 23 0 37M2-22Q-10-24-7-12Q1-12 2-22ZM0 7Q13 6 9 17Q1 17 0 7Z',
        corner: 'M-20 1Q5-3 21 24L21 33M-6 0Q-7-10 5-7Q5 0-6 0ZM11 11Q20 1 23 9Q22 15 11 11Z',
        crest: 'M-34 1Q-20-4-5 1M34 1Q20-4 5 1M-11-1Q-20-10-23-6Q-22 0-11-1ZM11-1Q20-10 23-6Q22 0 11-1Z',
        jewel: 'M0 5Q-9-3 0-9Q9-3 0 5Z',
    },
    barbs: {
        edge: 'M0-38-2-24 7-16 1-16 5-4-2 0 3 12-4 17 0 37M0-21-8-13-2-14M1 11 9 15 4 5',
        corner: 'M-20 0-6-1-10-7 6 1 2 5 16 12 13 16 23 32 20 15 26 18 18 6',
        crest: 'M-35 0-21 1-26-5-12-2-15-7-4-3M35 0 21 1 26-5 12-2 15-7 4-3',
        jewel: 'M-6-5Q0-10 6-5L5 1 2 2 0 7-2 2-5 1ZM-3-3H-1M1-3H3',
    },
    plates: {
        edge: 'M-3-35H3V-21L6-17V-6L3-3V22L0 29-3 22V3L-6-1V-15L-3-19ZM-5-11H5M-3 11H3',
        corner: 'M-21-2H-3L22 23V35L16 29V24L-5 4H-16ZM-5-1V3M4 6 8 2M13 15 17 11',
        crest: 'M-35-2H-15L-8 4H8L15-2H35M-29 2H-17L-10 8H10L17 2H29',
        jewel: 'M-6-5H6L8-1 4 3H-4L-8-1Z',
    },
};

function color(value)
{
    return /^#[\da-f]{6}$/i.test(value) ? value : 'currentColor';
}

export function CardTrimCatalog(registries)
{
    return registries?.balance?.illustratedCard?.trims ?? balance.illustratedCard.trims ?? {};
}

export function CardTrimFor(def, registries)
{
    if (def?.art?.trim === null)
    {
        return null;
    }
    const catalog = CardTrimCatalog(registries);
    const valid = id => Object.hasOwn(catalog, id) && Object.hasOwn(engravings, catalog[id]?.motif);
    const manual = def?.art?.trim;
    if (valid(manual))
    {
        return { ...catalog[manual], id: manual };
    }
    // Rules are in ascending priority and source order. A later equal-priority rule wins.
    const rules = ConfiguredCardArtRules(registries);
    const match = MatchingCardArtRules(def, rules)
        .findLast(rule => rule.target === 'trim' && valid(rule.trimId));
    return match ? { ...catalog[match.trimId], id: match.trimId } : null;
}

export function CardTrimFinish(trim)
{
    if (!trim)
    {
        return '';
    }
    const filter = StatusTreatmentFilter(trim.finish) || 'none';
    return `;--card-trim-finish:${esc(filter)}`;
}

// The cost ribbon occupies the unfinished upper-left length of the bezel.
const bezel = 'M81 12H283L289 8H325L349 32V223L352 229V448L349 454V508'
    + 'L329 530H285L279 527H81L75 530H31L11 508V454L8 448V229L11 223V98';

function ornaments(drawing)
{
    const { corner, edge, crest } = drawing;
    const path = (drawing, transform) => `<path transform="${transform}" d="${drawing}"/>`;
    const corners = [
        'translate(316 25)',
        'translate(316 517) scale(1 -1)',
        'translate(44 517) scale(-1 -1)',
    ].map((transform) => path(corner, transform)).join('');
    const rails = [
        'translate(340 172)',
        'translate(20 172) scale(-1 1)',
        'translate(340 378)',
        'translate(20 378) scale(-1 1)',
    ].map((transform) => path(edge, transform)).join('');
    const crowns = path(crest, 'translate(180 25)') + path(crest, 'translate(180 517) scale(1 -1)');
    return corners + rails + crowns;
}

function metalGradient(metal, shadow)
{
    const stops = [
        ['0%', metal],
        ['14%', '#f2eee7'],
        ['23%', metal],
        ['36%', shadow],
        ['43%', metal],
        ['47%', '#fbf6e9'],
        ['52%', metal],
        ['69%', shadow],
        ['79%', metal],
        ['86%', '#e4e6df'],
        ['92%', metal],
        ['100%', shadow],
    ];
    const bands = stops.map(([at, tint]) => `<stop offset="${at}" stop-color="${tint}"/>`);
    return '<linearGradient id="alloy" gradientUnits="userSpaceOnUse"'
        + ' x1="18" y1="55" x2="320" y2="484">' + bands.join('') + '</linearGradient>'
        + '<linearGradient id="chasing" href="#alloy" x1="-14" y1="-24" x2="18" y2="28"/>';
}

function bezelSurface(shadow)
{
    return `<use href="#rim" transform="translate(0 1.2)" stroke="${shadow}" stroke-width="8.4"/>`
        + '<use href="#rim" stroke="#211c1a" stroke-width="7.2"/>'
        + '<use href="#rim" stroke="url(#alloy)" stroke-width="5.6"/>'
        + '<use href="#rim" transform="translate(1.7 1.7)" stroke="#171519"'
        + ' stroke-opacity=".78" stroke-width="1.25"/>'
        + '<use href="#rim" transform="translate(-1.7 -1.7)" stroke="url(#alloy)"'
        + ' stroke-width="1.25"/>'
        + '<path d="M85 9.8H126M216 9.8H249M288 6H305M350 94V113M353 301V341'
        + 'M9 126V155M6.3 298V322M10 506L24 521M108 525H143M239 525H258"'
        + ' stroke="#fffaf0" stroke-opacity=".73" stroke-width="1.15"/>';
}

function insetJewel(drawing, enamel, metal)
{
    return `<path d="${drawing}" fill="${enamel}" stroke="#201c21" stroke-width="3.8"/>`
        + `<path d="${drawing}" fill="${enamel}" stroke="${metal}" stroke-width="1.7"/>`
        + '<g clip-path="url(#gem-cut)">'
        + '<path d="M-10-8 2-7-2 1-8 4Z" fill="#fffcf1" opacity=".65"/>'
        + '<path d="M2-7 9-3-2 1Z" fill="#fff" opacity=".24"/>'
        + '<path d="M-2 1 9-3 4 8-3 9Z" fill="#161222" opacity=".5"/></g>';
}

function materialImage(trim)
{
    const drawing = engravings[trim.motif];
    const metal = color(trim.metal);
    const shadow = color(trim.shadow);
    const enamel = color(trim.enamel);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="540"'
        + ' viewBox="0 0 360 540" fill="none" stroke-linecap="round" stroke-linejoin="round">'
        + `<defs>${metalGradient(metal, shadow)}<path id="rim" d="${bezel}"/>`
        + `<g id="work">${ornaments(drawing)}</g>`
        + `<clipPath id="gem-cut"><path d="${drawing.jewel}"/></clipPath>`
        + `<g id="gem">${insetJewel(drawing.jewel, enamel, metal)}</g></defs>`
        + bezelSurface(shadow)
        + `<use href="#work" transform="translate(.6 1)" stroke="${shadow}" stroke-width="5.4"/>`
        + '<use href="#work" stroke="url(#chasing)" stroke-width="3.5"/>'
        + '<use href="#work" transform="translate(-.55 -.75)" stroke="#fff8e8"'
        + ' stroke-opacity=".46" stroke-width=".85"/>'
        + '<use href="#gem" transform="translate(180 25)"/>'
        + '<use href="#gem" transform="translate(180 517)"/></svg>';
    // A private SVG document keeps paint references independent of the page's base URL.
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function CardTrimHtml(trim, plane)
{
    if (!trim)
    {
        return '';
    }
    return `<div class="ic-plane card-trim-engraving" data-card-layer="${plane}"`
        + ` data-trim-motif="${esc(trim.motif)}" style="z-index:${plane}">`
        + `<img class="card-trim-metal" src="${materialImage(trim)}" alt=""`
        + ' aria-hidden="true" draggable="false"/></div>';
}
