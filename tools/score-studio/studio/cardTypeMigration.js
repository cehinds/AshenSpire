// Tools > Set Card Type by tag modal: searchable tag picker, diff preview, and bulk Card Type update.
import { combatCardType } from '../../../src/model/playingCard.js';
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { studioRegistries } from './studioCore.js';
import { EffectOptions } from './addFeatureList.js';
import { TagChoices } from './workspace/inspector/triggerTagChoices.js';
import { CARD_TYPE_ROWS, SetCardKind } from './cardModel.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Notify } from './kit/text.js';
import { DomEvent } from './kit/dom.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import {
    ApplyCardTypeMigration,
    BuildCardTaggingIndex,
    BuildMigrationTagChoices,
    PreviewCardTypeMigration,
} from './cardTypeMigrationModel.js';
import config from './cardTypeMigration.json' with { type: 'json' };

const {
    defaultKeepTags,
    defaultSkipSpells,
    dom,
    dropdown,
    text,
} = config;
const { tags, classes } = dom;
const FIRST_INDEX = 0;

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

function buildSelectField(
    labelKey,
    selectId,
    options,
)
{
    const field = makeNode(
        tags.label,
        classes.field,
        StudioText(labelKey),
    );
    const select = makeNode(tags.select);
    select.id = selectId;
    for (const option of options)
    {
        const node = makeNode(
            tags.option,
            '',
            option.label,
        );
        node.value = option.value;
        select.append(node);
    }
    field.append(select);
    return {
        field,
        select,
    };
}

function buildTagPickerField(tagItems, onPick)
{
    const field = makeNode(tags.div, classes.field);
    const label = makeNode(
        tags.label,
        classes.fieldLabel,
        StudioText(text.tagLabel),
    );
    label.htmlFor = dom.tagSelectId;
    const initialTag = tagItems[FIRST_INDEX]?.id || '';
    const picker = CreateSearchableDropdown({
        doc: document,
        items: tagItems,
        texts: {
            searchPlaceholder: StudioText(text.tagSearchPlaceholder),
            emptyText: StudioText(text.tagSearchEmpty),
        },
        config: dropdown,
        initialIds: initialTag
            ? [initialTag]
            : [],
        onSelectionChange: onPick,
    });
    picker.input.id = dom.tagSelectId;
    field.append(label, picker.node);
    return {
        field,
        picker,
    };
}

function buildCheckbox(
    labelKey,
    inputId,
    checked,
)
{
    const label = makeNode(tags.label, classes.check);
    const input = makeNode(tags.input);
    input.type = dom.inputTypeCheckbox;
    input.id = inputId;
    input.checked = checked;
    label.append(input, StudioText(labelKey));
    return {
        label,
        input,
    };
}

function selectedTagOf(controls)
{
    return controls.tagPicker.getValues()[FIRST_INDEX] || '';
}

function targetTypeLabel(typeId)
{
    const row = CARD_TYPE_ROWS.find(candidate => candidate.id === typeId);
    return row?.faceLabel || row?.name || typeId;
}

function summaryTextFor(rows, targetCardType)
{
    if (!rows.length)
    {
        return StudioText(text.summaryEmpty);
    }
    const changedCount = rows.filter(row => row.changed).length;
    const sameCount = rows.length - changedCount;
    const lockCount = rows.filter(row => row.needsUpdate).length;
    const target = targetTypeLabel(targetCardType);
    if (changedCount && sameCount)
    {
        return StudioText(text.summaryMixed, {
            changed: changedCount,
            total: rows.length,
            same: sameCount,
            target,
        });
    }
    if (changedCount)
    {
        return StudioText(text.summaryAllChanged, { changed: changedCount });
    }
    if (lockCount)
    {
        return StudioText(text.summaryAllSameLock, {
            total: rows.length,
            target,
            lockCount,
        });
    }
    return StudioText(text.summaryAllSame, {
        total: rows.length,
        target,
    });
}

function buildPreviewRow(row)
{
    const item = makeNode(
        tags.li,
        row.changed
            ? classes.previewRowChanged
            : classes.previewRowSame,
    );
    const name = makeNode(tags.span, classes.previewName, row.name);
    const meta = makeNode(tags.span, classes.previewMeta);
    const transitionText = row.changed
        ? StudioText(text.rowChanged, {
            before: row.beforeFooter,
            after: row.afterFooter,
        })
        : StudioText(text.rowSame, { before: row.beforeFooter });
    const transition = makeNode(tags.span, classes.previewTransition, transitionText);
    const badge = makeNode(
        tags.span,
        row.changed
            ? classes.previewBadgeChanged
            : classes.previewBadgeSame,
        StudioText(row.changed
            ? text.badgeChanged
            : text.badgeSame),
    );
    meta.append(transition, badge);
    item.append(name, meta);
    return item;
}

function renderPreview(controls)
{
    const rows = PreviewCardTypeMigration(state.cards, {
        tag: selectedTagOf(controls),
        targetCardType: controls.typeSelect.value,
        skipSpells: controls.skipSpells.checked,
        resolveFooter: combatCardType,
        cardTagging: controls.cardTaggingIndex,
    });
    const willWrite = rows.some(row => row.needsUpdate);
    controls.summary.textContent = summaryTextFor(rows, controls.typeSelect.value);
    controls.applyButton.disabled = !willWrite;
    controls.preview.replaceChildren(...rows.map(buildPreviewRow));
}

