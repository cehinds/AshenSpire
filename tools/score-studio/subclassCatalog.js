// Subclass list authoring uses the same generated definitions for preview, editing and game export.
import {
    SUBCLASS_CATALOG,
    GenerateSubclassCatalog,
    RefreshSubclassCard,
} from '../../src/model/subclassCardGenerator.js';
import {
    ValidateSubclassCatalog,
    SerializeSubclassCatalog,
} from '../../src/model/subclassCatalogExport.js';
import { CardDefinitionToScoreFace } from '../../src/model/cardUpgradeCp.js';
import { ScoreCard, CombatPower, RankOf } from '../../src/model/combatPower.js';
import { scoring as shippedScoring } from '../../src/content/generated/scoring.js';
import { SelectionOptions } from './workingContext.js';
import { StudioText } from './studioText.js';
import { DomTag, DomEvent } from './studio/kit/dom.js';

const clone = value => structuredClone(value);
const esc = value =>
    String(value ?? '').replace(
        /[&<>"']/g,
        ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]),
    );
const DECK_PREFIX = 'subclass-list.';
const SUBCLASS_REPLACE_ID = 'subclass-replace';
const CARD_STUDIO_FIELDS = new Set(['face', 'scoringOverride', 'kindIds', 'cardRatingValues']);
const SHOWN_ERROR_COUNT = 3;
const SHOWN_MISSING_COUNT = 3;
const DEFAULT_SEED = 'subclasses';
const CATALOG_KIND = 'ashenspire.subclassCatalog';
const CATALOG_DOWNLOAD_NAME = 'ashenspire-subclass-catalog.json';
const CATALOG_EXPORT_ENDPOINT = '/__studio/subclass-catalog';
const JSON_CONTENT_TYPE = 'application/json';
const CATALOG_SCORING_NOTE = 'Uses the card renderer static mechanical baseline. '
    + 'Conditional and next-card effects use estimated reliability.';
const CARDS_PER_LIST = 15;
const ALL_VALUE = 'all';
const EMPTY_JOIN = '';
const PAINT_DELAY_MS = 30;
const URL_REVOKE_DELAY_MS = 1000;
const ERROR_CLASS = 'is-error';
const OPEN_SUBCLASS_SELECTOR = '[data-open-subclass]';
const ElementId = Object.freeze(
    {
        dialog: 'subclass-catalog-modal',
        classSelect: 'subclass-class',
        styleSelect: 'subclass-style',
        rank: 'subclass-rank',
        seed: 'subclass-seed',
        status: 'subclass-status',
        scoreNote: 'subclass-score-note',
        count: 'subclass-count',
        preview: 'subclass-preview',
        openButton: 'btn-subclass-lists',
        previewButton: 'btn-subclass-preview',
        generateButton: 'btn-subclass-generate',
        downloadButton: 'btn-subclass-download',
        exportButton: 'btn-subclass-export',
        importInput: 'input-subclass-catalog',
        cardSearch: 'card-search',
        deckFilter: 'filter-deck',
    },
);
const RESET_FILTER_IDS = Object.freeze(
    [
        'filter-type',
        'filter-class',
        'filter-rank',
        'filter-shift',
    ],
);
const CHOICE_IDS = Object.freeze(
    [
        ElementId.classSelect,
        ElementId.styleSelect,
        ElementId.rank,
        ElementId.seed,
    ],
);
const errorSummary = errors =>
{
    const shown = errors.slice(0, SHOWN_ERROR_COUNT).join(' ');
    if (errors.length <= SHOWN_ERROR_COUNT)
    {
        return shown;
    }
    return shown + StudioText(
        'toolsDialogs.subclassCatalog.moreErrors',
        { count: errors.length - SHOWN_ERROR_COUNT },
    );
};

