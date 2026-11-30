// The smith's card-service overlay: extract a card from an item's mount, or
// seat a deck card in one. Same dialog contract as smithUpgradeModal.js —
// the component owns rendering and the confirm decision; the screen owns run
// mutation. Three choices at most (item, mount, card), every one reversible
// until the explicit Confirm.
//
// OPTION ROWS: the screen is the defensive-reaction prompt's design. The items are option rows
// (optionRowList); the selected item opens its mounts under it, the selected mount opens what
// leaves it (extract) or the deck cards it takes (install) under that, and the Stone cost closes
// the item's detail. One Back exit and one primary that stays disabled until an item is
// selected; the primary still opens the permanent-change review.
//
// THE CHROME IS THE SHELL'S. This door opens through modalShell.js, so the
// head (title, one close), the foot (the way out left, the way forward right),
// Escape, the veil click and focus return are the same here as on every other
// door — none of it is assembled in this file. What this file owns is the
// BODY.
//
// A dependent section only appears when the choice it depends on is made
// (SmithWorkspaceModel.js); smithServices.js clears the dependent choices when
// a parent changes.
import { engravedIcon, engravedIconHtml } from './engravedIcon.js';
import { esc } from './tooltip.js';
import { renderCard } from './card.js';
import { optionRowList } from './optionRowList.js';
import { playingCardArt } from '../cardArtwork.js';
import { armOptionDecision } from '../../framework/optionDecision.js';
import { t } from '../strings.js';
import { reasonWhenDisabled } from './refusal.js';
import { UI_COMPONENTS as UI, markUiComponent } from './uiComponents.js';
import { OpenModal } from './modalShell.js';
import { el, prose, flavour, button } from '../kit/index.js';
import { smithCandidateRows } from '../models/SmithWorkspaceModel.js';
import { MarkSelected } from '../selection.js';

