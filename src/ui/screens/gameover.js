// src/ui/screens/gameover.js — YOU PERISHED / EMBER RESTORED (SPEC §7.4)
//
// THE RUN'S END IS A DECISION DOOR ON THE PAGE (kit §05 body C): Title·L and
// the ornament say what happened, a DetailCard says who and where, a StatStrip
// carries the numbers, a KitLine the final deck, and a WCB0 choice row the
// ways on (Run again, history, title). `.stats-table` stays on the strip as the landmark
// tools/release-shots.mjs reads for `?shot=death`; it draws nothing.

import { uiIconText } from '../../content/uiIcons.js';
import { engravedIcon } from '../components/engravedIcon.js';
import { resolveCard } from '../../model/registries.js';
import { runClassIdentity } from '../../model/classCard.js';
import { CharacterDisplayName } from '../../model/characterName.js';
import { t } from '../strings.js';
import { sfx } from '../sfx.js';
import { haptic } from '../haptics.js';
import {
    el,
    pageDoor,
    decide,
    detailCard,
    statStrip,
    chip,
    kitLine,
    kitItem,
    eyebrow,
    titleS,
    button,
    choiceRow,
    statusText,
} from '../kit/index.js';

const SOUNDS = Object.freeze({
    victory: 'victory',
    defeat: 'youDied',
});
const BUTTON_IDS = Object.freeze({
    runAgain: 'run-again',
    toTitle: 'to-title',
    toHistory: 'to-history',
    retry: 'retry-finish',
});
const BUTTON_WEIGHTS = Object.freeze({
    primary: 'primary',
    secondary: 'secondary',
});
const DECK_GLYPHS = Object.freeze({
    upgraded: 'staggered',
    base: 'skill',
});
const GAMEOVER_CLASSES = Object.freeze({
    screen: 'screen gameover',
    door: 'gameover-door',
    deckStrip: 'plain deck-strip',
    deckItem: 'mini',
    deckItemUpgraded: ' upgraded',
    cause: 'dc-line go-cause',
    sigil: 'go-sigil',
    statsTable: 'stats-table',
    earned: 'as-detailcard go-earned',
    earnedEyebrow: 'dc-eyebrow',
    earnedLine: 'dc-line',
    deckHead: 'set-section-head',
});
const SELECTORS = Object.freeze({
    detailName: '.dc-name',
    title: '.as-title-l',
});
const SIGIL_GAP = '.3em';
const DOOR_SIZE = 'md';
const DECK_TITLE_TAG = 'h3';
const LOSS_TONE = 'loss';

function plural(count)
{
    return count === 1
        ? ''
        : 's';
}

function playEndCues(victory)
{
    sfx.play(
        victory
            ? SOUNDS.victory
            : SOUNDS.defeat,
    );
    // The win's own buzz, not the sound id's.
    if (victory)
    {
        haptic.play('victory');
    }
}

function buildButtons({
    onHistory,
    onRetry,
    onRunAgain,
})
{
    // Run again is the way on when the run is saved away; without it (a failed
    // save offers Retry instead) the title stays the primary exit.
    const runAgain = onRunAgain
        ? button({
            label: t('gameover.runAgain'),
            weight: BUTTON_WEIGHTS.primary,
            id: BUTTON_IDS.runAgain,
        })
        : null;
    const toTitle = button({
        label: 'Return to title',
        weight: runAgain
            ? BUTTON_WEIGHTS.secondary
            : BUTTON_WEIGHTS.primary,
        id: BUTTON_IDS.toTitle,
    });
    const toHistory = onHistory
        ? button({ label: 'Run history', id: BUTTON_IDS.toHistory })
        : null;
    const retry = onRetry
        ? button({ label: t('save.status.retry'), id: BUTTON_IDS.retry })
        : null;
    return {
        runAgain,
        toTitle,
        toHistory,
        retry,
    };
}

function deckItem(registries, instance)
{
    const definition = resolveCard(registries, instance);
    const upgradedClass = instance.upgraded
        ? GAMEOVER_CLASSES.deckItemUpgraded
        : '';
    return kitItem({
        glyph: instance.upgraded
            ? DECK_GLYPHS.upgraded
            : DECK_GLYPHS.base,
        name: definition.name,
        attrs: {
            class: `${GAMEOVER_CLASSES.deckItem}${upgradedClass}`,
        },
    });
}

function addSigil(
    identity,
    name,
    glyph,
)
{
    const nameNode = identity.querySelector(SELECTORS.detailName);
    nameNode.appendChild(el(
        'span',
        {
            class: GAMEOVER_CLASSES.sigil,
            style: {
                marginInlineStart: SIGIL_GAP,
            },
            'aria-hidden': 'true',
        },
        engravedIcon(glyph) || uiIconText(glyph),
    ));
    nameNode.setAttribute(
        'aria-label',
        `${name}, sigil ${uiIconText(glyph)}`,
    );
}

function identityCard(
    game,
    name,
    victory,
)
{
    const cause = victory
        ? ''
        : SlainByLine(game.stats.lastHit);
    const floors = game.mapGraph
        ? ` / ${game.mapGraph.floors}`
        : '';
    const fightsWon = game.stats.fightsWon;
    return detailCard({
        eyebrow: 'Forsaken',
        name,
        line: `Floor ${game.floor}${floors} · ${fightsWon} fight${plural(fightsWon)} won`,
        meta: `Seed ${game.seedString}`,
        children: cause
            ? el('div', { class: GAMEOVER_CLASSES.cause, text: cause })
            : null,
    });
}