function metadataForState(state)
{
    const rows = new Map(
        (state.customDecks || []).flatMap(deck =>
            Array.isArray(deck.subclassMetadata) ? deck.subclassMetadata : []
        ).map(row => [row.cardId, row]),
    );
    for (const row of state.subclassCatalog?.metadata || [])
    {
        rows.set(row.cardId, row);
    }
    return [...rows.values()];
}

export function cleanSubclassCard(card)
{
    const clean = Object.fromEntries(
        Object.entries(clone(card)).filter(([key]) =>
            !key.startsWith('_') && !CARD_STUDIO_FIELDS.has(key)
        ),
    );
    if (clean.upgrade && typeof clean.upgrade === 'object')
    {
        clean.upgrade = cleanSubclassCard(clean.upgrade);
    }
    return clean;
}

/** Deck metadata also survives the existing full Studio bundle round trip. */
export function subclassListsForState(state)
{
    const lists = new Map((state.subclassCatalog?.lists || []).map(list => [list.id, clone(list)]));
    // Exported cards are ordinary Core registry entries on the next page load.
    for (const style of SUBCLASS_CATALOG)
    {
        if (lists.has(style.id))
        {
            continue;
        }
        const cardIds = (state.cards || []).filter(card =>
            card.id?.startsWith(`subclass.${style.id}.`) && card.class === style.classId
        ).map(card => card.id);
        if (cardIds.length)
        {
            lists.set(style.id, {
                id: style.id,
                classId: style.classId,
                name: style.name,
                cardIds,
            });
        }
    }
    for (const deck of state.customDecks || [])
    {
        if (!deck.id?.startsWith(DECK_PREFIX))
        {
            continue;
        }
        const id = deck.id.slice(DECK_PREFIX.length);
        const style = SUBCLASS_CATALOG.find(row => row.id === id);
        if (!style)
        {
            continue;
        }
        lists.set(id, {
            id,
            classId: style.classId,
            name: style.name,
            cardIds: [...(deck.cardIds || [])],
        });
    }
    return [...lists.values()];
}

function sameJson(left, right)
{
    if (left === right)
    {
        return true;
    }
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object')
    {
        return false;
    }
    if (Array.isArray(left) || Array.isArray(right))
    {
        return Array.isArray(left) && Array.isArray(right)
            && left.length === right.length
            && left.every((value, index) => sameJson(value, right[index]));
    }
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length
        && keys.every(key => Object.hasOwn(right, key) && sameJson(left[key], right[key]));
}

function refreshForExport(card, prior, scoring = shippedScoring)
{
    if (Number.isInteger(prior?.requestedRank))
    {
        return RefreshSubclassCard(card, {
            scoring,
            requestedRank: prior.requestedRank,
            rebuildText: false,
        });
    }
    const original = cleanSubclassCard(card);
    const rankOf = definition =>
        RankOf(
            CombatPower(
                ScoreCard(CardDefinitionToScoreFace(definition, { scoring }), scoring).raw,
                definition.rarity,
                scoring,
            ),
            scoring,
        );
    const minimum = Math.max(
        1,
        rankOf(original),
        original.upgrade ? rankOf({ ...original, ...original.upgrade }) : 0,
    );
    // Plain game cards carry their authored signature but no recipe metadata.
    // Recover a compatible budget without changing that signature or its menu;
    // measured rank alone can be below the mechanical budget that produced it.
    for (let requestedRank = minimum; requestedRank <= scoring.rank.maxRank; requestedRank++)
    {
        const refreshed = RefreshSubclassCard(original, {
            scoring,
            requestedRank,
            rebuildText: false,
        });
        if (
            sameJson(refreshed.upgrade, original.upgrade)
            && sameJson(refreshed.upgradeMenu, original.upgradeMenu)
        )
        {
            return refreshed;
        }
    }
    return RefreshSubclassCard(original, { scoring, requestedRank: minimum, rebuildText: false });
}