const SERVICE_EXTRACT = 'extract';
const SERVICE_INSTALL = 'install';
const WIREFRAMES = {
    [SERVICE_EXTRACT]: 'W1j',
    [SERVICE_INSTALL]: 'W1k',
};
const LEAVING = {
    back: 'back',
    confirm: 'confirm',
    screen: 'screen',
};
const MOUNT_STATE = {
    open: 'open',
    fallback: 'fallback',
};
const ROW_STATE = {
    selected: 'selected',
    available: 'available',
};
const ACTION_STATE = {
    unselected: 'unselected',
    actionable: 'actionable',
    blocked: 'blocked',
};
const ICONS = {
    worn: 'attack',
    carried: 'block',
    stone: 'weight',
    cardFallback: 'attack',
    emptyMount: 'block',
};
const ATTRIBUTES = {
    instanceId: 'data-instance-id',
    mountKey: 'data-mount-key',
    itemRef: 'data-item-ref',
};
const CONSEQUENCE_ID = 'mount-modal-consequence';
const MODAL_SIZE = 'md';
const UPGRADED_MARK = '+';
const SINGLE = 1;
const LIST_COLUMNS = 1;
const CLASSES = {
    back: 'smith-back',
    confirm: 'smith-confirm mount-confirm',
    count: 'smith-pane-status as-flavor',
    consequence: 'as-flavor smith-consequence',
    list: 'mount-service-list',
    modal: 'option-choice smith-upgrade-modal mount-service-modal',
    modalBody: 'as-pane',
    veil: 'smith-modal-veil',
    candidate: 'smith-candidate-card smith-weapon-card',
    rarityPrefix: 'rarity-',
    wherePill: 'as-pill smith-weapon-count',
    mountRow: 'mount-row',
    mountRowSelector: '.mount-row',
    dataRow: 'smith-data-row',
    dataHeading: 'smith-data-heading',
    headingName: 'sr-name',
    headingHint: 'sr-hint',
    cardRow: 'mount-card-row',
    installPreview: 'mount-service-outcome mount-install-preview',
    extractPreview: 'mount-service-outcome mount-extract-preview',
    cardSprite: 'smith-card-sprite',
    cardFacts: 'smith-card-facts',
    cardSection: 'mount-card-section',
    itemDetail: 'mount-item-detail smith-preview-card',
    costStrip: 'smith-cost-strip',
    previewEconomy: 'smith-summary-cell smith-preview-economy',
    shortfall: 'as-blocker pinned smith-preview-shortfall',
    affordable: 'affordable',
    unaffordable: 'unaffordable',
};
const SELECTED_CLASSES = [
    'selected',
    'is-chosen',
];
const TEXT_IDS = {
    listLabel: 'smith.items.mount',
    rowAriaOne: 'smith.mount.rowAria.one',
    rowAriaMany: 'smith.mount.rowAria.many',
    rowName: 'smith.mount.rowName',
    openMount: 'smith.mount.open',
    emptyMount: 'smith.mount.empty',
    stateShowing: 'smith.mount.stateShowing',
    stateFallsBack: 'smith.mount.stateFallsBack',
    stoneIcon: 'smith.cost.stoneIcon',
    costLabel: 'smith.cost.label',
    costRequired: 'smith.cost.required',
    costAvailable: 'smith.cost.available',
    reviewMount: 'smith.mount.reviewMount',
    reviewExtractFallback: 'smith.mount.reviewExtractFallback',
    reviewExtractEmpty: 'smith.mount.reviewExtractEmpty',
    reviewInstall: 'smith.mount.reviewInstall',
    deckHeading: 'smith.heading.deck',
    cardsOne: 'smith.mount.cardsOne',
    cardsMany: 'smith.mount.cardsMany',
    previewInstall: 'smith.preview.install',
    previewExtract: 'smith.preview.extract',
    previewFallback: 'smith.preview.fallback',
    previewFallbackNone: 'smith.preview.fallbackNone',
    chooseOne: 'smith.mount.chooseOne',
    chooseMount: 'smith.mount.chooseMount',
    shortOne: 'smith.mount.short.one',
    shortMany: 'smith.mount.short.many',
    paneStatus: 'smith.pane.status',
    confirmAriaOne: 'smith.mount.confirmAria.one',
    confirmAriaMany: 'smith.mount.confirmAria.many',
    decisionTitle: 'smith.mount.decisionTitle',
    aCard: 'smith.mount.aCard',
    decisionMessage: 'smith.mount.decisionMessage',
    permanent: 'smith.review.permanent',
    confirmLabel: 'smith.mount.confirmLabel',
    back: 'common.back',
    blockedTitle: 'smith.mount.blockedTitle',
    unavailable: 'smith.mount.unavailable',
};
const DETAILS_INDENT = '\n    ';
const DETAILS_INNER_INDENT = '\n      ';
const HIDDEN_SLASH_HTML = '<i aria-hidden="true">/</i>';
const PREVIEW_CARD_OPTIONS = {
    small: true,
    tooltip: false,
    inspectReadOnly: true,
};

function countText(
    count,
    oneId,
    manyId,
    tokens,
)
{
    return t(
        count === SINGLE
            ? oneId
            : manyId,
        tokens,
    );
}

function affordClass(selected)
{
    return selected.affordable
        ? CLASSES.affordable
        : CLASSES.unaffordable;
}

function isExtract(properties)
{
    return properties.service === SERVICE_EXTRACT;
}

function readOpener(returnFocusElement)
{
    if (returnFocusElement instanceof HTMLElement)
    {
        return returnFocusElement;
    }
    return document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
}

/** The row's art: the card face's own resolver (null when nothing resolves). */
function cardRowArt(registries, cardId)
{
    try
    {
        const definition = registries?.cards?.get?.(cardId);
        return playingCardArt({ cardId }, { definition, registries }) || null;
    }
    catch
    {
        return null;
    }
}

function costPairHtml(selected)
{
    return [
        '<span class="smith-cost-pair">',
        DETAILS_INNER_INDENT,
        `<em>${t(TEXT_IDS.costRequired)}</em>`,
        HIDDEN_SLASH_HTML,
        `<em>${t(TEXT_IDS.costAvailable)}</em>`,
        DETAILS_INNER_INDENT,
        `<strong class="smith-cost-required">${selected.cost}</strong>`,
        HIDDEN_SLASH_HTML,
        `<strong class="smith-cost-available">${selected.stones}</strong>`,
        DETAILS_INDENT,
        '</span>',
    ].join('');
}

