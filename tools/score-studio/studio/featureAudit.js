// Tools > Feature & rules audit: retroactive/live preview banner, changed & non-operational
// lists, Quarantine vs Permanent Delete, auto-strip, and category/tag-ranked smart replacement.
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { contentBundle, studioCardOverrides } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Notify } from './kit/text.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './kit/dom.js';
import { OnStudioEvent, StudioEventNames } from './studioEvents.js';
import { SelectStudioCard, SelectStudioItem } from './galleryActive.js';
import {
    ApplyStudioAutoStrip,
    ApplyStudioDelete,
    ApplyStudioFeatureReplace,
    ApplyStudioQuarantine,
    BuildStudioFeatureManifest,
    NonOperationalEntries,
    PostStripReplaceableCards,
    RunStudioFeatureAudit,
    StudioReplacementChoices,
} from './featureAuditModel.js';
import config from './featureAudit.json' with { type: 'json' };

const {
    arrowJoin,
    commaJoin,
    defaultMatchPowerScore,
    dom,
    empty,
    entityKinds,
    signatureSeparator,
    tabs,
    text,
    zero,
} = config;
const { classes } = dom;
let dismissedSignature = empty;
let bannerQueued = false;

function makeNode(tag, className = empty, content = empty)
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

function makeButton(label, className, onClick)
{
    const btn = makeNode(DomTag.Button, className, label);
    btn.type = InputType.button;
    btn.addEventListener(DomEvent.Click, onClick);
    return btn;
}

function currentManifest()
{
    return BuildStudioFeatureManifest({
        featureCatalog: contentBundle.featureCatalog,
        attributes: contentBundle.attributes,
        statuses: contentBundle.statuses,
        keywords: contentBundle.keywords,
        stances: contentBundle.stances,
        gameContent: state.gameContent,
    });
}

function currentAudit()
{
    const manifest = currentManifest();
    return { manifest, audit: RunStudioFeatureAudit(state.cards, state.items, manifest) };
}

function commitMutation(toastKey, tokens, refreshDialog)
{
    studioCardOverrides.clear();
    SyncAllViews();
    SaveDraft();
    StudioUi.cardSaveButtonUi?.refresh?.();
    Notify(toastKey, tokens);
    scheduleBannerRefresh();
    refreshDialog?.();
}

function formatOptionLabel(choice, matchPower)
{
    const amt = matchPower ? choice.scaledAmount : choice.rawAmount;
    const amountText = choice.rawAmount + arrowJoin + amt;
    if (choice.sameCategory)
    {
        return StudioText(text.replaceOptionSameCat, {
            label: choice.label,
            category: choice.category,
            amount: amountText,
        });
    }
    if (choice.sharedTags.length > zero)
    {
        return StudioText(text.replaceOptionTags, {
            label: choice.label,
            tags: choice.sharedTags.join(commaJoin),
            amount: amountText,
        });
    }
    return StudioText(text.replaceOptionOther, { label: choice.label, amount: amountText });
}

function pickReplaceable(removedList, manifest)
{
    for (const item of removedList || [])
    {
        if (StudioReplacementChoices(item, manifest, state.scoring).length > zero)
        {
            return item;
        }
    }
    return (removedList || [])[zero] || null;
}

function fillChoiceOptions(select, choices, matchPower)
{
    const prev = select.value;
    select.replaceChildren(...choices.map((choice, idx) =>
    {
        const opt = makeNode(DomTag.Option, empty, formatOptionLabel(choice, matchPower));
        opt.value = String(idx);
        return opt;
    }));
    if (prev)
    {
        select.value = prev;
    }
}

function applyReplacement(removedEntry, chosen, cardIds, matchPowerScore, onDone)
{
    const res = ApplyStudioFeatureReplace(state.cards, removedEntry, chosen, {
        cardIds,
        matchPowerScore,
    });
    if (res.count === zero)
    {
        Notify(text.toastReplaced, { count: zero, feature: chosen.label });
        return;
    }
    PushHistory();
    state.cards = res.cards;
    commitMutation(text.toastReplaced, { count: res.count, feature: chosen.label }, onDone);
}