// Always export the current edited cards. Missing list members are errors, never silently dropped.
export function currentSubclassCatalog(state, subclassIds = null)
{
    const allowed = subclassIds ? new Set(subclassIds) : null;
    const lists = subclassListsForState(state).filter(list => !allowed || allowed.has(list.id));
    if (!lists.length)
    {
        throw new Error(StudioText('toolsDialogs.subclassCatalog.noLists'));
    }
    const cardsById = new Map((state.cards || []).map(card => [card.id, card]));
    const ids = [...new Set(lists.flatMap(list => list.cardIds))];
    const missing = ids.filter(id => !cardsById.has(id));
    if (missing.length)
    {
        const shownIds = missing.slice(0, SHOWN_MISSING_COUNT)
            .join(StudioText('toolsDialogs.subclassCatalog.listSeparator'));
        throw new Error(StudioText(
            'toolsDialogs.subclassCatalog.missingCards',
            { ids: shownIds },
        ));
    }
    const seed = state.subclassCatalog?.seed
        ?? (state.customDecks || []).find(deck => deck.id?.startsWith(DECK_PREFIX))?.subclassSeed
        ?? DEFAULT_SEED;
    const priorMetadata = new Map(metadataForState(state).map(row => [row.cardId, row]));
    const catalog = {
        formatVersion: 1,
        kind: CATALOG_KIND,
        seed,
        cards: ids.map(id =>
            cleanSubclassCard(
                refreshForExport(cardsById.get(id), priorMetadata.get(id), state.scoring),
            )
        ),
        lists,
    };
    catalog.metadata = catalog.cards.map(card =>
    {
        const prior = priorMetadata.get(card.id) || {};
        const raw =
            ScoreCard(CardDefinitionToScoreFace(card, { scoring: state.scoring }), state.scoring)
                .raw;
        const cp = CombatPower(raw, card.rarity, state.scoring);
        const { signatureUpgrade: previousSignature, ...notes } = clone(prior);
        const after = card.upgrade ? { ...card, ...card.upgrade } : null;
        const upgradedRaw = after
            ? ScoreCard(CardDefinitionToScoreFace(after, { scoring: state.scoring }), state.scoring)
                .raw
            : null;
        const upgradedCp = after ? CombatPower(upgradedRaw, after.rarity, state.scoring) : null;
        return {
            ...notes,
            cardId: card.id,
            projectedRaw: raw,
            projectedCp: cp,
            projectedRank: RankOf(cp, state.scoring),
            ...(after
                ? {
                    signatureUpgrade: {
                        projectedRaw: upgradedRaw,
                        projectedCp: upgradedCp,
                        projectedRank: RankOf(upgradedCp, state.scoring),
                    },
                }
                : {}),
            ...(Number.isFinite(prior.targetCp) ? { miss: cp !== prior.targetCp } : {}),
        };
    });
    catalog.summary = {
        cardCount: catalog.cards.length,
        subclassCount: lists.length,
        scoring: CATALOG_SCORING_NOTE,
        missCount: catalog.metadata.filter(row => row.miss).length,
    };
    const errors = ValidateSubclassCatalog(catalog);
    if (errors.length)
    {
        throw new Error(errorSummary(errors));
    }
    return catalog;
}