function runMigration(controls, dialog)
{
    const options = {
        tag: selectedTagOf(controls),
        targetCardType: controls.typeSelect.value,
        keepTags: controls.keepTags.checked,
        skipSpells: controls.skipSpells.checked,
        applyKind: SetCardKind,
        cardTagging: controls.cardTaggingIndex,
    };
    const previewRows = PreviewCardTypeMigration(state.cards, {
        tag: options.tag,
        targetCardType: options.targetCardType,
        skipSpells: options.skipSpells,
        resolveFooter: combatCardType,
        cardTagging: options.cardTagging,
    });
    if (!previewRows.some(row => row.needsUpdate))
    {
        dialog.close();
        return;
    }
    PushHistory();
    const updatedCount = ApplyCardTypeMigration(state.cards, options);
    dialog.close();
    if (!updatedCount)
    {
        return;
    }
    SaveDraft();
    SyncAllViews();
    StudioUi.cardSaveButtonUi?.refresh?.();
    Notify(text.applied, { count: updatedCount });
}

function buildActionRow()
{
    const cancelButton = makeNode(
        tags.button,
        classes.button,
        StudioText(text.cancel),
    );
    cancelButton.type = dom.buttonType;
    cancelButton.id = dom.cancelId;
    const applyButton = makeNode(
        tags.button,
        classes.primary,
        StudioText(text.apply),
    );
    applyButton.type = dom.buttonType;
    applyButton.id = dom.applyId;
    const actions = makeNode(tags.div, classes.actions);
    actions.append(cancelButton, applyButton);
    return {
        actions,
        cancelButton,
        applyButton,
    };
}

function buildTagChoices(cardTaggingIndex)
{
    return BuildMigrationTagChoices(state.cards, {
        cardTagging: cardTaggingIndex,
        registeredTags: studioRegistries.tags || [],
        customTags: TagChoices(),
        scoringTags: state.scoring?.tags || {},
        effectOptions: EffectOptions(),
        badges: {
            effect: StudioText(text.effectBadge),
            keyword: StudioText(text.keywordBadge),
        },
        formatLabelWithId: tokens => StudioText(text.tagLabelWithId, tokens),
        formatCount: count => StudioText(text.tagCount, { count }),
    });
}

function buildFilterFields(cardTaggingIndex, onTagChange)
{
    const tagItems = buildTagChoices(cardTaggingIndex);
    const typeOptions = CARD_TYPE_ROWS.map(row => ({
        value: row.id,
        label: row.name,
    }));
    return {
        tagField: buildTagPickerField(tagItems, onTagChange),
        typeField: buildSelectField(
            text.typeLabel,
            dom.typeSelectId,
            typeOptions,
        ),
        keepTags: buildCheckbox(
            text.keepTagsLabel,
            dom.keepTagsId,
            defaultKeepTags,
        ),
        skipSpells: buildCheckbox(
            text.skipSpellsLabel,
            dom.skipSpellsId,
            defaultSkipSpells,
        ),
    };
}

function buildControls(dialog, onTagChange)
{
    const cardTaggingIndex = BuildCardTaggingIndex(studioRegistries.tagging);
    const fields = buildFilterFields(cardTaggingIndex, onTagChange);
    const summary = makeNode(tags.p, classes.summary);
    summary.id = dom.summaryId;
    const preview = makeNode(tags.ul, classes.preview);
    preview.id = dom.previewId;
    const {
        actions,
        cancelButton,
        applyButton,
    } = buildActionRow();
    const body = makeNode(tags.div, classes.body);
    body.append(
        makeNode(
            tags.h3,
            '',
            StudioText(text.heading),
        ),
        makeNode(
            tags.p,
            classes.summary,
            StudioText(text.intro),
        ),
        fields.tagField.field,
        fields.typeField.field,
        fields.keepTags.label,
        fields.skipSpells.label,
        summary,
        preview,
        actions,
    );
    dialog.append(body);
    return {
        cardTaggingIndex,
        tagPicker: fields.tagField.picker,
        typeSelect: fields.typeField.select,
        keepTags: fields.keepTags.input,
        skipSpells: fields.skipSpells.input,
        summary,
        preview,
        cancelButton,
        applyButton,
    };
}

export function OpenCardTypeMigrationDialog()
{
    const existing = document.getElementById(dom.dialogId);
    existing?.remove();
    const dialog = makeNode(tags.dialog, classes.dialog);
    dialog.id = dom.dialogId;
    let controls = null;
    const refresh = () =>
    {
        if (controls)
        {
            renderPreview(controls);
        }
    };
    controls = buildControls(dialog, refresh);
    controls.typeSelect.addEventListener(DomEvent.Change, refresh);
    controls.skipSpells.addEventListener(DomEvent.Change, refresh);
    controls.cancelButton.addEventListener(DomEvent.Click, () => dialog.close());
    controls.applyButton.addEventListener(
        DomEvent.Click,
        () => runMigration(controls, dialog),
    );
    dialog.addEventListener(
        dom.pointerDownEvent,
        event => controls.tagPicker.closeIfOutside(event.target),
    );
    dialog.addEventListener(DomEvent.Close, () => dialog.remove());
    document.body.append(dialog);
    refresh();
    dialog.showModal();
    controls.tagPicker.closeIfOutside(dialog);
}

export function Wire()
{
    StudioUi.cardTypeMigrationUi = { open: OpenCardTypeMigrationDialog };
}
