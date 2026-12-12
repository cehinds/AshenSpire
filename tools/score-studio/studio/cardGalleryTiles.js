// The card tiles of the Cards gallery: their caption, rank shift marks and in-place update.
// Split from cardGallery.js with no change in behaviour.
import {
    CardMounts,
    TagCardView,
} from '../engineAdapter.js';
import {
    DomEvent,
    DomTag,
    KeyName,
} from './kit/dom.js';
import {
    STALE_TEXT_CHIP,
} from './cardText.js';
import {
    state,
} from './studioState.js';
import {
} from './cardGallery.js';
import {
    RankShift,
} from './cardFace.js';
import {
    ActForRank,
    CardTypeNameOf,
    ScoreCardEntry,
} from './cardModel.js';
import {
    BuildGalleryCaption,
    BuildGalleryTile,
    GalleryMetaText,
} from './galleryTile.js';
import {
    COLORLESS_CLASS,
    HIDDEN_CLASS,
    NEW_DRAFT_CLASS,
    SHIFT_COUNT_BADGE_ID,
    WEIGHTS_IMPACT_SUMMARY_ID,
} from './cardGallery.js';
import {
    CardMayEnter,
    CardPlaces,
} from '../../../engine/kernel/cardCategory.js';
import { CardTypeRegistry } from './liveCardTypes.js';
import { EscapeHtml } from './studioCore.js';
import { DecorateTile } from './kit/tileActions.js';
import { GalleryClassName } from './galleryClasses.js';
import { GalleryKind } from '../workingContext.js';
import {
    GalleryTileClass,
    GalleryTileSelector,
    SELECTED_TILE_CLASS,
    SelectStudioCard,
} from './galleryActive.js';
import { HasStaleText } from './cardText.js';
import { RankName } from '../../../src/model/combatPower.js';
import { RankShiftOf, RenderCardWithLayers } from './cardFace.js';
import { StudioText } from '../studioText.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import { RequestGalleryRedraw } from './workspace/gallery/galleryRedraw.js';
import { StudioUi } from './studioState.js';
import toolbarConfig from './galleryToolbarConfig.js';

const SELECT_KEYS = new Set([
    KeyName.Enter,
    KeyName.Space,
]);
export const TileText = Object.freeze({
    shiftUp: 'gallery.tiles.shiftUp',
    shiftDown: 'gallery.tiles.shiftDown',
    cp: 'gallery.tiles.cp',
    overriddenMark: 'gallery.tiles.overriddenMark',
    rankAct: 'gallery.tiles.rankAct',
    itemOption: 'gallery.tiles.itemOption',
    classless: 'gallery.toolbar.classless',
    shiftedSome: 'gallery.shift.some',
    shiftedNone: 'gallery.shift.none',
});

const TileClass = Object.freeze({
    shiftUp: 'shift-up',
    shiftDown: 'shift-down',
    metaSelector: '.gal-meta',
    insertAtEnd: 'beforeend',
    stage: 'studio-card-stage',
    meta: 'studio-card-meta',
});

export const CARD_TILE_KIND = toolbarConfig.tileKinds.card;


function shiftedRankCount()
{
    let shifted = 0;
    for (const card of state.cards)
    {
        const now = ScoreCardEntry(card).rank;
        const base = state.baselineRanks[card.id];
        if (base !== undefined && now !== base)
        {
            shifted++;
        }
    }
    return shifted;
}

export function ComputeShiftCount()
{
    const shifted = shiftedRankCount();
    const badge = document.getElementById(SHIFT_COUNT_BADGE_ID);
    badge.textContent = String(shifted);
    badge.classList.toggle(HIDDEN_CLASS, shifted === 0);
    const summary = document.getElementById(WEIGHTS_IMPACT_SUMMARY_ID);
    if (summary)
    {
        summary.textContent = shifted
            ? StudioText(TileText.shiftedSome, { count: shifted })
            : StudioText(TileText.shiftedNone);
    }
    return shifted;
}

function shiftHtmlFor(def, sc)
{
    const baseRank = state.baselineRanks[def.id];
    const shift = RankShiftOf(sc.rank, baseRank);
    if (shift === RankShift.same)
    {
        return '';
    }
    const rose = shift === RankShift.up;
    const shiftClass = rose
        ? TileClass.shiftUp
        : TileClass.shiftDown;
    const textKey = rose
        ? TileText.shiftUp
        : TileText.shiftDown;
    const text = StudioText(textKey, {
        from: baseRank,
        to: sc.rank,
    });
    return `<span class="${shiftClass}">${EscapeHtml(text)}</span>`;
}

