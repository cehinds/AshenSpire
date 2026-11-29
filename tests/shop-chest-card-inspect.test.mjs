import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { gameProfileShopStock } from '../src/model/gameProfileRewards.js';
import { mountConfiguredShop } from '../src/ui/screens/shop.js';
import { MountGameProfileOffers } from '../src/ui/components/gameProfileOffers.js';
import { clearSelection } from '../src/ui/components/cardSelection.js';
import { renderCard } from '../src/ui/components/card.js';
import { CONFIRMATION_INPUT_SHIELD_MS } from '../src/ui/components/confirmationModal.js';

// Merchant thumbnails and reward choices open the shared contextual inspector.
const profile = resolveGameProfile({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {},
});
const registries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);

function withGlobalDom(fn)
{
    const { dom, globals } = withKitDom((dom, globals) => ({ dom, globals }));
    const saved = Object.fromEntries(Object.keys(globals).map(key => [key, globalThis[key]]));
    Object.assign(globalThis, globals);
    dom.document.documentElement = dom.document.body;
    dom.document.getSelection = () => null;
    let pending = null;
    try
    {
        const out = fn(dom);
        if (out?.then)
        {
            pending = out;
            return out.finally(() => restore());
        }
        return out;
    }
    finally
    {
        if (!pending)
        {
            restore();
        }
    }
    function restore()
    {
        clearSelection();
        for (const [key, value] of Object.entries(saved))
        {
            if (value === undefined)
            {
                delete globalThis[key];
            }
            else
            {
                globalThis[key] = value;
            }
        }
    }
}
const modal = () => document.querySelector('.card-inspection-modal');
const tap = face =>
{
    face.dispatchEvent(new Event('pointerdown', { pointerType: 'touch', bubbles: true }));
    face.click();
};
// Owner 2026-11-20: a reward face tap selects; the selected card's (i) opens its modal.
const inspect = face =>
{
    tap(face);
    face.querySelector('.card-info-button').click();
};

function mountShop(kind = 'combatCards', cinders = 100000)
{
    const run = createRunState({
            seed: 71,
            classId: 'reaver',
            registries,
        }),
        rng = createRng(71);
    run.cinders = cinders;
    const offer = gameProfileShopStock(
        registries,
        run,
        rng,
        { shopId: 'market' },
    );
    const app = document.createElement('main');
    app.id = 'app';
    document.body.append(app);
    const taken = [], sold = [];
    mountConfiguredShop(app, {
        registries,
        run,
        offer,
        meta: {
            settings: {},
        },
        onTake: (...args) => taken.push(args),
        onSell: (...args) => sold.push(args),
        onLeave()
        {},
    });
    const shelf = app.querySelector(`[data-shop-shelf="${kind}"]`);
    return {
        app,
        shelf,
        rows: [...shelf.querySelectorAll('.merchant-offer')],
        offer,
        taken,
        sold,
    };
}

test('shop card thumbnails preserve complete artwork without a separate info button', () =>
    withGlobalDom(() =>
    {
        const { rows, offer } = mountShop('combatCards');
        const cards = offer.options.filter(option => option.kind === 'combatCards');
        assert.ok(rows.length > 0, 'the stock has card offers');
        rows.forEach((row, index) =>
        {
            assert.equal(row.querySelector('.card-info-button'), null);
            const face = renderCard(
                registries,
                {
                    cardId: cards[index].id,
                    instanceId: 'reference',
                    upgraded: false,
                },
                { inspection: false },
            );
            assert.equal(
                row.querySelector('.playing-card-art')?.getAttribute('src'),
                face.querySelector('.playing-card-art')?.getAttribute('src'),
            );
            assert.equal(
                row.querySelectorAll('[data-card-art-component]').length,
                face.querySelectorAll('[data-card-art-component]').length,
                'all object/effect layers survive',
            );
            assert.equal(
                row.querySelector('.merchant-thumbnail .card'),
                null,
                'no miniature card text',
            );
        });
    }));

test('non-card shop offers get no (i)', () => withGlobalDom(() =>
{
    const { app } = mountShop('combatCards');
    for (
        const kind of [
            'relics',
            'potions',
            'weapons',
            'armor',
        ]
    )
    {
        const shelf = app.querySelector(`[data-shop-shelf="${kind}"]`);
        if (shelf)
        {
            assert.equal(
                shelf.querySelectorAll('.card-info-button').length,
                0,
                kind,
            );
        }
    }
}));