/** Validate completely before changing cards or lists, preserving unrelated authored content. */
export function mergeSubclassCatalog(
    state,
    catalog,
    { replace = false, normalize = value => value } = {},
)
{
    const errors = ValidateSubclassCatalog(catalog);
    if (errors.length)
    {
        throw new Error(errorSummary(errors));
    }
    const owned = new Set(subclassListsForState(state).flatMap(list => list.cardIds));
    const existing = new Map((state.cards || []).map(card => [card.id, card]));
    for (const card of catalog.cards)
    {
        if (!existing.has(card.id))
        {
            continue;
        }
        if (!owned.has(card.id))
        {
            throw new Error(StudioText(
                'toolsDialogs.subclassCatalog.outsideLists',
                { id: card.id },
            ));
        }
        if (!replace)
        {
            throw new Error(StudioText('toolsDialogs.subclassCatalog.alreadyListed'));
        }
    }
    const cards = catalog.cards.map(card =>
        normalize({ ...cleanSubclassCard(card), _custom: true, _generated: true, _autoName: false })
    );
    const incomingIds = new Set(cards.map(card => card.id));
    const incomingLists = new Set(catalog.lists.map(list => list.id));
    const lists = [
        ...subclassListsForState(state).filter(list => !incomingLists.has(list.id)),
        ...clone(catalog.lists),
    ];
    const metadata = [
        ...metadataForState(state).filter(row => !incomingIds.has(row.cardId)),
        ...(Array.isArray(catalog.metadata) ? clone(catalog.metadata) : []),
    ];
    const decks = (state.customDecks || []).filter(deck =>
        !catalog.lists.some(list => deck.id === DECK_PREFIX + list.id)
    );
    for (const list of catalog.lists)
    {
        decks.push({
            id: DECK_PREFIX + list.id,
            name: list.name,
            assignedClassId: list.classId,
            isActiveDeckList: false,
            cardIds: [...list.cardIds],
            notes: SUBCLASS_CATALOG.find(style => style.id === list.id)?.description || '',
            subclassSeed: catalog.seed,
            subclassMetadata: metadata.filter(row => list.cardIds.includes(row.cardId)),
        });
    }
    return {
        cards: [...cards, ...(state.cards || []).filter(card => !incomingIds.has(card.id))],
        customDecks: decks,
        subclassCatalog: {
            formatVersion: 1,
            kind: catalog.kind,
            seed: catalog.seed,
            lists,
            metadata,
        },
        selectedCardId: cards[0]?.id ?? state.selectedCardId,
    };
}

export function upgradeNames(card)
{
    const names = {
        dmg: StudioText('toolsDialogs.subclassCatalog.upgrade.dmg'),
        blk: StudioText('toolsDialogs.subclassCatalog.upgrade.blk'),
        poise: StudioText('toolsDialogs.subclassCatalog.upgrade.poise'),
        stk: StudioText('toolsDialogs.subclassCatalog.upgrade.stk'),
        addStatus: StudioText('toolsDialogs.subclassCatalog.upgrade.addStatus'),
        cost: StudioText('toolsDialogs.subclassCatalog.upgrade.cost'),
        hits: StudioText('toolsDialogs.subclassCatalog.upgrade.hits'),
        element: StudioText('toolsDialogs.subclassCatalog.upgrade.element'),
        range: StudioText('toolsDialogs.subclassCatalog.upgrade.range'),
        targeting: StudioText('toolsDialogs.subclassCatalog.upgrade.targeting'),
        maneuver: StudioText('toolsDialogs.subclassCatalog.upgrade.maneuver'),
        school: StudioText('toolsDialogs.subclassCatalog.upgrade.school'),
        'fx:heal': StudioText('toolsDialogs.subclassCatalog.upgrade.fxHeal'),
        'fx:cleanse': StudioText('toolsDialogs.subclassCatalog.upgrade.fxCleanse'),
        'fx:unexhaust': StudioText('toolsDialogs.subclassCatalog.upgrade.fxUnexhaust'),
        'fx:unethereal': StudioText('toolsDialogs.subclassCatalog.upgrade.fxUnethereal'),
        'fx:steady': StudioText('toolsDialogs.subclassCatalog.upgrade.fxSteady'),
        'fx:block': StudioText('toolsDialogs.subclassCatalog.upgrade.fxBlock'),
        'fx:counter': StudioText('toolsDialogs.subclassCatalog.upgrade.fxCounter'),
    };
    const signature = StudioText('toolsDialogs.subclassCatalog.upgrade.signature');
    return [
        ...(card.upgrade ? [signature] : []),
        ...(card.upgradeMenu || []).map(kind =>
            names[kind] || String(kind).replace(/^fx:/, '').replace(/([a-z])([A-Z])/g, '$1 $2')
        ),
    ];
}

