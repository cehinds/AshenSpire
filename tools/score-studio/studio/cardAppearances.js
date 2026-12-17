// Renders and edits per-card appearances across custom decks, starterDeck.json, and cardPools.json.
import starterDeckSeed from '../../../games/ashenspire/packs/core/starterDeck.json' with {
    type: 'json',
};
import cardPoolsSeed from '../../../games/ashenspire/packs/core/cardPools.json' with {
    type: 'json',
};
import contentApiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../contentEditor/contentApi.js';
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { isLocalServer } from './studioEnv.js';
import { Notify } from './kit/text.js';
import {
    CollectCardAppearances,
    RemoveCardPoolCard,
    SetCardPoolCard,
    SetStarterDeckCopies,
} from './cardAppearancesModel.js';
import {
    DomEvent,
    MaybeById,
    DomTag,
    InputType,
} from './kit/dom.js';
import config from './cardAppearances.json' with { type: 'json' };

const {
    files,
    deckView,
    classTextPrefix,
    jsonIndent,
    minCopies,
    maxCopies,
    dom,
    text,
} = config;
const { classes } = dom;
const contentApi = new ContentApi(contentApiConfig);

const fileState = {
    starterDeck: structuredClone(starterDeckSeed),
    starterDeckBase: JSON.stringify(
        starterDeckSeed,
        null,
        jsonIndent,
    ),
    cardPools: structuredClone(cardPoolsSeed),
    cardPoolsBase: JSON.stringify(
        cardPoolsSeed,
        null,
        jsonIndent,
    ),
    loadedFromServer: false,
};

function makeNode(
    tag,
    className = '',
    content = '',
)
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (content)
    {
        node.textContent = content;
    }
    return node;
}

function formatStarterLabel(entry)
{
    if (entry.isShared)
    {
        return StudioText(text.sharedLabel);
    }
    const classKey = `${classTextPrefix}${entry.key}`;
    const label = StudioText(classKey);
    return label === classKey
        ? entry.key
        : label;
}

async function syncFilesFromServer()
{
    if (!isLocalServer || fileState.loadedFromServer)
    {
        return;
    }
    fileState.loadedFromServer = true;
    try
    {
        const [starterText, poolsText] = await Promise.all([
            contentApi.ReadFile(files.starterDeck),
            contentApi.ReadFile(files.cardPools),
        ]);
        fileState.starterDeckBase = starterText;
        fileState.starterDeck = JSON.parse(starterText);
        fileState.cardPoolsBase = poolsText;
        fileState.cardPools = JSON.parse(poolsText);
    }
    catch
    {
        // Offline or read-only server keeps the bundled JSON snapshots.
    }
}

// Resolves true once the file is saved (or kept as a draft off the local server), false when the
// save failed; the failure toast is shown here, the success toast only when announce is on.
async function saveContentFile(
    path,
    data,
    setBase,
    getBase,
    announce = true,
)
{
    const serialized = JSON.stringify(
        data,
        null,
        jsonIndent,
    );
    if (!isLocalServer)
    {
        Notify(text.draftOnly);
        return true;
    }
    try
    {
        const saved = await contentApi.SaveFile(
            path,
            serialized,
            getBase(),
        );
        setBase(saved?.text ?? serialized);
        if (announce)
        {
            Notify(text.saved, { file: path });
        }
        return true;
    }
    catch (error)
    {
        Notify(text.saveFailed, { message: error.message });
        return false;
    }
}

function saveStarterDeck(announce = true)
{
    return saveContentFile(
        files.starterDeck,
        fileState.starterDeck,
        nextBase =>
        {
            fileState.starterDeckBase = nextBase;
        },
        () => fileState.starterDeckBase,
        announce,
    );
}

function saveCardPools()
{
    saveContentFile(
        files.cardPools,
        fileState.cardPools,
        nextBase =>
        {
            fileState.cardPoolsBase = nextBase;
        },
        () => fileState.cardPoolsBase,
    );
}

function openCustomDeck(deckId)
{
    StudioUi.cardEditorDockUi?.setView(deckView);
    StudioUi.deckWorkspaceUi?.open(deckId);
}

function buildGroup(titleKey)
{
    const group = makeNode(DomTag.Div, classes.group);
    group.append(
        makeNode(
            DomTag.Heading4,
            classes.groupHead,
            StudioText(titleKey),
        ),
    );
    return group;
}

function renderDecksGroup(decks)
{
    const group = buildGroup(text.decksGroup);
    if (!decks.length)
    {
        group.append(
            makeNode(
                DomTag.Span,
                classes.muted,
                StudioText(text.noDecks),
            ),
        );
        return group;
    }
    const wrap = makeNode(DomTag.Div, classes.chips);
    for (const deck of decks)
    {
        const label = deck.copies > 1
            ? StudioText(
                text.deckCopies,
                {
                    name: deck.name,
                    count: deck.copies,
                },
            )
            : deck.name;
        const button = makeNode(
            DomTag.Button,
            classes.chipButton,
            label,
        );
        button.type = InputType.button;
        button.title = StudioText(
            text.openDeckTip,
            { name: deck.name },
        );
        button.addEventListener(
            DomEvent.Click,
            () => openCustomDeck(deck.id),
        );
        wrap.append(button);
    }
    group.append(wrap);
    return group;
}

function buildStepperButton(
    glyph,
    tip,
    disabled,
    onClick,
)
{
    const button = makeNode(
        DomTag.Button,
        classes.stepButton,
        glyph,
    );
    button.type = InputType.button;
    button.title = tip;
    button.disabled = disabled;
    button.addEventListener(DomEvent.Click, onClick);
    return button;
}

