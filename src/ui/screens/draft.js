// src/ui/screens/draft.js — Custom Climb "Draft" deck builder.
//
// Presents `rounds` rounds of `choices` cards from the class pool; the player
// picks one each round to add to their starting deck. Deterministic on the
// run's rng (stream 'cardRewards'), so a seed drafts the same offers.
//
// ON THE KIT: a page with the screen's banner (Eyebrow + Title·L), the round
// as a Subtitle, the offer as the kit's Cards in a row, and the tally as a
// StatPair.

import { CardMounts, TagCardView } from '../components/cardViews.js';
import { renderCard } from '../components/card.js';
import { createCardInstance, createIdGen } from '../../model/state.js';
import { el, eyebrow, titleL, subtitle, statPair } from '../kit/index.js';
import { clearSelection } from '../components/cardSelection.js';

const DEFAULT_ROUNDS = 3;
const DEFAULT_CHOICES = 3;
const OFFER_RNG_STREAM = 'cardRewards';
const INSTANCE_ID_PREFIX = 'df';
const PREVIEW_ID_PREFIX = 'preview_';
const DRAFT_CLASSES = Object.freeze({
    screen: 'screen draft',
    grid: 'reward-row draft-grid',
});
const DRAFT_COUNT_ID = 'draft-count';

function drawOffer(
    pool,
    rng,
    choices,
)
{
    const offer = [];
    const remaining = pool.slice();
    for (let offerIndex = 0; offerIndex < choices && remaining.length; offerIndex++)
    {
        const cardId = rng.pick(
            OFFER_RNG_STREAM,
            remaining,
        );
        remaining.splice(
            remaining.indexOf(cardId),
            1,
        );
        offer.push(cardId);
    }
    return offer;
}

function buildRoundPage(
    grid,
    round,
    rounds,
    pickedCount,
)
{
    return el(
        'div',
        { class: DRAFT_CLASSES.screen },
        [
            eyebrow('Custom climb'),
            titleL('Draft your deck'),
            subtitle(`Pick ${round + 1} of ${rounds}: choose a card to add`),
            grid,
            statPair({
                key: 'Drafted so far',
                value: String(pickedCount),
                attrs: {
                    id: DRAFT_COUNT_ID,
                },
            }),
        ],
    );
}

function buildOfferCard(
    registries,
    cardId,
    picked,
)
{
    const ownedCount = picked.filter((instance) => instance.cardId === cardId).length;
    return renderCard(
        registries,
        {
            instanceId: `${PREVIEW_ID_PREFIX}${cardId}`,
            cardId,
            upgraded: false,
        },
        { owned: ownedCount },
    );
}

function removeOneCopy(pool, cardId)
{
    const poolIndex = pool.indexOf(cardId);
    if (poolIndex >= 0)
    {
        pool.splice(
            poolIndex,
            1,
        );
    }
}

function pickCard(draft, cardId)
{
    draft.picked.push(createCardInstance(
        cardId,
        false,
        draft.idGen,
    ));
    // Remove one copy from the pool so later rounds skew fresh.
    removeOneCopy(draft.pool, cardId);
    draft.round += 1;
    if (draft.round >= draft.rounds)
    {
        draft.onDone(draft.picked);
        return;
    }
    renderRound(draft);
}

function renderRound(draft)
{
    const offer = drawOffer(
        draft.pool,
        draft.rng,
        draft.choices,
    );
    const grid = TagCardView(el('div', { class: DRAFT_CLASSES.grid }), CardMounts.draft);
    draft.app.replaceChildren(buildRoundPage(
        grid,
        draft.round,
        draft.rounds,
        draft.picked.length,
    ));

    for (const cardId of offer)
    {
        const card = buildOfferCard(
            draft.registries,
            cardId,
            draft.picked,
        );
        card.addEventListener('click', () => pickCard(draft, cardId));
        grid.appendChild(card);
    }
}

export function MountDraft(app, {
    registries,
    classId,
    rng,
    rounds = DEFAULT_ROUNDS,
    choices = DEFAULT_CHOICES,
    onDone,
})
{
    // cardSelection is a page-wide store: clear it so a card id seen on an
    // earlier surface does not arrive here one beat in.
    clearSelection();
    const draft = {
        app,
        registries,
        rng,
        rounds,
        choices,
        onDone,
        pool: registries.classes.get(classId).cardPool.slice(),
        idGen: createIdGen(INSTANCE_ID_PREFIX),
        picked: [],
        round: 0,
    };
    renderRound(draft);
}

/** @deprecated Use MountDraft. */
export const mountDraft = MountDraft;