function downloadCatalog(catalog)
{
    const url = URL.createObjectURL(
        new Blob([SerializeSubclassCatalog(catalog)], { type: JSON_CONTENT_TYPE }),
    );
    const a = Object.assign(document.createElement(DomTag.Anchor), {
        href: url,
        download: CATALOG_DOWNLOAD_NAME,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), URL_REVOKE_DELAY_MS);
}

function cardCombatPower(card, scoring)
{
    const face = CardDefinitionToScoreFace(card, { scoring });
    return CombatPower(ScoreCard(face, scoring).raw, card.rarity, scoring);
}

function scoreNoteText(misses, adapted, hasMetadata)
{
    const missesPart = hasMetadata
        ? StudioText(
            'toolsDialogs.subclassCatalog.scoreNoteMisses',
            {
                misses,
                adapted,
            },
        )
        : '';
    return StudioText(
        'toolsDialogs.subclassCatalog.scoreNote',
        { misses: missesPart },
    );
}

function countText(listCount)
{
    const tokens = {
        count: listCount,
        cards: listCount * CARDS_PER_LIST,
    };
    return listCount === 1
        ? StudioText('toolsDialogs.subclassCatalog.countOne', tokens)
        : StudioText('toolsDialogs.subclassCatalog.countMany', tokens);
}

function cardScoreText(cp, meta, scoring)
{
    const hasTarget = Number.isFinite(meta?.targetCp);
    const missPart = hasTarget && meta.targetCp !== cp
        ? StudioText('toolsDialogs.subclassCatalog.scoreMiss')
        : '';
    const targetPart = hasTarget
        ? StudioText(
            'toolsDialogs.subclassCatalog.scoreTarget',
            {
                target: meta.targetCp,
                miss: missPart,
            },
        )
        : '';
    return StudioText(
        'toolsDialogs.subclassCatalog.score',
        {
            cp,
            rank: RankOf(cp, scoring),
            target: targetPart,
        },
    );
}

function rulesSpan(text)
{
    return `<span class="subclass-card-rules">${esc(text)}</span>`;
}

function upgradesSpan(card)
{
    const separator = StudioText('toolsDialogs.subclassCatalog.listSeparator');
    const names = upgradeNames(card).join(separator)
        || StudioText('toolsDialogs.subclassCatalog.upgradesNone');
    const text = StudioText(
        'toolsDialogs.subclassCatalog.upgrades',
        { names },
    );
    return `<span class="subclass-card-upgrades">${esc(text)}</span>`;
}

function renderMemberItem(id, cards, metadata, scoring)
{
    const card = cards.get(id);
    if (!card)
    {
        const missingText = StudioText(
            'toolsDialogs.subclassCatalog.missingCard',
            { id },
        );
        return `<li><strong>${esc(missingText)}</strong></li>`;
    }
    const meta = metadata.get(id);
    const adaptations = meta?.adaptations || [];
    const scoreText = cardScoreText(cardCombatPower(card, scoring), meta, scoring);
    const adaptationSpan = adaptations.length
        ? rulesSpan(adaptations.join(' '))
        : '';
    return `<li><strong>${esc(card.name)}</strong>${rulesSpan(scoreText)}${
        rulesSpan(card.textTemplate || '')
    }${upgradesSpan(card)}${adaptationSpan}</li>`;
}

function renderListDetail(members, cards, metadata, scoring)
{
    if (!members.length)
    {
        return StudioText('toolsDialogs.subclassCatalog.notGenerated');
    }
    const missingCount = members.filter(id => !cards.has(id)).length;
    const missingPart = missingCount
        ? StudioText(
            'toolsDialogs.subclassCatalog.summaryMissing',
            { count: missingCount },
        )
        : '';
    const summary = StudioText(
        'toolsDialogs.subclassCatalog.summaryCards',
        {
            count: members.length,
            missing: missingPart,
        },
    );
    const items = members.map(id => renderMemberItem(id, cards, metadata, scoring)).join('');
    return `<details><summary>${summary}</summary><ol>${items}</ol></details>`;
}