test('row text and thumbnail repeatedly open the card inspector without buying', () =>
    withGlobalDom(() =>
    {
        const {
            rows,
            offer,
            taken,
        } = mountShop('combatCards');
        const cardIds = offer.options.filter(option => option.kind === 'combatCards').map(option =>
            option.id
        );
        rows.forEach((row, at) =>
        {
            const thumb = row.querySelector('.merchant-thumbnail');
            row.querySelector('.merchant-offer-details').click();
            const dialog = modal();
            assert.ok(dialog, 'row text opens the shared inspector');
            assert.equal(
                dialog.querySelector('.card[data-level="inspect"]')?.dataset.cardId,
                cardIds[at],
                "it shows that row's card",
            );
            assert.ok(dialog.querySelector('[data-act="buy"]'), 'Buy is offered');
            dialog.querySelector('.card-inspection-back').click();
            assert.equal(modal(), null);
            assert.equal(
                document.activeElement,
                thumb,
                'closing returns focus to the thumbnail',
            );
            thumb.click();
            assert.ok(modal(), 'thumbnail reopens the same reading');
            modal().querySelector('.modal-close').click();
            assert.ok(thumb.querySelector('.playing-card-art'), 'thumbnail keeps its artwork');
        });
        assert.deepEqual(
            taken,
            [],
            'inspecting never buys',
        );
        // No buy review is opened either: nothing but the inspector appeared.
        assert.equal(document.querySelector('.beat-review, [data-shop-review]'), null);
    }));

test('armament and collectible rows inspect with Back and Buy', () => withGlobalDom(() =>
{
    const { app, taken } = mountShop();
    for (
        const kind of [
            'weapons',
            'armor',
            'relics',
            'potions',
        ]
    )
    {
        for (const row of app.querySelectorAll(`[data-shop-shelf="${kind}"] .merchant-offer`))
        {
            row.querySelector('.merchant-offer-details').click();
            assert.ok(modal(), kind);
            assert.ok(modal().querySelector('[data-act="buy"]'), `${kind} offers Buy`);
            modal().querySelector('.card-inspection-back').click();
        }
    }
    assert.deepEqual(taken, []);
}));

test('inspector Buy forwards one guarded row purchase through the buy review, and row Buy never inspects', () =>
    withGlobalDom(async () =>
    {
        const { rows, taken } = mountShop();
        // The inspector presses the row's armed Buy with element.click(), which a browser sends with detail 0.
        for (const control of document.querySelectorAll('[data-shop-action="buy"]'))
        {
            control.click = function()
            {
                this.dispatchEvent(new Event('click', { bubbles: true, detail: 0 }));
            };
        }
        rows[0].querySelector('.merchant-thumbnail').click();
        modal().querySelector('[data-act="buy"]').click();
        assert.equal(modal(), null);
        assert.equal(
            taken.length,
            0,
            'Buy asks before it spends (owner, 2026-11-19)',
        );
        document.querySelector('.confirmation-confirm').click();
        assert.equal(taken.length, 1);
        rows[1].querySelector('[data-shop-action="buy"]').click();
        assert.equal(taken.length, 1);
        document.querySelector('.confirmation-confirm').click();
        assert.equal(taken.length, 2);
        assert.equal(modal(), null);
        // The review's focus timer and input shield run before the kit DOM's globals are taken away.
        await new Promise(resolve => setTimeout(resolve, CONFIRMATION_INPUT_SHIELD_MS + 50));
    }));

test('unaffordable and newly disabled merchant actions cannot buy from inspection', () =>
    withGlobalDom(() =>
    {
        const { rows, taken } = mountShop('combatCards', 0);
        const row = rows[0];
        row.querySelector('.merchant-thumbnail').click();
        const buy = modal().querySelector('[data-act="buy"]');
        assert.equal(buy.disabled, true);
        assert.ok(
            modal().querySelector('.card-action-reason')?.textContent,
            'disabled Buy explains why',
        );
        buy.click();
        assert.deepEqual(taken, []);
        modal().querySelector('.card-inspection-back').click();
    }));