function renderStarterRow(def, entry)
{
    const row = makeNode(DomTag.Div, classes.row);
    const labelText = formatStarterLabel(entry);
    const labelWrap = makeNode(
        DomTag.Span,
        classes.rowLabel,
        labelText,
    );
    if (entry.isSpecial)
    {
        labelWrap.append(
            makeNode(
                DomTag.Span,
                classes.specialBadge,
                StudioText(text.specialBadge),
            ),
        );
    }
    const stepper = makeNode(DomTag.Div, classes.stepper);
    const updateCopies = delta =>
    {
        fileState.starterDeck = SetStarterDeckCopies(
            fileState.starterDeck,
            entry.key,
            def.id,
            entry.copies + delta,
        );
        RenderCardAppearances(def);
        saveStarterDeck();
    };
    stepper.append(
        buildStepperButton(
            StudioText(text.minusGlyph),
            StudioText(text.decTip, { deck: labelText }),
            entry.copies <= minCopies,
            () => updateCopies(-1),
        ),
        makeNode(
            DomTag.Span,
            classes.stepCount,
            String(entry.copies),
        ),
        buildStepperButton(
            StudioText(text.plusGlyph),
            StudioText(text.incTip, { deck: labelText }),
            entry.copies >= maxCopies,
            () => updateCopies(1),
        ),
    );
    row.append(labelWrap, stepper);
    return row;
}

function renderStarterGroup(def, entries)
{
    const group = buildGroup(text.starterGroup);
    const list = makeNode(DomTag.Div, classes.rows);
    for (const entry of entries)
    {
        list.append(renderStarterRow(def, entry));
    }
    group.append(list);
    return group;
}

function renderPoolChip(def, match)
{
    const chip = makeNode(DomTag.Span, classes.chip);
    const detail = match.tagKey || match.scopeKey;
    const label = StudioText(text.poolChip, {
        pool: match.poolId,
        slot: match.slot,
        key: detail,
    });
    chip.append(
        makeNode(
            DomTag.Span,
            '',
            label,
        ),
    );
    const remove = makeNode(
        DomTag.Button,
        classes.chipRemove,
        StudioText(text.removeGlyph),
    );
    remove.type = InputType.button;
    remove.title = StudioText(
        text.removePoolTip,
        { pool: match.poolId },
    );
    remove.addEventListener(DomEvent.Click, () =>
    {
        fileState.cardPools = RemoveCardPoolCard(
            fileState.cardPools,
            match.poolId,
            match.scope,
            match.scopeKey,
            match.tagKey,
        );
        RenderCardAppearances(def);
        saveCardPools();
    });
    chip.append(remove);
    return chip;
}

function renderPoolAdder(def, availablePools)
{
    const bar = makeNode(DomTag.Div, classes.poolAdd);
    const select = makeNode(DomTag.Select, classes.poolSelect);
    const prompt = makeNode(
        DomTag.Option,
        '',
        StudioText(text.addPoolPrompt),
    );
    prompt.value = '';
    select.append(prompt);
    for (const poolId of availablePools)
    {
        const option = makeNode(
            DomTag.Option,
            '',
            poolId,
        );
        option.value = poolId;
        select.append(option);
    }
    const addButton = makeNode(
        DomTag.Button,
        classes.chipButton,
        StudioText(text.addPoolButton),
    );
    addButton.type = InputType.button;
    addButton.addEventListener(DomEvent.Click, () =>
    {
        if (!select.value)
        {
            return;
        }
        fileState.cardPools = SetCardPoolCard(
            fileState.cardPools,
            select.value,
            def.id,
        );
        RenderCardAppearances(def);
        saveCardPools();
    });
    bar.append(select, addButton);
    return bar;
}

function renderPoolsGroup(
    def,
    matches,
    availablePools,
)
{
    const group = buildGroup(text.poolsGroup);
    if (!matches.length)
    {
        group.append(
            makeNode(
                DomTag.Span,
                classes.muted,
                StudioText(text.noPools),
            ),
        );
    }
    else
    {
        const wrap = makeNode(DomTag.Div, classes.chips);
        for (const match of matches)
        {
            wrap.append(renderPoolChip(def, match));
        }
        group.append(wrap);
    }
    group.append(renderPoolAdder(def, availablePools));
    return group;
}

/** The decks, starter decks and pools that hold the card, from the files as loaded. */
export function AppearancesOf(def)
{
    return CollectCardAppearances(def.id, {
        customDecks: state.customDecks,
        starterDeck: fileState.starterDeck,
        cardPools: fileState.cardPools,
    });
}

/**
 * Sets how many copies of the card the starter deck holds and saves the file. Resolves true when
 * saved; when the save fails the copies go back to what they were and it resolves false.
 */
export async function SetStarterCopies(def, deckKey, copies)
{
    const before = fileState.starterDeck;
    fileState.starterDeck = SetStarterDeckCopies(
        fileState.starterDeck,
        deckKey,
        def.id,
        copies,
    );
    RenderCardAppearances(def);
    const saved = await saveStarterDeck(false);
    if (!saved)
    {
        fileState.starterDeck = before;
        RenderCardAppearances(def);
    }
    return saved;
}

export function RenderCardAppearances(def)
{
    const host = MaybeById(dom.listId);
    if (!host)
    {
        return;
    }
    if (!def)
    {
        host.replaceChildren();
        return;
    }
    const appearances = CollectCardAppearances(def.id, {
        customDecks: state.customDecks,
        starterDeck: fileState.starterDeck,
        cardPools: fileState.cardPools,
    });
    host.replaceChildren(
        renderDecksGroup(appearances.decks),
        renderStarterGroup(def, appearances.starterDecks),
        renderPoolsGroup(
            def,
            appearances.cardPools,
            appearances.availablePools,
        ),
    );
}

export function Wire()
{
    syncFilesFromServer();
}