function runStats(game, victory)
{
    const finalHp = victory
        ? game.hp
        : 0;
    return statStrip([
        chip({ key: 'Damage dealt', value: game.stats.damageDealt }),
        chip({ key: 'Damage taken', value: game.stats.damageTaken }),
        chip({ key: 'Cinders', value: game.cinders }),
        chip({ key: 'Final HP', value: `${finalHp} / ${game.maxHp}` }),
    ], { class: GAMEOVER_CLASSES.statsTable });
}

function earnedCard(earned)
{
    if (!earned.length)
    {
        return null;
    }
    return el(
        'div',
        { class: GAMEOVER_CLASSES.earned },
        [
            el('span', { class: GAMEOVER_CLASSES.earnedEyebrow, text: 'Earned' }),
            ...earned.map((unlock) =>
                el(
                    'div',
                    { class: GAMEOVER_CLASSES.earnedLine },
                    [
                        unlock.name,
                        ' ',
                        statusText(unlock.kind),
                    ],
                )
            ),
        ],
    );
}

function deckHeading(deckSize)
{
    return el(
        'div',
        { class: GAMEOVER_CLASSES.deckHead },
        [
            eyebrow('Final deck'),
            titleS(`${deckSize} card${plural(deckSize)}`, { tag: DECK_TITLE_TAG }),
        ],
    );
}

function bodyChildren({
    game,
    victory,
    earned,
    identity,
    deck,
    buttons,
})
{
    const {
        retry,
        runAgain,
        toHistory,
        toTitle,
    } = buttons;
    return [
        identity,
        runStats(game, victory),
        earnedCard(earned),
        deckHeading(game.deck.length),
        deck,
        // WCB0 choice: both ways on share the half preset of the door's width.
        choiceRow({
            buttons: [
                retry,
                runAgain,
                toHistory,
                toTitle,
            ],
        }),
    ];
}

function decisionBody(parts)
{
    const body = decide({
        title: parts.victory
            ? 'Ember restored'
            : 'You perished',
        children: bodyChildren(parts),
    });
    if (!parts.victory)
    {
        body.querySelector(SELECTORS.title).dataset.tone = LOSS_TONE;
    }
    return body;
}

function endDoor(body, victory)
{
    return pageDoor({
        eyebrow: victory
            ? 'The climb'
            : 'The climb ends',
        title: victory
            ? 'Victory'
            : 'Defeat',
        size: DOOR_SIZE,
        body,
        className: GAMEOVER_CLASSES.door,
        attrs: {
            'aria-label': victory
                ? 'Ember restored'
                : 'You perished',
        },
    });
}

function wireButtons(buttons, {
    onTitle,
    onHistory,
    onRetry,
    onRunAgain,
})
{
    buttons.toTitle.addEventListener('click', onTitle);
    if (buttons.toHistory)
    {
        buttons.toHistory.addEventListener('click', onHistory);
    }
    if (buttons.retry)
    {
        buttons.retry.addEventListener('click', onRetry);
    }
    if (buttons.runAgain)
    {
        buttons.runAgain.addEventListener('click', onRunAgain);
    }
    (buttons.runAgain || buttons.toTitle).focus({ preventScroll: true });
}

// "Slain by Ash Warden · Cleave for 14". The move part drops out when the blow
// had none (a status tick); a run saved before lastHit existed has no line.
export function SlainByLine(lastHit)
{
    if (!lastHit || !lastHit.sourceName)
    {
        return '';
    }
    const move = lastHit.move
        ? ` · ${lastHit.move}`
        : '';
    const amount = Number.isFinite(lastHit.amount)
        ? ` for ${lastHit.amount}`
        : '';
    return `Slain by ${lastHit.sourceName}${move}${amount}`;
}

function readHandlers(options)
{
    return {
        onTitle: options.onTitle,
        onHistory: options.onHistory,
        onRetry: options.onRetry ?? null,
        onRunAgain: options.onRunAgain ?? null,
    };
}

function heroIdentity(registries, game)
{
    const customization = game.customization;
    const name = CharacterDisplayName(
        customization && customization.name,
        runClassIdentity(registries, game).name,
    );
    const glyph = (customization && customization.glyph) || '';
    return { name, glyph };
}

function finalDeck(registries, game)
{
    return kitLine(
        game.deck.map((instance) => deckItem(registries, instance)),
        { class: GAMEOVER_CLASSES.deckStrip },
    );
}

function signedIdentity(
    game,
    hero,
    victory,
)
{
    const identity = identityCard(
        game,
        hero.name,
        victory,
    );
    if (hero.glyph)
    {
        addSigil(
            identity,
            hero.name,
            hero.glyph,
        );
    }
    return identity;
}

export function MountGameOver(app, options)
{
    const {
        registries,
        game,
        victory,
        earned = [],
    } = options;
    const handlers = readHandlers(options);
    playEndCues(victory);
    const hero = heroIdentity(registries, game);
    const buttons = buildButtons(handlers);
    const deck = finalDeck(registries, game);
    const identity = signedIdentity(
        game,
        hero,
        victory,
    );
    const body = decisionBody({
        game,
        victory,
        earned,
        identity,
        deck,
        buttons,
    });
    const door = endDoor(body, victory);
    app.innerHTML = '';
    app.appendChild(el(
        'div',
        { class: GAMEOVER_CLASSES.screen },
        door,
    ));
    wireButtons(buttons, handlers);
}

/** @deprecated Use SlainByLine. */
export const slainByLine = SlainByLine;

/** @deprecated Use MountGameOver. */
export const mountGameOver = MountGameOver;