function renderViewButton(styleId)
{
    const label = StudioText('toolsDialogs.subclassCatalog.viewCards');
    return `<button class="s-btn" type="button" data-open-subclass="${
        esc(styleId)
    }">${label}</button>`;
}

function renderStyleRow(style, view)
{
    const list = view.lists.find(row => row.id === style.id);
    const detail = renderListDetail(list?.cardIds || [], view.cards, view.metadata, view.scoring);
    const viewButton = !view.isPreview && list
        ? renderViewButton(style.id)
        : '';
    const description = `<span class="subclass-style-description">${
        esc(style.description || '')
    }</span>`;
    return `<tr><th scope="row">${esc(style.name)}${description}</th><td>${
        esc(style.classId)
    }</td><td>${detail}${viewButton}</td></tr>`;
}

function renderTableHead()
{
    const headings = [
        StudioText('toolsDialogs.subclassCatalog.headSubclass'),
        StudioText('toolsDialogs.subclassCatalog.headClass'),
        StudioText('toolsDialogs.subclassCatalog.headCards'),
    ];
    const cells = headings.map(heading => `<th scope="col">${heading}</th>`).join('');
    return `<thead><tr>${cells}</tr></thead>`;
}

function renderPreviewTable(styles, view)
{
    const caption = view.isPreview
        ? StudioText('toolsDialogs.subclassCatalog.captionPreview')
        : StudioText('toolsDialogs.subclassCatalog.captionLists');
    const rows = styles.map(style => renderStyleRow(style, view)).join('');
    return `<table><caption>${caption}</caption>${renderTableHead()}<tbody>${rows}</tbody></table>`;
}

// Both arguments are already safe HTML; callers escape authored text.
function optionHtml(value, label)
{
    return `<option value="${value}">${label}</option>`;
}

function renderStyleOptions(styles)
{
    const allOption = optionHtml(ALL_VALUE, StudioText('dialogs.subclassCatalog.allSubclasses'));
    const styleOptions = styles.map(style => optionHtml(esc(style.id), esc(style.name)));
    return allOption + styleOptions.join(EMPTY_JOIN);
}

function openingStatus(isLocalServer)
{
    return isLocalServer
        ? StudioText('toolsDialogs.subclassCatalog.openLocal')
        : StudioText('toolsDialogs.subclassCatalog.openWeb');
}

// Card counts that differ from their target power, and cards with rules adjustments.
function metadataCounts(shownMetadata, cards, scoring)
{
    const misses = shownMetadata.filter(row =>
    {
        const card = cards.get(row.cardId);
        return card && Number.isFinite(row.targetCp)
            && cardCombatPower(card, scoring) !== row.targetCp;
    }).length;
    const adapted = shownMetadata.filter(row => row.adaptations?.length).length;
    return {
        misses,
        adapted,
    };
}