function renderReplaceBox(host, removedEntry, cardIds, manifest, onDone)
{
    const choices = StudioReplacementChoices(removedEntry, manifest, state.scoring);
    const box = makeNode(DomTag.Div, classes.replaceBox);
    const title = StudioText(text.replaceHeading, {
        feature: removedEntry.label || removedEntry.id,
    });
    box.append(makeNode(DomTag.Heading4, empty, title));
    const select = makeNode(DomTag.Select);
    const checkLabel = makeNode(DomTag.Label, classes.check);
    const powerCheck = makeNode(DomTag.Input);
    powerCheck.type = InputType.checkbox;
    powerCheck.checked = defaultMatchPowerScore;
    checkLabel.append(powerCheck, StudioText(text.replacePowerToggle));
    const update = () => fillChoiceOptions(select, choices, powerCheck.checked);
    update();
    powerCheck.addEventListener(DomEvent.Change, update);
    const row = makeNode(DomTag.Div, classes.rowActions);
    row.append(
        makeButton(StudioText(text.replaceApply), classes.primary, () =>
        {
            const chosen = choices[Number(select.value)];
            if (chosen)
            {
                applyReplacement(removedEntry, chosen, cardIds, powerCheck.checked, onDone);
            }
        }),
        makeButton(StudioText(text.replaceCancel), classes.button, () => host.replaceChildren()),
    );
    box.append(select, checkLabel, row);
    host.replaceChildren(box);
}

function openEntity(entry, kind, dialog)
{
    if (kind === entityKinds.card)
    {
        SelectStudioCard(entry.id);
    }
    else
    {
        SelectStudioItem(entry.key || entry.id);
    }
    dialog.close();
}

function buildChangedRow(entry, kind, ctx)
{
    const li = makeNode(DomTag.ListItem, classes.row);
    const info = makeNode(DomTag.Div, classes.rowInfo);
    info.append(
        makeNode(DomTag.Span, empty, entry.name),
        makeNode(DomTag.Span, classes.badge, entry.reasons.join(commaJoin)),
    );
    const actions = makeNode(DomTag.Div, classes.rowActions);
    actions.append(makeButton(
        StudioText(text.editBtn),
        classes.button,
        () => openEntity(entry, kind, ctx.dialog),
    ));
    const candidate = kind === entityKinds.card
        ? pickReplaceable(entry.removed, ctx.manifest)
        : null;
    if (candidate)
    {
        actions.append(makeButton(StudioText(text.replaceBtn), classes.button, () =>
        {
            renderReplaceBox(
                ctx.replaceHost,
                candidate,
                [entry.id],
                ctx.manifest,
                ctx.refreshDialog,
            );
        }));
    }
    li.append(info, actions);
    return li;
}

function runQuarantine(ids, kind, refreshDialog)
{
    const res = ApplyStudioQuarantine(state.cards, state.items, ids, kind);
    if (res.count === zero)
    {
        return;
    }
    PushHistory();
    state.cards = res.cards;
    state.items = res.items;
    commitMutation(text.toastQuarantined, { count: res.count }, refreshDialog);
}

function runDelete(ids, kind, refreshDialog)
{
    const res = ApplyStudioDelete(state.cards, state.items, ids, kind);
    if (res.count === zero)
    {
        return;
    }
    PushHistory();
    state.cards = res.cards;
    state.items = res.items;
    commitMutation(text.toastDeleted, { count: res.count }, refreshDialog);
}