function economyHtml(selected)
{
    const stoneIcon = engravedIconHtml(ICONS.stone) || t(TEXT_IDS.stoneIcon);
    return [
        '<span class="smith-economy-values">',
        `<span class="smith-stone-icon" aria-hidden="true">${stoneIcon}</span>`,
        `<b>${t(TEXT_IDS.costLabel)}</b>`,
        costPairHtml(selected),
        '</span>',
    ].join('');
}

/** One candidate item as an option row: art, name, its status line; the pill trails. */
function itemRowSpec(
    item,
    row,
    detail,
)
{
    return {
        id: item.itemRef,
        name: item.name,
        className: `${CLASSES.candidate} ${CLASSES.rarityPrefix}${item.rarity}`,
        costs: [],
        text: t(row.status.id, row.status.tokens),
        line: [],
        artAsset: item.artAsset,
        artGlyph: item.artAsset
            ? null
            : ICONS.cardFallback,
        detail,
    };
}

function itemRowLabel(item)
{
    const tokens = {
        name: item.name,
        where: item.whereLabel,
        n: item.mounts.length,
        cost: item.cost,
    };
    return countText(
        item.mounts.length,
        TEXT_IDS.rowAriaOne,
        TEXT_IDS.rowAriaMany,
        tokens,
    );
}

function buildWherePill(item)
{
    const whereIcon = engravedIcon(
        item.equipped
            ? ICONS.worn
            : ICONS.carried,
    );
    return el(
        'span',
        {
            class: CLASSES.wherePill,
            role: 'img',
            'aria-label': item.whereLabel,
        },
        whereIcon || item.whereLabel,
    );
}

/** After the list is built: the engraved where-pill (worn or carried) and the row's reading. */
function dressItemRow(
    rowElement,
    item,
    isSelected,
)
{
    rowElement.dataset.itemRef = item.itemRef;
    rowElement.setAttribute('role', 'option');
    MarkSelected(
        rowElement,
        isSelected,
        {
            className: SELECTED_CLASSES,
            ariaAttribute: 'aria-selected',
        },
    );
    const wherePill = buildWherePill(item);
    rowElement.append(wherePill);
    rowElement.setAttribute('aria-label', itemRowLabel(item));
    const rowState = isSelected
        ? ROW_STATE.selected
        : ROW_STATE.available;
    markUiComponent(
        rowElement,
        UI.mountCandidateCard,
        rowState,
    );
}

function mountSeatName(mount)
{
    if (mount.cardId)
    {
        return mount.cardName;
    }
    return mount.state === MOUNT_STATE.open
        ? t(TEXT_IDS.openMount)
        : t(TEXT_IDS.emptyMount);
}

function mountRowText(
    door,
    mount,
    properties,
)
{
    const state = mount.stateLabel;
    if (mount.state === MOUNT_STATE.fallback && mount.cardName)
    {
        return t(TEXT_IDS.stateShowing, { state, card: mount.cardName });
    }
    const fallsBack = mount.fallbackCardId && mount.state !== MOUNT_STATE.fallback;
    if (fallsBack && isExtract(properties))
    {
        return t(TEXT_IDS.stateFallsBack, { state, card: door.cardName(mount.fallbackCardId) });
    }
    return state;
}

function mountRowSpec(
    door,
    mount,
    properties,
    detail,
)
{
    const rowName = t(TEXT_IDS.rowName, { kind: mount.kindLabel, card: mountSeatName(mount) });
    const artPath = mount.cardId
        ? cardRowArt(door.registries, mount.cardId)?.path || null
        : null;
    return {
        id: mount.mountKey,
        className: CLASSES.mountRow,
        name: rowName,
        costs: [],
        line: [],
        detail,
        text: mountRowText(
            door,
            mount,
            properties,
        ),
        artAsset: artPath,
        artGlyph: mount.cardId
            ? null
            : ICONS.emptyMount,
    };
}

function mountLineHtml(properties)
{
    const mount = properties.selectedMount;
    if (!mount)
    {
        return esc('');
    }
    return esc(t(TEXT_IDS.reviewMount, { kind: mount.kindLabel, state: mount.stateLabel }));
}

function extractLineHtml(door, properties)
{
    const mount = properties.selectedMount;
    if (!isExtract(properties) || !mount)
    {
        return '';
    }
    const leaves = mount.fallbackCardId
        ? t(TEXT_IDS.reviewExtractFallback, { card: esc(door.cardName(mount.fallbackCardId)) })
        : t(TEXT_IDS.reviewExtractEmpty);
    return `<div><b>${esc(mount.cardName)}</b><span>${leaves}</span></div>`;
}

