// Tools > Feature & rules audit: retroactive/live preview banner, changed & non-operational
// lists, Quarantine vs Permanent Delete, auto-strip, and category/tag-ranked smart replacement.
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { contentBundle, studioCardOverrides } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Notify } from './kit/text.js';
import { DomEvent } from './kit/dom.js';
import { OnStudioEvent, StudioEventNames } from './studioEvents.js';
import { SelectStudioCard, SelectStudioItem } from './galleryActive.js';
import {
    ApplyStudioAutoStrip,
    ApplyStudioDelete,
    ApplyStudioFeatureReplace,
    ApplyStudioQuarantine,
    BuildStudioFeatureManifest,
    NonOperationalEntries,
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
    tabs,
    text,
    zero,
} = config;
const { ariaLabelledBy, buttonType, checkboxType, classes, tags } = dom;
let bannerDismissed = false;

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
    const btn = makeNode(tags.button, className, label);
    btn.type = buttonType;
    btn.addEventListener(DomEvent.Click, onClick);
    return btn;
}

function currentManifest()
{
    return BuildStudioFeatureManifest({
        attributes: contentBundle.attributes,
        statuses: contentBundle.statuses,
        keywords: contentBundle.keywords,
        stances: contentBundle.stances,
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
    SaveDraft();
    SyncAllViews();
    StudioUi.cardSaveButtonUi?.refresh?.();
    Notify(toastKey, tokens);
    RefreshFeatureAuditBanner();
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

function renderReplaceBox(host, removedEntry, cardIds, manifest, onDone)
{
    const choices = StudioReplacementChoices(removedEntry, manifest, state.scoring);
    const box = makeNode(tags.div, classes.replaceBox);
    box.append(makeNode(
        tags.subheading,
        empty,
        StudioText(text.replaceHeading, { feature: removedEntry.label || removedEntry.id }),
    ));
    const select = makeNode(tags.select);
    const checkLabel = makeNode(tags.label, classes.check);
    const powerCheck = makeNode(tags.input);
    powerCheck.type = checkboxType;
    powerCheck.checked = defaultMatchPowerScore;
    checkLabel.append(powerCheck, StudioText(text.replacePowerToggle));
    const fillOptions = () =>
    {
        const prev = select.value;
        select.replaceChildren(...choices.map((choice, idx) =>
        {
            const opt = makeNode(tags.option, empty, formatOptionLabel(choice, powerCheck.checked));
            opt.value = String(idx);
            return opt;
        }));
        if (prev)
        {
            select.value = prev;
        }
    };
    fillOptions();
    powerCheck.addEventListener(DomEvent.Change, fillOptions);
    const row = makeNode(tags.div, classes.rowActions);
    row.append(
        makeButton(StudioText(text.replaceApply), classes.primary, () =>
        {
            const chosen = choices[Number(select.value)];
            if (!chosen)
            {
                return;
            }
            PushHistory();
            const res = ApplyStudioFeatureReplace(state.cards, removedEntry, chosen, {
                cardIds,
                matchPowerScore: powerCheck.checked,
            });
            state.cards = res.cards;
            commitMutation(
                text.toastReplaced,
                { count: res.count, feature: chosen.label },
                onDone,
            );
        }),
        makeButton(StudioText(text.replaceCancel), classes.button, () => host.replaceChildren()),
    );
    box.append(select, checkLabel, row);
    host.replaceChildren(box);
}

function buildChangedRow(entry, kind, manifest, replaceHost, dialog, refreshDialog)
{
    const li = makeNode(tags.li, classes.row);
    const info = makeNode(tags.div, classes.rowInfo);
    const title = makeNode(tags.span, empty, entry.name);
    const detail = makeNode(
        tags.span,
        classes.badge,
        entry.reasons.join(commaJoin),
    );
    info.append(title, detail);
    const actions = makeNode(tags.div, classes.rowActions);
    actions.append(makeButton(StudioText(text.editBtn), classes.button, () =>
    {
        if (kind === entityKinds.card)
        {
            SelectStudioCard(entry.id);
        }
        else
        {
            SelectStudioItem(entry.id);
        }
        dialog.close();
    }));
    if (kind === entityKinds.card && entry.removed.length > zero)
    {
        actions.append(makeButton(StudioText(text.replaceBtn), classes.button, () =>
        {
            renderReplaceBox(
                replaceHost,
                entry.removed[zero],
                [entry.id],
                manifest,
                refreshDialog,
            );
        }));
    }
    li.append(info, actions);
    return li;
}

function buildNonOpRow(entry, kind, manifest, replaceHost, dialog, refreshDialog)
{
    const li = makeNode(tags.li, classes.row);
    const info = makeNode(tags.div, classes.rowInfo);
    info.append(
        makeNode(tags.span, empty, entry.name),
        makeNode(tags.span, classes.badgeWarn, entry.reasons.join(commaJoin)),
    );
    const actions = makeNode(tags.div, classes.rowActions);
    actions.append(
        makeButton(StudioText(text.editBtn), classes.button, () =>
        {
            if (kind === entityKinds.card)
            {
                SelectStudioCard(entry.id);
            }
            else
            {
                SelectStudioItem(entry.id);
            }
            dialog.close();
        }),
        makeButton(StudioText(text.quarantineBtn), classes.button, () =>
        {
            PushHistory();
            const res = ApplyStudioQuarantine(state.cards, state.items, [entry.id], kind);
            state.cards = res.cards;
            state.items = res.items;
            commitMutation(text.toastQuarantined, { count: res.count }, refreshDialog);
        }),
        makeButton(StudioText(text.deleteBtn), classes.danger, () =>
        {
            PushHistory();
            const res = ApplyStudioDelete(state.cards, state.items, [entry.id], kind);
            state.cards = res.cards;
            state.items = res.items;
            commitMutation(text.toastDeleted, { count: res.count }, refreshDialog);
        }),
    );
    if (kind === entityKinds.card && entry.removed.length > zero)
    {
        actions.append(makeButton(StudioText(text.replaceBtn), classes.button, () =>
        {
            renderReplaceBox(
                replaceHost,
                entry.removed[zero],
                [entry.id],
                manifest,
                refreshDialog,
            );
        }));
    }
    li.append(info, actions);
    return li;
}

function renderAuditBody(body, dialog, activeTabRef)
{
    const { manifest, audit } = currentAudit();
    const nonOp = NonOperationalEntries(audit);
    const refreshDialog = () => renderAuditBody(body, dialog, activeTabRef);
    const heading = makeNode(tags.heading, empty, StudioText(text.heading));
    heading.id = dom.headingId;
    const intro = makeNode(tags.paragraph, classes.summary, StudioText(text.intro));
    const hasIssues = audit.totalChanged > zero || audit.totalNonOperational > zero;
    const summary = makeNode(
        tags.paragraph,
        classes.summary,
        hasIssues ? StudioText(text.summary, audit) : StudioText(text.allClear),
    );
    const tabBar = makeNode(tags.div, classes.tabs);
    const isChangedTab = activeTabRef.current === tabs.changed;
    tabBar.append(
        makeButton(
            StudioText(text.tabChanged, { count: audit.totalChanged }),
            isChangedTab ? classes.tabActive : classes.tab,
            () =>
            {
                activeTabRef.current = tabs.changed;
                refreshDialog();
            },
        ),
        makeButton(
            StudioText(text.tabNonOp, { count: audit.totalNonOperational }),
            !isChangedTab ? classes.tabActive : classes.tab,
            () =>
            {
                activeTabRef.current = tabs.nonOperational;
                refreshDialog();
            },
        ),
    );
    const replaceHost = makeNode(tags.div);
    const featureBar = makeNode(tags.div, classes.featureBar);
    if (isChangedTab && audit.byFeature.length > zero)
    {
        for (const feat of audit.byFeature)
        {
            const chip = makeButton(
                StudioText(text.replaceChip, { label: feat.label, count: feat.count }),
                classes.button,
                () => renderReplaceBox(
                    replaceHost,
                    feat.sampleRemoved,
                    feat.entityIds,
                    manifest,
                    refreshDialog,
                ),
            );
            featureBar.append(chip);
        }
    }
    const list = makeNode(tags.ul, classes.list);
    if (isChangedTab)
    {
        const rows = [
            ...audit.cardEntries.map((e) =>
                buildChangedRow(e, entityKinds.card, manifest, replaceHost, dialog, refreshDialog)),
            ...audit.itemEntries.map((e) =>
                buildChangedRow(e, entityKinds.item, manifest, replaceHost, dialog, refreshDialog)),
        ];
        list.append(...(rows.length
            ? rows
            : [makeNode(tags.li, classes.summary, StudioText(text.emptyChanged))]));
    }
    else
    {
        const rows = [
            ...nonOp.cards.map((e) =>
                buildNonOpRow(e, entityKinds.card, manifest, replaceHost, dialog, refreshDialog)),
            ...nonOp.items.map((e) =>
                buildNonOpRow(e, entityKinds.item, manifest, replaceHost, dialog, refreshDialog)),
        ];
        list.append(...(rows.length
            ? rows
            : [makeNode(tags.li, classes.summary, StudioText(text.emptyNonOp))]));
    }
    const footer = makeNode(tags.div, classes.actions);
    if (isChangedTab && audit.totalChanged > zero)
    {
        footer.append(makeButton(StudioText(text.applyStrip), classes.primary, () =>
        {
            PushHistory();
            const res = ApplyStudioAutoStrip(state.cards, state.items, audit);
            state.cards = res.cards;
            state.items = res.items;
            commitMutation(text.toastStripped, res, refreshDialog);
        }));
    }
    if (!isChangedTab && nonOp.cards.length > zero)
    {
        const ids = nonOp.cards.map((e) => e.id);
        footer.append(
            makeButton(StudioText(text.quarantineAll), classes.button, () =>
            {
                PushHistory();
                const res = ApplyStudioQuarantine(state.cards, state.items, ids, entityKinds.card);
                state.cards = res.cards;
                state.items = res.items;
                commitMutation(text.toastQuarantined, { count: res.count }, refreshDialog);
            }),
            makeButton(StudioText(text.deleteAll), classes.danger, () =>
            {
                PushHistory();
                const res = ApplyStudioDelete(state.cards, state.items, ids, entityKinds.card);
                state.cards = res.cards;
                state.items = res.items;
                commitMutation(text.toastDeleted, { count: res.count }, refreshDialog);
            }),
        );
    }
    footer.append(makeButton(StudioText(text.close), classes.button, () => dialog.close()));
    body.replaceChildren(heading, intro, summary, tabBar, featureBar, replaceHost, list, footer);
}

/** Opens Tools > Feature & rules audit modal. */
export function OpenFeatureAuditDialog(initialTab = tabs.changed)
{
    document.getElementById(dom.dialogId)?.remove();
    const dialog = makeNode(tags.dialog, classes.dialog);
    dialog.id = dom.dialogId;
    dialog.setAttribute(ariaLabelledBy, dom.headingId);
    const body = makeNode(tags.div, classes.body);
    dialog.append(body);
    const activeTabRef = { current: initialTab };
    renderAuditBody(body, dialog, activeTabRef);
    dialog.addEventListener(DomEvent.Close, () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
}

/** Shows or hides the non-blocking preview/confirmation banner when rules/features affect content. */
export function RefreshFeatureAuditBanner()
{
    const existing = document.getElementById(dom.bannerId);
    if (!state.cards?.length || bannerDismissed)
    {
        existing?.remove();
        return;
    }
    const { audit } = currentAudit();
    if (audit.totalChanged === zero && audit.totalNonOperational === zero)
    {
        existing?.remove();
        return;
    }
    const banner = existing || makeNode(tags.div, classes.banner);
    banner.id = dom.bannerId;
    const msg = makeNode(tags.span, classes.bannerText, StudioText(text.bannerMessage, audit));
    const actions = makeNode(tags.div, classes.bannerActions);
    actions.append(
        makeButton(StudioText(text.bannerReview), classes.primary, () => OpenFeatureAuditDialog()),
        makeButton(StudioText(text.bannerDismiss), classes.button, () =>
        {
            bannerDismissed = true;
            banner.remove();
        }),
    );
    banner.replaceChildren(msg, actions);
    if (!existing)
    {
        document.body.append(banner);
    }
}

export function Wire()
{
    StudioUi.featureAuditUi = {
        open: OpenFeatureAuditDialog,
        refresh: RefreshFeatureAuditBanner,
        resetDismiss: () =>
        {
            bannerDismissed = false;
            RefreshFeatureAuditBanner();
        },
    };
    OnStudioEvent(StudioEventNames.content, RefreshFeatureAuditBanner);
    OnStudioEvent(StudioEventNames.history, RefreshFeatureAuditBanner);
}