function buildNonOpRow(entry, kind, ctx)
{
    const targetId = kind === entityKinds.item ? (entry.key || entry.id) : entry.id;
    const li = makeNode(DomTag.ListItem, classes.row);
    const info = makeNode(DomTag.Div, classes.rowInfo);
    info.append(
        makeNode(DomTag.Span, empty, entry.name),
        makeNode(DomTag.Span, classes.badgeWarn, entry.reasons.join(commaJoin)),
    );
    const actions = makeNode(DomTag.Div, classes.rowActions);
    actions.append(makeButton(
        StudioText(text.editBtn),
        classes.button,
        () => openEntity(entry, kind, ctx.dialog),
    ));
    if (!entry.disabled)
    {
        actions.append(makeButton(
            StudioText(text.quarantineBtn),
            classes.button,
            () => runQuarantine([targetId], kind, ctx.refreshDialog),
        ));
    }
    actions.append(makeButton(
        StudioText(text.deleteBtn),
        classes.danger,
        () => runDelete([targetId], kind, ctx.refreshDialog),
    ));
    const candidate = kind === entityKinds.card
        ? pickReplaceable(entry.removed, ctx.manifest)
        : null;
    if (candidate)
    {
        actions.append(makeButton(StudioText(text.replaceBtn), classes.button, () =>
        {
            renderReplaceBox(
                ctx.replaceHost,
                candidate,
                [entry.id],
                ctx.manifest,
                ctx.refreshDialog,
            );
        }));
    }
    li.append(info, actions);
    return li;
}

function buildCardFeatureGroups(audit)
{
    const cardIdSet = new Set(audit.cardEntries.map((e) => e.id));
    return (audit.byFeature || [])
        .map((feat) => ({
            ...feat,
            cardIds: (feat.entityIds || []).filter((id) => cardIdSet.has(id)),
        }))
        .filter((feat) => feat.cardIds.length > zero);
}

function buildFeatureBar(audit, isChangedTab, ctx)
{
    const bar = makeNode(DomTag.Div, classes.featureBar);
    if (!isChangedTab)
    {
        return bar;
    }
    for (const feat of buildCardFeatureGroups(audit))
    {
        bar.append(makeButton(
            StudioText(text.replaceChip, { label: feat.label, count: feat.cardIds.length }),
            classes.button,
            () => renderReplaceBox(
                ctx.replaceHost,
                feat.sampleRemoved,
                feat.cardIds,
                ctx.manifest,
                ctx.refreshDialog,
            ),
        ));
    }
    return bar;
}

function buildChangedRows(audit, ctx)
{
    const cardChanged = audit.cardEntries.filter((e) => e.changed);
    const itemChanged = audit.itemEntries.filter((e) => e.changed);
    const shownCardIds = new Set(cardChanged.map((e) => e.id));
    const postStrip = PostStripReplaceableCards(state.cards)
        .filter(({ card }) => !shownCardIds.has(card.id))
        .map(({ card }) => ({
            id: card.id,
            name: card.name || card.id,
            removed: card._strippedFeatures,
            reasons: card._strippedFeatures.map((f) => f.label || f.id),
        }));
    return [
        ...cardChanged.map((e) => buildChangedRow(e, entityKinds.card, ctx)),
        ...itemChanged.map((e) => buildChangedRow(e, entityKinds.item, ctx)),
        ...postStrip.map((e) => buildChangedRow(e, entityKinds.card, ctx)),
    ];
}

