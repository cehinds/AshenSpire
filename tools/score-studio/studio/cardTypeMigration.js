// Tools > Set Card Type by tag modal: previews footer changes and updates matching cards.
import { combatCardType } from '../../../src/model/playingCard.js';
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { CARD_TYPE_ROWS, SetCardKind } from './cardModel.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Toast } from './toast.js';
import { DomEvent } from './kit/dom.js';
import {
    ApplyCardTypeMigration,
    CollectCardTags,
    PreviewCardTypeMigration,
} from './cardTypeMigrationModel.js';
import config from './cardTypeMigration.json' with { type: 'json' };

const {
    defaultKeepTags,
    defaultSkipSpells,
    dom,
    text,
} = config;
const { tags, classes } = dom;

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

function renderPreview(controls)
{
    const rows = PreviewCardTypeMigration(state.cards, {
        tag: controls.tagSelect.value,
        targetCardType: controls.typeSelect.value,
        skipSpells: controls.skipSpells.checked,
        resolveFooter: combatCardType,
    });
    controls.summary.textContent = rows.length
        ? StudioText(text.summary, { count: rows.length })
        : StudioText(text.summaryEmpty);
    controls.applyButton.disabled = !rows.length;
    controls.preview.replaceChildren(
        ...rows.map(row => makeNode(
            tags.li,
            '',
            StudioText(text.row, {
                name: row.name,
                before: row.beforeFooter,
                after: row.afterFooter,
            }),
        )),
    );
}

function runMigration(controls, dialog)
{
    const options = {
        tag: controls.tagSelect.value,
        targetCardType: controls.typeSelect.value,
        keepTags: controls.keepTags.checked,
        skipSpells: controls.skipSpells.checked,
        applyKind: SetCardKind,
    };
    const previewRows = PreviewCardTypeMigration(state.cards, {
        tag: options.tag,
        targetCardType: options.targetCardType,
        skipSpells: options.skipSpells,
        resolveFooter: combatCardType,
    });
    if (!previewRows.length)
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
    Toast(StudioText(text.applied, { count: updatedCount }));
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

function buildFilterFields()
{
    const tagOptions = CollectCardTags(state.cards).map(tag => ({
        value: tag,
        label: tag,
    }));
    const typeOptions = CARD_TYPE_ROWS.map(row => ({
        value: row.id,
        label: row.name,
    }));
    return {
        tagField: buildSelectField(
            text.tagLabel,
            dom.tagSelectId,
            tagOptions,
        ),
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

function buildControls(dialog)
{
    const fields = buildFilterFields();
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
        tagSelect: fields.tagField.select,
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
    const controls = buildControls(dialog);
    const refresh = () => renderPreview(controls);
    controls.tagSelect.addEventListener(DomEvent.Change, refresh);
    controls.typeSelect.addEventListener(DomEvent.Change, refresh);
    controls.skipSpells.addEventListener(DomEvent.Change, refresh);
    controls.cancelButton.addEventListener(DomEvent.Click, () => dialog.close());
    controls.applyButton.addEventListener(
        DomEvent.Click,
        () => runMigration(controls, dialog),
    );
    dialog.addEventListener(DomEvent.Close, () => dialog.remove());
    document.body.append(dialog);
    refresh();
    dialog.showModal();
}

export function Wire()
{
    StudioUi.cardTypeMigrationUi = { open: OpenCardTypeMigrationDialog };
}