function installLineHtml(properties)
{
    const card = properties.selectedCard;
    if (properties.service !== SERVICE_INSTALL || !card)
    {
        return '';
    }
    const seated = t(TEXT_IDS.reviewInstall, { item: esc(properties.selected.name) });
    return `<div><b>${esc(card.cardName)}</b><span>${seated}</span></div>`;
}

function confirmationDetails(door, properties)
{
    const selected = properties.selected;
    const itemLine = `<b>${esc(selected.name)}</b><span>${mountLineHtml(properties)}</span>`;
    return [
        DETAILS_INDENT,
        `<div class="confirmation-cost ${affordClass(selected)}">`,
        DETAILS_INNER_INDENT,
        economyHtml(selected),
        DETAILS_INDENT,
        '</div>',
        DETAILS_INDENT,
        '<div class="confirmation-change-list">',
        DETAILS_INNER_INDENT,
        `<div>${itemLine}</div>`,
        DETAILS_INNER_INDENT,
        extractLineHtml(door, properties),
        DETAILS_INNER_INDENT,
        installLineHtml(properties),
        DETAILS_INDENT,
        '</div>',
    ].join('');
}

/** A section label inside the pane: the kit's data heading, as the upgrade draws it. */
function heading(label, hint)
{
    const headingText = el(
        'span',
        { class: CLASSES.dataHeading },
        [
            el('b', { class: CLASSES.headingName, text: label }),
            el('small', { class: CLASSES.headingHint, text: hint }),
        ],
    );
    return el(
        'div',
        { class: CLASSES.dataRow },
        headingText,
    );
}

function previewSprite(door, card)
{
    const sprite = renderCard(
        door.registries,
        card,
        PREVIEW_CARD_OPTIONS,
    );
    return el(
        'div',
        { class: CLASSES.cardSprite },
        sprite,
    );
}

function deckCardDetail(
    door,
    properties,
    card,
)
{
    if (!card.selected)
    {
        return null;
    }
    const tokens = {
        card: card.cardName,
        item: properties.selected.name,
    };
    return el(
        'div',
        { class: CLASSES.installPreview },
        [
            previewSprite(door, { cardId: card.cardId, upgraded: card.upgraded }),
            prose(t(TEXT_IDS.previewInstall, tokens)),
        ],
    );
}

function deckCardRowSpec(
    door,
    properties,
    card,
)
{
    const upgradedMark = card.upgraded
        ? UPGRADED_MARK
        : '';
    const name = card.cardName
        ? `${card.cardName}${upgradedMark}`
        : card.cardId;
    return {
        id: card.instanceId,
        name,
        className: CLASSES.cardRow,
        costs: [],
        line: [],
        text: '',
        artAsset: cardRowArt(door.registries, card.cardId)?.path || null,
        artGlyph: cardRowArt(door.registries, card.cardId)
            ? null
            : ICONS.cardFallback,
        detail: deckCardDetail(
            door,
            properties,
            card,
        ),
    };
}

/** The deck cards a mount takes (install), each a row; the chosen one says where it goes. */
function deckCardRows(door, properties)
{
    const mount = properties.selectedMount;
    const rows = mount.cards.map((card) =>
        deckCardRowSpec(
            door,
            properties,
            card,
        )
    );
    const selectedCard = mount.cards.find((card) => card.selected);
    const list = optionRowList(rows, {
        idAttr: ATTRIBUTES.instanceId,
        selectedId: selectedCard
            ? selectedCard.instanceId
            : null,
        columns: LIST_COLUMNS,
        onSelect: (instanceId) => door.onSelectCard(instanceId),
    });
    const cardCount = mount.cards.length;
    const hint = countText(
        cardCount,
        TEXT_IDS.cardsOne,
        TEXT_IDS.cardsMany,
        { n: cardCount },
    );
    return [
        heading(t(TEXT_IDS.deckHeading), hint),
        list,
    ];
}

function fallbackText(door, mount)
{
    return mount.fallbackCardId
        ? t(TEXT_IDS.previewFallback, { card: door.cardName(mount.fallbackCardId) })
        : t(TEXT_IDS.previewFallbackNone);
}

