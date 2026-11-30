// Auto-name gives a card its convention name, e.g. "Flame Bolt VII", trimmed to naming.card.limit.
// Auto-named cards are renamed after every mutation, inside the same undo step.
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { CardNameParts, RankName } from '../../../src/model/combatPower.js';
import { NamingSeed } from '../../../src/model/namingPools.js';
import { state, StudioUi } from './studioState.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { ScoreCardEntry } from './cardModel.js';
import { ClearNewDraft, RefreshSubclassEdit, SelectedCardDef } from './cardEdit.js';
import { UpdateCardTileInPlace } from './cardGallery.js';
import { RenderCardWithLayers } from './cardFace.js';
import { UpgradePreview } from './upgradePreview.js';
import { SyncAllViews } from './views.js';
import { StudioText } from '../studioText.js';

const NAME_INPUT_ID = 'edit-name';
const SHEET_TITLE_ID = 'inspector-sheet-title';
const CARD_PREVIEW_ID = 'inspector-card-preview';
const NAME_HINT_ID = 'name-hint';
const NamingText = Object.freeze({
    hint: 'cardsTab.naming.hint',
    trimmed: 'cardsTab.naming.trimmed',
    partSeparator: 'cardsTab.naming.partSeparator',
    noSecondEffect: 'cardsTab.naming.noSecondEffect',
    autoNamed: 'cardsTab.naming.autoNamed',
});
const FACE_UPGRADE_LEVEL = 0;
// How many times Auto-name has rerolled a card's pool words; studio-only, the name itself is saved.
const NAME_ROLL_FIELD = '_nameRoll';

function isWordTable(words)
{
    return Boolean(words) && typeof words === 'object' && !Array.isArray(words);
}

// Table by table and key by key, so a table missing a newer key still finds the shipped word.
function mergedCardWords(ownCard, shippedCard)
{
    const card = {
        ...shippedCard,
    };
    for (const [table, words] of Object.entries(ownCard || {}))
    {
        const shippedWords = shippedCard[table];
        card[table] = isWordTable(shippedWords) && isWordTable(words)
            ? {
                ...shippedWords,
                ...words,
            }
            : words;
    }
    return card;
}

function fallbackNameParts(def, scoreEntry)
{
    return {
        name: def.name,
        effect: null,
        base: null,
        rank: scoreEntry.rank,
        source: null,
        dropped: [],
    };
}

function nameParts(def, scoreEntry = ScoreCardEntry(def))
{
    try
    {
        return CardNameParts(
            scoreEntry.face,
            FACE_UPGRADE_LEVEL,
            NamingScoring(state.scoring),
            NamingSeed(def.id, def[NAME_ROLL_FIELD]),
        );
    }
    catch
    {
        return fallbackNameParts(def, scoreEntry);
    }
}

function renamedAutoNamedCards()
{
    const renamed = [];
    for (const def of state.cards)
    {
        if (!def._autoName)
        {
            continue;
        }
        const name = AutoNameFor(def);
        if (name === def.name)
        {
            continue;
        }
        def.name = name;
        ClearNewDraft(def);
        renamed.push(def);
    }
    return renamed;
}

function refreshSelectedName(selected)
{
    const nameInput = document.getElementById(NAME_INPUT_ID);
    if (document.activeElement !== nameInput)
    {
        nameInput.value = selected.name;
    }
    document.getElementById(SHEET_TITLE_ID).textContent = selected.name;
    RenderCardWithLayers(
        selected,
        document.getElementById(CARD_PREVIEW_ID),
        null,
        UpgradePreview.upgraded,
    );
    RenderNameHint(selected);
    StudioUi.cardEditorDockUi?.refreshEntity?.();
}

// The rank's roman numeral from the naming config, or empty text.
export function RomanFor(rank)
{
    const roman = state.scoring.naming?.roman || shippedScoring.naming?.roman || [];
    return roman[rank] || '';
}

// A config's naming over the shipped word tables, so an older config still names cards.
export function NamingScoring(scoringRef)
{
    const own = scoringRef?.naming;
    if (!own)
    {
        return {
            ...scoringRef,
            naming: shippedScoring.naming,
        };
    }
    // The length limit is not filled in: a config without one has no limit.
    const { limit, ...shippedCard } = shippedScoring.naming.card;
    return {
        ...scoringRef,
        naming: {
            ...shippedScoring.naming,
            ...own,
            card: mergedCardWords(own.card, shippedCard),
        },
    };
}

// The name Auto-name gives a card now: its convention name.
export function AutoNameFor(def, scoreEntry = ScoreCardEntry(def))
{
    return nameParts(def, scoreEntry).name;
}

// Renames every auto-named card whose name has moved; returns the renamed cards.
export function SyncAutoNames({ render = true } = {})
{
    const renamed = renamedAutoNamedCards();
    if (!render || !renamed.length)
    {
        return renamed;
    }
    for (const def of renamed)
    {
        UpdateCardTileInPlace(def.id);
    }
    const selected = SelectedCardDef();
    if (selected && renamed.includes(selected))
    {
        refreshSelectedName(selected);
    }
    return renamed;
}

// Turns Auto-name on for the given cards and renames them, as one undo step.
export function AutoNameSelectedCards(ids)
{
    const selected = new Set(ids);
    const cards = state.cards.filter(card => selected.has(card.id));
    if (!cards.length)
    {
        return;
    }
    PushHistory();
    for (const card of cards)
    {
        ClearNewDraft(card);
        // Auto-name on a card that already has it rerolls its pool words.
        if (card._autoName)
        {
            card[NAME_ROLL_FIELD] = (card[NAME_ROLL_FIELD] || 0) + 1;
        }
        card._autoName = true;
        card.name = AutoNameFor(card);
        card._edited = true;
        RefreshSubclassEdit(card);
    }
    SyncAllViews();
    SaveDraft({
        autoName: false,
    });
    Toast(StudioText(NamingText.autoNamed, { count: cards.length }));
}

// The muted line under Name: what the name is built from.
export function RenderNameHint(def, scoreEntry = ScoreCardEntry(def))
{
    const hint = document.getElementById(NAME_HINT_ID);
    if (!hint)
    {
        return;
    }
    const parts = nameParts(def, scoreEntry);
    const source = parts.source || StudioText(NamingText.noSecondEffect);
    const dropped = parts.dropped?.join(StudioText(NamingText.partSeparator));
    const trimmed = parts.dropped?.length
        ? StudioText(NamingText.trimmed, { parts: dropped })
        : '';
    hint.textContent = StudioText(NamingText.hint, {
        name: parts.name,
        trimmed,
        source,
        rank: RankName(scoreEntry.rank),
    });
}
