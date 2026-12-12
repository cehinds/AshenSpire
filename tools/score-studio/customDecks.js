// tools/score-studio/customDecks.js — pure helpers for custom decks, custom classes, and JSON list export/import.
//
// Keeps custom decks, custom classes, and rebalanced/generated card & item lists cleanly structured,
// serializable to/from JSON, and safe to persist in Score Studio's draft or save to the repo.
import { StudioText } from './studioText.js';
import { WithBoxArt } from './studio/boxArt/boxArtModel.js';
import { KindOf } from './studio/workspace/kinds/kindRegistry.js';
import { PrunedCopies } from './deckCopies.js';

export const STUDIO_BUNDLE_SCHEMA = 'ashenspire.studio.bundle.v1';
export const DEFAULT_CUSTOM_DECKS_PATH = 'games/ashenspire/content/studioDecks.json';

const SLUG_FALLBACK = 'custom';
const CLASS_SLUG_FALLBACK = 'class';
const DECK_SLUG_FALLBACK = 'deck';
const CUSTOM_CLASS_ID_PREFIX = 'custom_';
const CUSTOM_DECK_ID_PREFIX = 'deck_';
const FIRST_DUPLICATE_SUFFIX = 2;
const HEX_TINT = /^#[0-9a-f]{3,8}$/i;
const ITEM_KINDS = Object.freeze(
    [
        'weapon',
        'armour',
        'relic',
    ],
);
const CLASS_KIND = 'class';
const classField = id => KindOf(CLASS_KIND).fields.find(field => field.id === id);
const ClassDefaults = Object.freeze(
    {
        tint: classField('tint').default,
        maxHp: classField('maxHp').default,
        minHp: classField('maxHp').min,
        maxHpCap: classField('maxHp').max,
    },
);

const slugify = (s, fallback = SLUG_FALLBACK) =>
{
    const clean = String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(
        /^_+|_+$/g,
        '',
    );
    return clean || fallback;
};

// Create a normalized custom class definition.
export function createCustomClass(
    {
        id,
        name,
        description = '',
        tint = ClassDefaults.tint,
        maxHp = ClassDefaults.maxHp,
        deckId = null,
        boxArt = null,
    } = {},
    existingIds = new Set(),
)
{
    const label = String(name || '').trim() || StudioText('toolsDialogs.customDecks.className');
    let cid = id
        ? slugify(id, CLASS_SLUG_FALLBACK)
        : `${CUSTOM_CLASS_ID_PREFIX}${slugify(label, CLASS_SLUG_FALLBACK)}`;
    let n = FIRST_DUPLICATE_SUFFIX;
    while (existingIds.has(cid))
    {
        cid = `${slugify(id || `${CUSTOM_CLASS_ID_PREFIX}${label}`, CLASS_SLUG_FALLBACK)}_${n++}`;
    }
    const roundedHp = Math.round(Number(maxHp) || ClassDefaults.maxHp);
    return WithBoxArt(
        {
            id: cid,
            name: label,
            description: String(description || ''),
            tint: HEX_TINT.test(String(tint || ''))
                ? tint
                : ClassDefaults.tint,
            maxHp: Math.max(ClassDefaults.minHp, Math.min(ClassDefaults.maxHpCap, roundedHp)),
            deckId: deckId || null,
            _custom: true,
        },
        boxArt,
    );
}

// Create a normalized custom deck definition; decks hold card ids, loadouts hold item keys.
export function createCustomDeck(
    {
        id,
        name,
        assignedClassId = null,
        isActiveDeckList = false,
        cardIds = [],
        copies = undefined,
        notes = '',
        boxArt = null,
    } = {},
    existingIds = new Set(),
)
{
    const label = String(name || '').trim() || StudioText('toolsDialogs.customDecks.deckName');
    let did = id
        ? slugify(id, DECK_SLUG_FALLBACK)
        : `${CUSTOM_DECK_ID_PREFIX}${slugify(label, DECK_SLUG_FALLBACK)}`;
    let n = FIRST_DUPLICATE_SUFFIX;
    while (existingIds.has(did))
    {
        did = `${slugify(id || `${CUSTOM_DECK_ID_PREFIX}${label}`, DECK_SLUG_FALLBACK)}_${n++}`;
    }
    const heldIds = [...new Set((cardIds || []).map(String).filter(Boolean))];
    const keptCopies = PrunedCopies({
        cardIds: heldIds,
        copies,
    });
    return WithBoxArt(
        {
            id: did,
            name: label,
            assignedClassId: assignedClassId || null,
            isActiveDeckList: !!isActiveDeckList,
            cardIds: heldIds,
            ...(keptCopies
                ? { copies: keptCopies }
                : {}),
            notes: String(notes || ''),
        },
        boxArt,
    );
}