test('merchant inspection rereads the live row disabled state before committing', () =>
    withGlobalDom(() =>
    {
        const { rows, taken } = mountShop();
        rows[0].querySelector('.merchant-thumbnail').click();
        rows[0].querySelector('[data-shop-action="buy"]').disabled = true;
        const buy = modal().querySelector('[data-act="buy"]');
        buy.click();
        assert.equal(buy.disabled, true);
        assert.deepEqual(taken, []);
        modal().querySelector('.card-inspection-back').click();
    }));

test('merchant keyboard activation opens inspection', () => withGlobalDom(() =>
{
    const { rows, taken } = mountShop();
    rows[0].dispatchEvent(new Event('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
    }));
    assert.ok(modal());
    modal().querySelector('.card-inspection-back').click();
    rows[0].querySelector('[data-shop-action="buy"]').dispatchEvent(
        new Event('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
        }),
    );
    assert.equal(modal(), null);
    assert.deepEqual(taken, []);
}));

// ---- Chest / treasure card picks inspect before taking a card. ----
function mountChest()
{
    const app = document.createElement('main');
    app.id = 'app';
    document.body.append(app);
    const run = {
        class: 'reaver',
        deck: [],
        sideboard: [],
        cinders: 0,
        xp: 0,
        skills: {},
    };
    const ids = [
        'frostNova',
        'scholarsInsight',
        'guardCounter',
    ];
    const claims = [];
    const offer = {
        id: '1:node:treasure',
        options: ids.map(id => ({ kind: 'combatCards', id })),
        taken: [],
        claimed: null,
        takeCount: 1,
    };
    const claim = to => i =>
    {
        claims.push([to, i]);
        offer.taken.push(i);
        offer.claimed = i;
    };
    MountGameProfileOffers(app, {
        registries,
        run,
        offer,
        title: 'Treasure',
        onTake: claim('library'),
        onContinue()
        {},
        onAddToDeck: claim('deck'),
    });
    return {
        faces: [...app.querySelectorAll('.reward-choice-face')],
        ids,
        claims,
    };
}
const chosen = faces => faces.map(face => face.classList.contains('is-chosen'));

// Owner 2026-11-20: the card's own modal answers where it goes, Add to deck or Send to library, one click.
test('a chest card tap selects it and shows its (i); the (i) opens Add to deck and Send to library without claiming', () =>
    withGlobalDom(() =>
    {
        const {
            faces,
            ids,
            claims,
        } = mountChest();
        assert.equal(faces.length, 3);
        assert.deepEqual(chosen(faces), [
            false,
            false,
            false,
        ]);
        tap(faces[1]);
        assert.equal(
            modal(),
            null,
            'a tap never opens the modal',
        );
        assert.deepEqual(
            chosen(faces),
            [
                false,
                true,
                false,
            ],
            'the tap chose the card',
        );
        faces[1].querySelector('.card-info-button').click();
        assert.equal(modal().querySelector('.card[data-level="inspect"]')?.dataset.cardId, ids[1]);
        assert.deepEqual(
            [...modal().querySelectorAll('.card-inspection-act')].map(node => node.textContent)
                .sort(),
            ['Add to deck', 'Send to library'],
        );
        modal().querySelector('.card-inspection-back').click();
        assert.deepEqual(
            chosen(faces),
            [
                false,
                true,
                false,
            ],
            'Back keeps the pick',
        );
        assert.deepEqual(
            claims,
            [],
            'Back claims nothing',
        );
    }));

for (const [act, to] of [['addToDeck', 'deck'], ['addToLibrary', 'library']])
{
    // The claim reaches the host synchronously on the click (this file's DOM helper is synchronous).
    test(`chest ${act} claims that card exactly once in one click`, () => withGlobalDom(() =>
    {
        const { faces, claims } = mountChest();
        inspect(faces[2]);
        const commit = modal().querySelector(`[data-act="${act}"]`);
        commit.click();
        commit.click();
        assert.equal(modal(), null);
        assert.equal(
            document.querySelector('.confirmation-modal'),
            null,
            'no second page',
        );
        assert.deepEqual(claims, [[to, 2]]);
    }));
}
