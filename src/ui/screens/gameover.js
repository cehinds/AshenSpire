import { uiIconText } from '../../content/uiIcons.js';
import { engravedIcon } from '../components/engravedIcon.js';
// src/ui/screens/gameover.js — YOU PERISHED / EMBER RESTORED (SPEC §7.4)
//
// THE RUN'S END IS A DECISION DOOR ON THE PAGE (kit §05 body C): Title·L and
// the ornament say what happened, a DetailCard says who and where, a StatStrip
// carries the numbers, a KitLine the final deck, and a WCB0 choice row the
// ways on (Run again, history, title). `.stats-table` stays on the strip as the landmark
// tools/release-shots.mjs reads for `?shot=death`; it draws nothing.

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

// "Slain by Ash Warden · Cleave for 14". The move part drops out when the blow
// had none (a status tick); a run saved before lastHit existed has no line.
export function slainByLine(lastHit)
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

export function mountGameOver(
    app,
    {
        registries,
        game,
        victory,
        onTitle,
        onHistory,
        onRetry = null,
        onRunAgain = null,
        earned = [],
    },
)
{
    sfx.play(
        victory
            ? 'victory'
            : 'youDied',
    );
    if (victory)
    {
        haptic.play('victory'); // the win's own buzz, not the sound id's
    }
    const name = CharacterDisplayName(
        game.customization && game.customization.name,
        runClassIdentity(registries, game).name,
    );
    const glyph = (game.customization && game.customization.glyph) || '';
    const floors = game.mapGraph
        ? ` / ${game.mapGraph.floors}`
        : '';

    // Run again is the way on when the run is saved away; without it (a failed
    // save offers Retry instead) the title stays the primary exit.
    const runAgain = onRunAgain
        ? button({
            label: t('gameover.runAgain'),
            weight: 'primary',
            id: 'run-again',
        })
        : null;
    const toTitle = button({
        label: 'Return to title',
        weight: runAgain
            ? 'secondary'
            : 'primary',
        id: 'to-title',
    });
    const toHistory = onHistory
        ? button({ label: 'Run history', id: 'to-history' })
        : null;

    const retry = onRetry
        ? button({ label: t('save.status.retry'), id: 'retry-finish' })
        : null;

    const cause = victory
        ? ''
        : slainByLine(game.stats.lastHit);

    const deck = kitLine(
        game.deck.map((inst) =>
        {
            const def = resolveCard(registries, inst);
            return kitItem({
                glyph: inst.upgraded
                    ? 'staggered'
                    : 'skill',
                name: def.name,
                attrs: {
                    class: `mini${
                        inst.upgraded
                            ? ' upgraded'
                            : ''
                    }`,
                },
            });
        }),
        { class: 'plain deck-strip' },
    );

    const identity = detailCard({
        eyebrow: 'Forsaken',
        name,
        line: `Floor ${game.floor}${floors} · ${game.stats.fightsWon} fight${
            game.stats.fightsWon === 1
                ? ''
                : 's'
        } won`,
        meta: `Seed ${game.seedString}`,
        children: cause
            ? el('div', { class: 'dc-line go-cause', text: cause })
            : null,
    });
    if (glyph)
    {
        identity.querySelector('.dc-name').appendChild(
            el(
                'span',
                {
                    class: 'go-sigil',
                    style: {
                        marginInlineStart: '.3em',
                    },
                    'aria-hidden': 'true',
                },
                engravedIcon(glyph) || uiIconText(glyph),
            ),
        );
        identity.querySelector('.dc-name').setAttribute(
            'aria-label',
            `${name}, sigil ${uiIconText(glyph)}`,
        );
    }

    const body = decide({
        title: victory
            ? 'Ember restored'
            : 'You perished',
        children: [
            identity,
            statStrip([
                chip({ key: 'Damage dealt', value: game.stats.damageDealt }),
                chip({ key: 'Damage taken', value: game.stats.damageTaken }),
                chip({ key: 'Cinders', value: game.cinders }),
                chip({
                    key: 'Final HP',
                    value: `${
                        victory
                            ? game.hp
                            : 0
                    } / ${game.maxHp}`,
                }),
            ], { class: 'stats-table' }),
            earned.length
                ? el(
                    'div',
                    { class: 'as-detailcard go-earned' },
                    [
                        el('span', { class: 'dc-eyebrow', text: 'Earned' }),
                        ...earned.map((u) =>
                            el(
                                'div',
                                { class: 'dc-line' },
                                [
                                    u.name,
                                    ' ',
                                    statusText(u.kind),
                                ],
                            )
                        ),
                    ],
                )
                : null,
            el(
                'div',
                { class: 'set-section-head' },
                [
                    eyebrow('Final deck'),
                    titleS(
                        `${game.deck.length} card${
                            game.deck.length === 1
                                ? ''
                                : 's'
                        }`,
                        {
                            tag: 'h3',
                        },
                    ),
                ],
            ),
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
        ],
    });
    if (!victory)
    {
        body.querySelector('.as-title-l').dataset.tone = 'loss';
    }

    const door = pageDoor({
        eyebrow: victory
            ? 'The climb'
            : 'The climb ends',
        title: victory
            ? 'Victory'
            : 'Defeat',
        size: 'md',
        body,
        className: 'gameover-door',
        attrs: {
            'aria-label': victory
                ? 'Ember restored'
                : 'You perished',
        },
    });
    app.innerHTML = '';
    app.appendChild(el(
        'div',
        { class: 'screen gameover' },
        door,
    ));

    toTitle.addEventListener('click', onTitle);
    if (toHistory)
    {
        toHistory.addEventListener('click', onHistory);
    }
    if (retry)
    {
        retry.addEventListener('click', onRetry);
    }
    if (runAgain)
    {
        runAgain.addEventListener('click', onRunAgain);
    }
    (runAgain || toTitle).focus({ preventScroll: true });
}