// Serialize cards, items, custom classes, and/or custom decks into a versioned JSON-ready bundle.
export function buildStudioBundle(
    {
        name = StudioText('toolsDialogs.customDecks.bundleName'),
        cards = null,
        items = null,
        customClasses = [],
        customDecks = [],
        loadouts = null,
    } = {},
)
{
    return {
        schema: STUDIO_BUNDLE_SCHEMA,
        name: String(name || StudioText('toolsDialogs.customDecks.bundleName')),
        exportedAt: new Date().toISOString(),
        ...(Array.isArray(cards) ? { cards } : {}),
        ...(Array.isArray(items) ? { items } : {}),
        customClasses: Array.isArray(customClasses) ? customClasses : [],
        customDecks: Array.isArray(customDecks) ? customDecks : [],
        ...(Array.isArray(loadouts) ? { loadouts } : {}),
    };
}

// Everything the Studio holds as one bundle; loadouts come from their own store, so the caller
// passes them.
export function currentStudioBundle(state, loadouts, name)
{
    return buildStudioBundle({
        name,
        cards: state.cards,
        items: state.items,
        customClasses: state.customClasses || [],
        customDecks: state.customDecks || [],
        loadouts,
    });
}

// Parse and validate an imported JSON bundle (a full studio bundle, raw card array or raw item
// array).
export function parseStudioBundle(rawTextOrObj)
{
    const data = typeof rawTextOrObj === 'string' ? JSON.parse(rawTextOrObj) : rawTextOrObj;
    if (!data || typeof data !== 'object')
    {
        throw new Error(StudioText('toolsDialogs.customDecks.notObject'));
    }
    if (Array.isArray(data))
    {
        const looksLikeItems = data.some((row) => row && ITEM_KINDS.includes(row.kind));
        return {
            schema: STUDIO_BUNDLE_SCHEMA,
            name: StudioText('toolsDialogs.customDecks.importedList'),
            cards: looksLikeItems ? null : data,
            items: looksLikeItems ? data : null,
            customClasses: [],
            customDecks: [],
            loadouts: [],
        };
    }
    const cards = Array.isArray(data.cards) ? data.cards : null;
    const items = Array.isArray(data.items) ? data.items : null;
    const customClasses = Array.isArray(data.customClasses) ? data.customClasses : [];
    const customDecks = Array.isArray(data.customDecks) ? data.customDecks : [];
    const loadouts = Array.isArray(data.loadouts) ? data.loadouts : [];
    const hasLists = customDecks.length > 0 || loadouts.length > 0;
    if (!cards && !items && !customClasses.length && !hasLists)
    {
        throw new Error(StudioText('toolsDialogs.customDecks.nothingToImport'));
    }
    return {
        schema: data.schema || STUDIO_BUNDLE_SCHEMA,
        name: String(data.name || StudioText('toolsDialogs.customDecks.importedBundle')),
        cards,
        items,
        customClasses,
        customDecks,
        loadouts,
    };
}

// Set one deck as the active deck list (or clear active deck list when deckId is null).
export function setActiveDeckList(decks, deckId)
{
    return (decks || []).map((d) => ({ ...d, isActiveDeckList: !!deckId && d.id === deckId }));
}

// Assign a deck to a class (optionally syncing class.deckId if it is a custom class).
export function assignDeckToClass(decks, classes, deckId, classId)
{
    const nextDecks = (decks || []).map((
        d,
    ) => (d.id === deckId ? { ...d, assignedClassId: classId || null } : d));
    const nextClasses = (classes || []).map((c) =>
    {
        if (c.id === classId)
        {
            return { ...c, deckId: deckId || null };
        }
        if (c.deckId === deckId)
        {
            return { ...c, deckId: null };
        }
        return c;
    });
    return { customDecks: nextDecks, customClasses: nextClasses };
}