/** What leaving does (extract): the card that leaves the mount, and what the mount shows after. */
function extractOutcome(door, properties)
{
    const mount = properties.selectedMount;
    const sprite = mount.cardId
        ? previewSprite(door, { cardId: mount.cardId, upgraded: mount.upgraded })
        : null;
    const tokens = {
        card: mount.cardName,
        item: properties.selected.name,
    };
    const facts = el(
        'div',
        { class: CLASSES.cardFacts },
        [
            prose(t(TEXT_IDS.previewExtract, tokens)),
            flavour(fallbackText(door, mount)),
        ],
    );
    return el(
        'div',
        { class: CLASSES.extractPreview },
        [sprite, facts].filter(Boolean),
    );
}

function mountDetail(
    door,
    properties,
    candidate,
)
{
    const mount = properties.selectedMount;
    if (!mount || candidate.mountKey !== mount.mountKey)
    {
        return null;
    }
    return isExtract(properties)
        ? extractOutcome(door, properties)
        : el(
            'div',
            { class: CLASSES.cardSection },
            deckCardRows(door, properties),
        );
}

function mountList(door, properties)
{
    const mount = properties.selectedMount;
    const mountRows = properties.selected.mounts.map((candidate) =>
    {
        const detail = mountDetail(
            door,
            properties,
            candidate,
        );
        return mountRowSpec(
            door,
            candidate,
            properties,
            detail,
        );
    });
    return optionRowList(mountRows, {
        idAttr: ATTRIBUTES.mountKey,
        selectedId: mount
            ? mount.mountKey
            : null,
        columns: LIST_COLUMNS,
        onSelect: (mountKey) => door.onSelectMount(mountKey),
    });
}

function costStrip(selected)
{
    const economy = el(
        'div',
        {
            class: `${CLASSES.previewEconomy} ${affordClass(selected)}`,
            html: economyHtml(selected),
        },
    );
    const shortTokens = { n: selected.shortfall };
    const shortfall = selected.affordable
        ? null
        : el(
            'div',
            {
                class: CLASSES.shortfall,
                text: countText(
                    selected.shortfall,
                    TEXT_IDS.shortOne,
                    TEXT_IDS.shortMany,
                    shortTokens,
                ),
            },
        );
    return el(
        'div',
        { class: CLASSES.costStrip },
        [economy, shortfall],
    );
}

/** The selected item's detail: its mounts (with what each opens), then the Stone cost. */
function itemDetail(door, properties)
{
    const mounts = mountList(door, properties);
    const hint = isExtract(properties)
        ? t(TEXT_IDS.chooseOne)
        : t(TEXT_IDS.chooseMount);
    return el(
        'div',
        {
            class: CLASSES.itemDetail,
            dataset: {
                uiComponent: UI.mountServicePreview,
            },
        },
        [
            heading(properties.listLabel, hint),
            mounts,
            costStrip(properties.selected),
        ],
    );
}

function identitySelector(attribute, value)
{
    return `[${attribute}="${CSS.escape(value)}"]`;
}

function identityOf(node)
{
    if (!node?.getAttribute)
    {
        return null;
    }
    const attribute = [
        ATTRIBUTES.instanceId,
        ATTRIBUTES.mountKey,
        ATTRIBUTES.itemRef,
    ].find((name) => node.getAttribute(name));
    return attribute
        ? identitySelector(attribute, node.getAttribute(attribute))
        : null;
}

function isSelectedItem(selected, item)
{
    return Boolean(selected) && selected.itemRef === item.itemRef;
}

function buildItemList(door, model)
{
    const properties = model.properties;
    const selected = properties.selected;
    const itemRows = properties.candidates.map((item, index) =>
    {
        const row = door.rows[index] || smithCandidateRows(model)[index];
        const detail = selected && selected.itemRef === item.itemRef
            ? itemDetail(door, properties)
            : null;
        return itemRowSpec(
            item,
            row,
            detail,
        );
    });
    return optionRowList(itemRows, {
        idAttr: ATTRIBUTES.itemRef,
        selectedId: selected
            ? selected.itemRef
            : null,
        columns: LIST_COLUMNS,
        onSelect: (itemRef) => door.onSelectItem(itemRef),
    });
}