function buildAuditFooter(audit, nonOp, isChangedTab, ctx)
{
    const footer = makeNode(DomTag.Div, classes.actions);
    if (isChangedTab && audit.strippableCount > zero)
    {
        footer.append(makeButton(StudioText(text.applyStrip), classes.primary, () =>
        {
            const res = ApplyStudioAutoStrip(state.cards, state.items, audit);
            if (res.changedCards === zero && res.changedItems === zero)
            {
                return;
            }
            PushHistory();
            state.cards = res.cards;
            state.items = res.items;
            commitMutation(text.toastStripped, res, ctx.refreshDialog);
        }));
    }
    const activeCards = nonOp.cards.filter((e) => !e.disabled);
    const activeItems = nonOp.items.filter((e) => !e.disabled);
    if (!isChangedTab && (activeCards.length > zero || activeItems.length > zero))
    {
        footer.append(makeButton(StudioText(text.quarantineAll), classes.button, () =>
        {
            quarantineAllNonOp(activeCards, activeItems, ctx.refreshDialog);
        }));
    }
    if (!isChangedTab && (nonOp.cards.length > zero || nonOp.items.length > zero))
    {
        footer.append(makeButton(StudioText(text.deleteAll), classes.danger, () =>
        {
            deleteAllNonOp(nonOp.cards, nonOp.items, ctx.refreshDialog);
        }));
    }
    footer.append(makeButton(StudioText(text.close), classes.button, () => ctx.dialog.close()));
    return footer;
}

function quarantineAllNonOp(cards, items, refreshDialog)
{
    const cRes = ApplyStudioQuarantine(
        state.cards,
        state.items,
        cards.map((e) => e.id),
        entityKinds.card,
    );
    const iRes = ApplyStudioQuarantine(
        cRes.cards,
        cRes.items,
        items.map((e) => e.key || e.id),
        entityKinds.item,
    );
    const total = cRes.count + iRes.count;
    if (total === zero)
    {
        return;
    }
    PushHistory();
    state.cards = iRes.cards;
    state.items = iRes.items;
    commitMutation(text.toastQuarantined, { count: total }, refreshDialog);
}

function deleteAllNonOp(cards, items, refreshDialog)
{
    const cRes = ApplyStudioDelete(
        state.cards,
        state.items,
        cards.map((e) => e.id),
        entityKinds.card,
    );
    const iRes = ApplyStudioDelete(
        cRes.cards,
        cRes.items,
        items.map((e) => e.key || e.id),
        entityKinds.item,
    );
    const total = cRes.count + iRes.count;
    if (total === zero)
    {
        return;
    }
    PushHistory();
    state.cards = iRes.cards;
    state.items = iRes.items;
    commitMutation(text.toastDeleted, { count: total }, refreshDialog);
}

function buildTabBar(audit, activeTabRef, refreshDialog)
{
    const tabBar = makeNode(DomTag.Div, classes.tabs);
    const isChanged = activeTabRef.current === tabs.changed;
    tabBar.append(
        makeButton(
            StudioText(text.tabChanged, { count: audit.totalChanged }),
            isChanged ? classes.tabActive : classes.tab,
            () =>
            {
                activeTabRef.current = tabs.changed;
                refreshDialog();
            },
        ),
        makeButton(
            StudioText(text.tabNonOp, { count: audit.totalNonOperational }),
            !isChanged ? classes.tabActive : classes.tab,
            () =>
            {
                activeTabRef.current = tabs.nonOperational;
                refreshDialog();
            },
        ),
    );
    return tabBar;
}

function renderAuditBody(body, dialog, activeTabRef)
{
    const { manifest, audit } = currentAudit();
    const nonOp = NonOperationalEntries(audit);
    const refreshDialog = () => renderAuditBody(body, dialog, activeTabRef);
    const replaceHost = makeNode(DomTag.Div);
    const ctx = { manifest, replaceHost, dialog, refreshDialog };
    const heading = makeNode(DomTag.Heading3, empty, StudioText(text.heading));
    heading.id = dom.headingId;
    const intro = makeNode(DomTag.Paragraph, classes.summary, StudioText(text.intro));
    const hasIssues = audit.totalChanged > zero || audit.totalNonOperational > zero;
    const summary = makeNode(
        DomTag.Paragraph,
        classes.summary,
        hasIssues ? StudioText(text.summary, audit) : StudioText(text.allClear),
    );
    const isChangedTab = activeTabRef.current === tabs.changed;
    const tabBar = buildTabBar(audit, activeTabRef, refreshDialog);
    const featureBar = buildFeatureBar(audit, isChangedTab, ctx);
    const list = makeNode(DomTag.UnorderedList, classes.list);
    const rows = isChangedTab
        ? buildChangedRows(audit, ctx)
        : [
            ...nonOp.cards.map((e) => buildNonOpRow(e, entityKinds.card, ctx)),
            ...nonOp.items.map((e) => buildNonOpRow(e, entityKinds.item, ctx)),
        ];
    const emptyKey = isChangedTab ? text.emptyChanged : text.emptyNonOp;
    const emptyRow = makeNode(DomTag.ListItem, classes.summary, StudioText(emptyKey));
    list.append(...(rows.length
        ? rows
        : [emptyRow]));
    const footer = buildAuditFooter(audit, nonOp, isChangedTab, ctx);
    body.replaceChildren(heading, intro, summary, tabBar, featureBar, replaceHost, list, footer);
}