async function postCatalog(catalog)
{
    const response = await fetch(CATALOG_EXPORT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': JSON_CONTENT_TYPE },
        body: JSON.stringify({ catalog, rebuild: true }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok)
    {
        throw new Error(result.error || StudioText('toolsDialogs.subclassCatalog.exportFailed'));
    }
    return result;
}

export function initSubclassCatalogUi(ctx)
{
    const {
        state,
        isLocalServer,
        pushHistory,
        saveDraft,
        syncAllViews,
        toast,
        normalizeStudioCard,
        studioCardOverrides,
    } = ctx;
    const el = id => document.getElementById(id);
    const dialog = el(ElementId.dialog);
    // Persist/reconstruct lists from existing full Studio bundles and exported game cards.
    for (const list of subclassListsForState(state))
    {
        if (!(state.customDecks || []).some(deck => deck.id === DECK_PREFIX + list.id))
        {
            state.customDecks.push({
                id: DECK_PREFIX + list.id,
                name: list.name,
                assignedClassId: list.classId,
                isActiveDeckList: false,
                cardIds: [...list.cardIds],
            });
        }
    }
    let preview = null;
    let busy = false;
    const matchesChoice = (choiceId, value) =>
        el(choiceId).value === ALL_VALUE || value === el(choiceId).value;
    const selectedIds = () =>
        SUBCLASS_CATALOG.filter(style =>
            matchesChoice(ElementId.classSelect, style.classId)
            && matchesChoice(ElementId.styleSelect, style.id)
        ).map(style => style.id);
    const status = (text, error = false) =>
    {
        el(ElementId.status).textContent = text;
        el(ElementId.status).classList.toggle(ERROR_CLASS, error);
    };

    function populateStyles()
    {
        const value = el(ElementId.styleSelect).value;
        const styles = SUBCLASS_CATALOG.filter(style =>
            matchesChoice(ElementId.classSelect, style.classId)
        );
        el(ElementId.styleSelect).innerHTML = renderStyleOptions(styles);
        if (styles.some(style => style.id === value))
        {
            el(ElementId.styleSelect).value = value;
        }
    }

    function currentView(ids)
    {
        const lists = preview?.lists || subclassListsForState(state);
        const cards = new Map((preview?.cards || state.cards).map(card => [card.id, card]));
        const metadata = new Map(
            (preview?.metadata || metadataForState(state)).map(row => [row.cardId, row]),
        );
        const listedIds = new Set(
            lists.filter(list => ids.has(list.id)).flatMap(list => list.cardIds),
        );
        return {
            lists,
            cards,
            metadata,
            shownMetadata: [...metadata.values()].filter(row => listedIds.has(row.cardId)),
            scoring: state.scoring,
            isPreview: Boolean(preview),
        };
    }

    function renderButtons(ids)
    {
        const hasLists = subclassListsForState(state).some(list => ids.has(list.id));
        el(ElementId.downloadButton).disabled = busy || !hasLists;
        el(ElementId.exportButton).disabled = busy || !hasLists || !isLocalServer;
        el(ElementId.generateButton).disabled = busy;
        el(ElementId.previewButton).disabled = busy;
    }

    function render()
    {
        const ids = new Set(selectedIds());
        const styles = SUBCLASS_CATALOG.filter(style => ids.has(style.id));
        const view = currentView(ids);
        const { misses, adapted } = metadataCounts(view.shownMetadata, view.cards, view.scoring);
        el(ElementId.scoreNote).textContent = scoreNoteText(
            misses,
            adapted,
            view.shownMetadata.length > 0,
        );
        el(ElementId.count).textContent = countText(styles.length);
        el(ElementId.preview).innerHTML = renderPreviewTable(styles, view);
        renderButtons(ids);
    }

    function generate()
    {
        const ids = selectedIds();
        if (!ids.length)
        {
            throw new Error(StudioText('toolsDialogs.subclassCatalog.selectOne'));
        }
        const rankText = el(ElementId.rank).value;
        return GenerateSubclassCatalog(
            {
                subclassIds: ids,
                seed: el(ElementId.seed).value.trim() || DEFAULT_SEED,
                ...(rankText ? { rank: Number(rankText) } : {}),
            },
            { scoring: state.scoring },
        );
    }

    function apply(catalog)
    {
        const { selectedCardId, ...next } = mergeSubclassCatalog(
            state,
            catalog,
            {
                replace: el(SUBCLASS_REPLACE_ID).checked,
                normalize: normalizeStudioCard,
            },
        );
        pushHistory();
        Object.assign(state, next);
        ctx.selectCard(selectedCardId, SelectionOptions.DeferredReveal);
        studioCardOverrides.clear();
        preview = null;
        syncAllViews();
        saveDraft({ autoName: false });
        render();
        const counts = {
            cards: catalog.cards.length,
            lists: catalog.lists.length,
        };
        status(StudioText('toolsDialogs.subclassCatalog.added', counts));
        toast(StudioText('toolsDialogs.subclassCatalog.addedToast', counts));
    }

    async function run(button, action)
    {
        if (busy)
        {
            return;
        }
        busy = true;
        const label = button.textContent;
        button.textContent = StudioText('toolsDialogs.subclassCatalog.working');
        status(StudioText('toolsDialogs.subclassCatalog.preparing'));
        render();
        // Leave a paint before scoring a complete set of lists.
        await new Promise(resolve => setTimeout(resolve, PAINT_DELAY_MS));
        try
        {
            await action();
        }
        catch (error)
        {
            status(error.message, true);
        }
        finally
        {
            busy = false;
            button.textContent = label;
            render();
        }
    }

    async function exportIntoGame()
    {
        const catalog = currentSubclassCatalog(state, selectedIds());
        const result = await postCatalog(catalog);
        status(StudioText(
            'toolsDialogs.subclassCatalog.exported',
            {
                cards: result.cardCount ?? catalog.cards.length,
                lists: result.listCount ?? catalog.lists.length,
            },
        ));
        toast(StudioText('toolsDialogs.subclassCatalog.exportedToast'));
    }

    function downloadSelected()
    {
        try
        {
            const catalog = currentSubclassCatalog(state, selectedIds());
            downloadCatalog(catalog);
            status(StudioText(
                'toolsDialogs.subclassCatalog.downloaded',
                { count: catalog.cards.length },
            ));
        }
        catch (error)
        {
            status(error.message, true);
        }
    }

    function openListInGallery(event)
    {
        const button = event.target.closest(OPEN_SUBCLASS_SELECTOR);
        if (!button)
        {
            return;
        }
        const list = subclassListsForState(state).find(row =>
            row.id === button.dataset.openSubclass
        );
        if (!list)
        {
            return;
        }
        for (const id of RESET_FILTER_IDS)
        {
            el(id).value = ALL_VALUE;
        }
        el(ElementId.cardSearch).value = '';
        ctx.selectCard(list.cardIds[0], SelectionOptions.DeferredReveal);
        syncAllViews();
        el(ElementId.deckFilter).value = DECK_PREFIX + list.id;
        syncAllViews();
        dialog.close();
    }

    el(ElementId.openButton).addEventListener(DomEvent.Click, () =>
    {
        preview = null;
        populateStyles();
        render();
        status(openingStatus(isLocalServer));
        dialog.showModal();
    });
    for (const id of CHOICE_IDS)
    {
        el(id).addEventListener(DomEvent.Change, () =>
        {
            preview = null;
            if (id === ElementId.classSelect)
            {
                populateStyles();
            }
            render();
        });
    }
    el(ElementId.previewButton).addEventListener(
        DomEvent.Click,
        event => run(event.currentTarget, () =>
        {
            preview = generate();
            status(StudioText(
                'toolsDialogs.subclassCatalog.previewReady',
                { count: preview.cards.length },
            ));
        }),
    );
    el(ElementId.generateButton).addEventListener(
        DomEvent.Click,
        event => run(event.currentTarget, () => apply(preview || generate())),
    );
    el(ElementId.downloadButton).addEventListener(DomEvent.Click, downloadSelected);
    el(ElementId.importInput).addEventListener(DomEvent.Change, async event =>
    {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file)
        {
            return;
        }
        await run(el(ElementId.generateButton), async () =>
        {
            const catalog = JSON.parse(await file.text());
            apply(catalog);
        });
    });
    el(ElementId.exportButton).hidden = !isLocalServer;
    el(ElementId.exportButton).addEventListener(
        DomEvent.Click,
        event => run(event.currentTarget, exportIntoGame),
    );
    el(ElementId.preview).addEventListener(DomEvent.Click, openListInGallery);
    populateStyles();
    return {
        refresh()
        {
            if (dialog.open && !busy)
            {
                render();
            }
        },
    };
}
