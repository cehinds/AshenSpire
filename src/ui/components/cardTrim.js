import { balance } from '../../content/balance.js';
import { StatusTreatmentFilter } from '../cardArtTreatmentCss.js';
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
    const id = def?.art?.trim;
    const catalog = CardTrimCatalog(registries);
    if (!Object.hasOwn(catalog, id) || !Object.hasOwn(engravings, catalog[id]?.motif))
    {
        return null;
    }
    return { id, ...catalog[id] };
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

export function CardTrimHtml(trim, plane)
{
    if (!trim)
    {
        return '';
    }
    const { corner, edge, crest, jewel } = engravings[trim.motif];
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
    const jewels = path(jewel, 'translate(180 25)') + path(jewel, 'translate(180 517) scale(1 -1)');
    const lines = corners + rails + crowns;
    return `<div class="ic-plane card-trim-engraving" data-card-layer="${plane}"`
        + ` data-trim-motif="${esc(trim.motif)}" style="z-index:${plane}">`
        + '<svg viewBox="0 0 360 540" preserveAspectRatio="none" aria-hidden="true"'
        + ' focusable="false" fill="none" stroke-linecap="round" stroke-linejoin="round">'
        + `<g stroke="${color(trim.shadow)}" stroke-width="4.5">${lines}</g>`
        + `<g stroke="${color(trim.metal)}" stroke-width="1.8">${lines}</g>`
        + `<g fill="${color(trim.enamel)}" stroke="${color(trim.metal)}" stroke-width="1.3">`
        + `${jewels}</g></svg></div>`;
}