function dressList(list, properties)
{
    const itemNodes = [...list.querySelectorAll(`[${ATTRIBUTES.itemRef}]`)];
    for (const item of properties.candidates)
    {
        const rowElement = itemNodes.find((node) =>
            node.getAttribute(ATTRIBUTES.itemRef) === item.itemRef
        );
        if (rowElement)
        {
            dressItemRow(
                rowElement,
                item,
                isSelectedItem(properties.selected, item),
            );
        }
    }
    for (const rowElement of list.querySelectorAll(CLASSES.mountRowSelector))
    {
        const rowState = rowElement.getAttribute('aria-pressed') === 'true'
            ? ROW_STATE.selected
            : ROW_STATE.available;
        markUiComponent(
            rowElement,
            UI.mountRow,
            rowState,
        );
    }
}

function drawList(door, model)
{
    const properties = model.properties;
    const focused = document.activeElement;
    const refocus = focused && door.listHost.contains(focused)
        ? identityOf(focused)
        : null;
    const list = buildItemList(door, model);
    dressList(list, properties);
    const instruction = properties.selected
        ? null
        : prose(properties.instruction);
    door.listHost.replaceChildren(...[instruction, list].filter(Boolean));
    const statusTokens = {
        purse: properties.purseLabel,
        n: properties.candidates.length,
    };
    door.count.textContent = t(TEXT_IDS.paneStatus, statusTokens);
    door.consequence.textContent = properties.consequence;
    if (refocus)
    {
        queueMicrotask(() => door.listHost.querySelector(refocus)?.focus({ preventScroll: true }));
    }
}

function actionState(properties)
{
    if (!properties.selected)
    {
        return ACTION_STATE.unselected;
    }
    return properties.canConfirm
        ? ACTION_STATE.actionable
        : ACTION_STATE.blocked;
}

function decisionCardName(properties)
{
    const chosen = isExtract(properties)
        ? properties.selectedMount
        : properties.selectedCard;
    return chosen
        ? chosen.cardName
        : t(TEXT_IDS.aCard);
}

function decisionTexts(properties)
{
    const verb = properties.verb;
    const cost = properties.selected.cost;
    const blockedMessage = properties.blockedReasons.join(' ') || t(TEXT_IDS.unavailable);
    return {
        title: t(TEXT_IDS.decisionTitle, { verb, card: decisionCardName(properties) }),
        message: t(TEXT_IDS.decisionMessage, { consequence: properties.decisionConsequence }),
        consequence: t(TEXT_IDS.permanent),
        confirmLabel: t(TEXT_IDS.confirmLabel, { verb, cost }),
        cancelLabel: t(TEXT_IDS.back),
        blockedTitle: t(TEXT_IDS.blockedTitle, { verb: verb.toLowerCase() }),
        blockedMessage,
    };
}

function armDecision(door, properties)
{
    const details = confirmationDetails(door, properties);
    const texts = decisionTexts(properties);
    // The way out is Back (bottom-left), the same word every review wears.
    return armOptionDecision(door.confirm, {
        meta: door.meta,
        registries: door.registries,
        id: properties.decisionId,
        title: texts.title,
        message: texts.message,
        consequence: texts.consequence,
        detailsHtml: details,
        confirmLabel: texts.confirmLabel,
        cancelLabel: texts.cancelLabel,
        onCommit: () => commitSelected(door),
        canCommit: () => Boolean(door.currentModel.properties.canConfirm),
        blockedTitle: texts.blockedTitle,
        blockedMessage: texts.blockedMessage,
        blockedDetailsHtml: details,
        returnFocusElement: door.confirm,
    });
}

function drawConfirm(door, properties)
{
    const selected = properties.selected;
    const confirm = door.confirm;
    door.disarmDecision?.();
    door.disarmDecision = null;
    confirm.disabled = !selected;
    confirm.textContent = properties.confirmLabel;
    confirm.setAttribute('aria-disabled', String(!properties.canConfirm));
    door.confirmBlocked = selected
        ? properties.blockedReasons.join(' ')
        : '';
    door.confirmReason();
    confirm.dataset.smithActionState = actionState(properties);
    if (!selected)
    {
        return;
    }
    const ariaTokens = {
        verb: properties.verb,
        cost: selected.cost,
    };
    const confirmAria = countText(
        selected.cost,
        TEXT_IDS.confirmAriaOne,
        TEXT_IDS.confirmAriaMany,
        ariaTokens,
    );
    confirm.setAttribute('aria-label', confirmAria);
    door.disarmDecision = armDecision(door, properties);
}