/** Opens Tools > Feature & rules audit modal. */
export function OpenFeatureAuditDialog(initialTab = tabs.changed)
{
    document.getElementById(dom.dialogId)?.remove();
    const dialog = makeNode(DomTag.Dialog, classes.dialog);
    dialog.id = dom.dialogId;
    dialog.setAttribute(DomAttr.ariaLabelledBy, dom.headingId);
    const body = makeNode(DomTag.Div, classes.body);
    dialog.append(body);
    const activeTabRef = { current: initialTab };
    renderAuditBody(body, dialog, activeTabRef);
    dialog.addEventListener(DomEvent.Close, () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
}

/** Shows or hides the floating preview/confirmation banner when rules/features affect content. */
export function RefreshFeatureAuditBanner()
{
    const existing = document.getElementById(dom.bannerId);
    if (!state.cards?.length)
    {
        existing?.remove();
        return;
    }
    const { audit } = currentAudit();
    const actionableChanged = audit.strippableCount;
    const actionableNonOp = audit.activeNonOperational;
    if (actionableChanged === zero && actionableNonOp === zero)
    {
        dismissedSignature = empty;
        existing?.remove();
        return;
    }
    const sig = `${actionableChanged}${signatureSeparator}${actionableNonOp}`;
    if (dismissedSignature === sig)
    {
        existing?.remove();
        return;
    }
    const banner = existing || makeNode(DomTag.Div, classes.banner);
    banner.id = dom.bannerId;
    const msg = makeNode(DomTag.Span, classes.bannerText, StudioText(text.bannerMessage, {
        ...audit,
        totalNonOperational: actionableNonOp,
    }));
    const slot = document.querySelector(dom.statusSlot);
    const review = slot
        ? StudioText(text.summaryReview, { count: Math.max(audit.totalChanged, actionableNonOp) })
        : StudioText(text.bannerReview);
    const actions = makeNode(DomTag.Div, classes.bannerActions);
    actions.append(
        makeButton(review, classes.primary, () => OpenFeatureAuditDialog()),
        makeButton(StudioText(text.bannerDismiss), classes.button, () =>
        {
            dismissedSignature = sig;
            banner.remove();
        }),
    );
    banner.replaceChildren(msg, actions);
    banner.title = msg.textContent;
    if (slot)
    {
        slot.before(banner);
    }
    else if (!existing)
    {
        document.body.append(banner);
    }
}

function scheduleBannerRefresh()
{
    if (bannerQueued)
    {
        return;
    }
    bannerQueued = true;
    queueMicrotask(() =>
    {
        bannerQueued = false;
        RefreshFeatureAuditBanner();
    });
}

export function Wire()
{
    StudioUi.featureAuditUi = {
        open: OpenFeatureAuditDialog,
        refresh: RefreshFeatureAuditBanner,
        resetDismiss: () =>
        {
            dismissedSignature = empty;
            RefreshFeatureAuditBanner();
        },
    };
    OnStudioEvent(StudioEventNames.content, scheduleBannerRefresh);
    OnStudioEvent(StudioEventNames.history, scheduleBannerRefresh);
}