function decorateCardTile(tile, def)
{
    DecorateTile(
        tile,
        {
            kind: CARD_TILE_KIND,
            id: def.id,
            name: def.name,
        },
    );
    StudioUi.cardSelectionUi?.decorateTile(tile, def);
    StudioUi.cardEditorDockUi?.decorateTile(tile, def);
    StudioUi.deckWorkspaceUi?.decorateTile(tile, def);
}

export function UpdateCardTileInPlace(cardId)
{
    if (IsWorkspaceOn())
    {
        RequestGalleryRedraw();
        return;
    }
    const tile = document.querySelector(GalleryTileSelector(GalleryKind.Cards, cardId));
    const def = state.cards.find(card => card.id === cardId);
    if (!tile || !def)
    {
        return;
    }
    const sc = ScoreCardEntry(def);
    RenderCardWithLayers(
        def,
        tile.querySelector(`.${TileClass.stage}`),
        sc,
    );
    tile.querySelector(`.${TileClass.meta}`).replaceChildren(cardCaption(def, sc));
    tile.title = cardTileTitle(sc);
    tile.classList.toggle(NEW_DRAFT_CLASS, Boolean(def._newDraft));
    decorateCardTile(tile, def);
    StudioUi.deckListPanelUi?.refresh();
}

function cardClassText(def)
{
    const classId = def.class;
    return classId && classId !== COLORLESS_CLASS
        ? GalleryClassName(classId)
        : StudioText(TileText.classless);
}

// A card no deck can hold is never scored, so its tile shows no CP.
function cardCpText(def, sc)
{
    if (!CardMayEnter(CardTypeRegistry(), def, CardPlaces.deck))
    {
        return '';
    }
    const mark = sc.overridden
        ? StudioText(TileText.overriddenMark)
        : '';
    return StudioText(
        TileText.cp,
        {
            cp: sc.cp,
            mark,
        },
    );
}

function cardMetaText(def, sc)
{
    return GalleryMetaText([
        cardClassText(def),
        CardTypeNameOf(def),
        cardCpText(def, sc),
    ]);
}

function cardCaption(def, sc)
{
    const caption = BuildGalleryCaption(def.name, cardMetaText(def, sc));
    const meta = caption.querySelector(TileClass.metaSelector);
    const staleChip = HasStaleText(def)
        ? STALE_TEXT_CHIP
        : '';
    meta.insertAdjacentHTML(
        TileClass.insertAtEnd,
        shiftHtmlFor(def, sc) + staleChip,
    );
    return caption;
}

function cardTileTitle(sc)
{
    return StudioText(
        TileText.rankAct,
        {
            rank: RankName(sc.rank),
            act: ActForRank(sc.rank),
        },
    );
}

function cardTileClassName(def)
{
    const classes = [GalleryTileClass[GalleryKind.Cards]];
    if (def.id === state.selectedCardId)
    {
        classes.push(SELECTED_TILE_CLASS);
    }
    if (def._newDraft)
    {
        classes.push(NEW_DRAFT_CLASS);
    }
    return classes.join(' ');
}

function cardStage(def, sc)
{
    const stage = document.createElement(DomTag.Div);
    stage.className = TileClass.stage;
    TagCardView(
        stage,
        CardMounts.studioGallery,
    );
    RenderCardWithLayers(
        def,
        stage,
        sc,
    );
    return stage;
}

/** The card's face as the Cards gallery draws it, for the workspace gallery's card tiles. */
export function CardFaceStage(def)
{
    return cardStage(def, ScoreCardEntry(def));
}

export function cardTile(def)
{
    const sc = ScoreCardEntry(def);
    const tile = BuildGalleryTile({
        kind: CARD_TILE_KIND,
        id: def.id,
        name: def.name,
        artNode: cardStage(def, sc),
        captionNodes: cardCaption(def, sc),
        captionClass: TileClass.meta,
        className: cardTileClassName(def),
    });
    tile.title = cardTileTitle(sc);
    tile.dataset.cardId = def.id;
    const selectTile = () =>
    {
        SelectStudioCard(def.id);
    };
    tile.addEventListener(DomEvent.Click, selectTile);
    tile.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.target === tile && SELECT_KEYS.has(event.key))
        {
            event.preventDefault();
            selectTile();
        }
    });
    decorateCardTile(tile, def);
    return tile;
}