function draw(door, model)
{
    door.currentModel = model;
    markUiComponent(
        door.modal,
        UI.mountServiceModal,
        model.variant,
    );
    drawList(door, model);
    drawConfirm(door, model.properties);
}

function commitSelected(door)
{
    const properties = door.currentModel.properties;
    if (!properties.canConfirm)
    {
        return;
    }
    const selection = {
        itemRef: properties.selected.itemRef,
        mountKey: properties.selectedMount.mountKey,
        instanceId: properties.selectedCard
            ? properties.selectedCard.instanceId
            : undefined,
    };
    door.leaving = LEAVING.confirm;
    door.shell.close();
    door.onConfirm(selection);
}

function closeDoor(door)
{
    if (door.closed)
    {
        return;
    }
    door.closed = true;
    door.disarmDecision?.();
    door.disarmDecision = null;
    if (door.leaving === LEAVING.back)
    {
        door.onBack();
    }
}

function buildControls(door, properties)
{
    door.back = button({
        label: properties.backLabel,
        role: 'exit',
        className: CLASSES.back,
    });
    door.confirm = button({
        label: '',
        weight: 'primary',
        className: CLASSES.confirm,
        disabled: true,
    });
    // What a chosen item still lacks says why under the foot; with nothing chosen the button's
    // own label says "Select an item".
    door.confirmReason = reasonWhenDisabled(door.confirm, () => door.confirmBlocked || null);
}

function buildRegions(door)
{
    door.count = el(
        'p',
        {
            class: CLASSES.count,
            role: 'status',
            dataset: {
                mountCount: '',
            },
        },
    );
    door.consequence = el('p', { class: CLASSES.consequence, id: CONSEQUENCE_ID });
    door.listHost = el(
        'div',
        {
            class: CLASSES.list,
            role: 'listbox',
            'aria-label': t(TEXT_IDS.listLabel),
        },
    );
}

function openShell(
    door,
    host,
    properties,
)
{
    door.shell = OpenModal({
        size: MODAL_SIZE,
        className: CLASSES.modal,
        title: properties.title,
        bodyClassName: CLASSES.modalBody,
        body: (bodyHost) =>
            bodyHost.append(
                door.count,
                door.listHost,
                door.consequence,
            ),
        secondary: [door.back],
        primary: door.confirm,
        onClose: () => closeDoor(door),
        opener: door.opener,
        host,
    });
    door.shell.veil.classList.add(CLASSES.veil);
    door.modal = door.shell.panel;
    door.modal.dataset.wireframe = isExtract(properties)
        ? WIREFRAMES[SERVICE_EXTRACT]
        : WIREFRAMES[SERVICE_INSTALL];
    door.modal.setAttribute('aria-describedby', CONSEQUENCE_ID);
}

function createDoor(initialModel, handlers)
{
    const { registries, returnFocusElement } = handlers;
    return {
        ...handlers,
        opener: readOpener(returnFocusElement),
        confirmBlocked: '',
        currentModel: initialModel,
        closed: false,
        // Why the door closed: close, Escape and the veil are all "back"; Confirm is not, and a
        // programmatic close from the screen is neither.
        leaving: LEAVING.back,
        disarmDecision: null,
        cardName: (cardId) => registries.cards.get(cardId)?.name || cardId,
    };
}

export function MountMountServiceModal(
    host,
    initialModel,
    handlers,
)
{
    const door = createDoor(initialModel, handlers);
    const initialProperties = initialModel.properties;
    buildControls(door, initialProperties);
    buildRegions(door);
    openShell(
        door,
        host,
        initialProperties,
    );
    markUiComponent(
        door.modal,
        UI.mountServiceModal,
        initialModel.variant,
    );
    door.rows = smithCandidateRows(initialModel);
    // Back is a way out, and the shell's close, Escape and veil click are the same way out.
    door.back.addEventListener('click', door.shell.close);
    draw(door, initialModel);
    queueMicrotask(() => door.modal.focus({ preventScroll: true }));
    return {
        update(model)
        {
            draw(door, model);
        },
        close()
        {
            door.leaving = LEAVING.screen;
            door.shell.close();
        },
    };
}
