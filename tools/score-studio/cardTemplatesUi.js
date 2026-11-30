// Card templates in the Studio: storage, Save as template, the Add card picker and the manager.
// The data rules live in cardTemplates.js.
import { StaminaCostOf } from '../../src/model/chargedCost.js';
import {
    CARD_TEMPLATES_PATH,
    CARD_TEMPLATES_SAVE_NAME,
    CARD_TEMPLATES_FILE_NAME,
    TEMPLATE_NAME_LIMIT,
    TemplateFile,
    ParseTemplateFile,
    SaveCardAsTemplate,
    RenameTemplate,
    DeleteTemplate,
    MergeImportedTemplates,
    GroupTemplatesByType,
    MissingArtLayerIds,
} from './cardTemplates.js';
import { StudioText } from './studioText.js';

const BLANK_CHOICE = 'blank';
const DEFAULT_COST = 0;
const DEFAULT_RARITY = 'common';
const LINE_SEPARATOR = '\n';
const CLASS_SEPARATOR = ' ';
const NO_SEPARATOR = '';
const SINGLE_COUNT = 1;
const FIRST_INDEX = 0;
const LAST_INDEX = -1;
const MISSING_INDEX = -1;
const REST_OF_WORD_START = 1;

const EVENT_CLICK = 'click';
const EVENT_SUBMIT = 'submit';
const EVENT_CLOSE = 'close';
const EVENT_KEYDOWN = 'keydown';
const EVENT_CHANGE = 'change';
const EVENT_CANCEL = 'cancel';

const MODE_LIST = 'list';
const MODE_RENAME = 'rename';
const MODE_DELETE = 'delete';
const ACTION_RENAME = 'rename';
const ACTION_DELETE = 'delete';
const ACTION_CANCEL = 'cancel';

const KEY_DOWN = 'ArrowDown';
const KEY_UP = 'ArrowUp';
const KEY_HOME = 'Home';
const KEY_END = 'End';
const LIST_KEYS = Object.freeze([
    KEY_DOWN,
    KEY_UP,
    KEY_HOME,
    KEY_END,
]);
const STEP_BACK = -1;
const STEP_FORWARD = 1;

const TAG_DIALOG = 'dialog';
const TAG_BUTTON = 'button';
const TAG_DIV = 'div';
const TAG_FORM = 'form';
const TAG_H3 = 'h3';
const TAG_INPUT = 'input';
const TAG_LABEL = 'label';
const TAG_P = 'p';
const TAG_SPAN = 'span';
const BUTTON_TYPE = 'button';
const SUBMIT_TYPE = 'submit';
const FILE_TYPE = 'file';
const ROLE_ALERT = 'alert';
const AUTOCOMPLETE_OFF = 'off';
const SPELLCHECK_OFF = 'false';
const IMPORT_ACCEPT = '.json,application/json';
const NAME_INPUT_NAME = 'template-name';

const CLASS_DIALOG = 'studio-modal card-template-dialog';
const CLASS_SAVE_DIALOG = 'card-template-save-dialog';
const CLASS_PICKER = 'card-template-picker';
const CLASS_MANAGER = 'card-template-manager';
const CLASS_CHOICES = 'card-template-choices';
const CLASS_CHOICE = 'card-template-choice';
const CLASS_BLANK_CHOICE = 'is-blank';
const CLASS_NAME = 'card-template-name';
const CLASS_NOTE = 'card-template-note';
const CLASS_GROUP_LABEL = 'card-template-group-label';
const CLASS_EMPTY = 'card-template-empty';
const CLASS_LIST = 'card-template-list';
const CLASS_ROW = 'card-template-row';
const CLASS_ROW_ACTION = 's-btn card-template-row-action';
const CLASS_ROW_PROMPT = 'card-template-row-prompt';
const CLASS_RENAME_INPUT = 'card-template-rename-input';
const CLASS_FIELD = 'card-template-field';
const CLASS_ACTIONS = 'card-template-actions';
const CLASS_BUTTON = 's-btn';
const CLASS_PRIMARY = 's-btn-primary';
const CLASS_DANGER = 'is-danger';
const CLASS_MUTED = 'studio-muted';
const CLASS_ERROR = 'card-json-error';
const CLASS_PRIMARY_BUTTON = classList(CLASS_BUTTON, CLASS_PRIMARY);
const CLASS_EMPTY_LIST = classList(CLASS_MUTED, CLASS_EMPTY);
const CLASS_BLANK_CHOICE_BUTTON = classList(CLASS_CHOICE, CLASS_BLANK_CHOICE);
const CLASS_ROW_SAVE = classList(CLASS_ROW_ACTION, CLASS_PRIMARY);
const CLASS_ROW_DELETE = classList(CLASS_ROW_ACTION, CLASS_DANGER);

const ID_SAVE_TITLE = 'card-template-save-title';
const ID_REPLACE_TITLE = 'card-template-replace-title';
const ID_PICKER_TITLE = 'card-template-picker-title';
const ID_MANAGER_TITLE = 'card-template-manager-title';

const ATTR_LABELLED_BY = 'aria-labelledby';
const ATTR_ARIA_LABEL = 'aria-label';
const DATA_CANCEL = 'data-template-cancel';
const DATA_ERROR = 'data-template-error';
const DATA_SOURCE = 'data-template-source';
const DATA_NAME_FORM = 'data-template-name-form';
const DATA_REPLACE_FORM = 'data-template-replace-form';
const DATA_REPLACE_TITLE = 'data-template-replace-title';
const DATA_CHOICES = 'data-template-choices';
const DATA_CHOICE = 'data-template-choice';
const DATA_LIST = 'data-template-list';
const DATA_ROW_ID = 'data-template-id';
const DATA_ROW_ACTION = 'data-template-action';
const DATA_RENAME_FORM = 'data-template-rename-form';
const DATA_RENAME_INPUT = 'data-template-rename-input';
const DATA_IMPORT_INPUT = 'data-template-import-input';
const DATA_IMPORT = 'data-template-import';
const DATA_EXPORT = 'data-template-export';
const DATA_CLOSE = 'data-template-close';

const attributeSelector = name => `[${name}]`;
const SELECTOR_CANCEL = attributeSelector(DATA_CANCEL);
const SELECTOR_ERROR = attributeSelector(DATA_ERROR);
const SELECTOR_SOURCE = attributeSelector(DATA_SOURCE);
const SELECTOR_NAME_FORM = attributeSelector(DATA_NAME_FORM);
const SELECTOR_REPLACE_FORM = attributeSelector(DATA_REPLACE_FORM);
const SELECTOR_REPLACE_TITLE = attributeSelector(DATA_REPLACE_TITLE);
const SELECTOR_NAME_INPUT = `[name="${NAME_INPUT_NAME}"]`;
const SELECTOR_CHOICES = attributeSelector(DATA_CHOICES);
const SELECTOR_CHOICE = attributeSelector(DATA_CHOICE);
const SELECTOR_BLANK_CHOICE = `[${DATA_CHOICE}="${BLANK_CHOICE}"]`;
const SELECTOR_ADD_CARD_BUTTON = '.studio-add-card-button';
const SELECTOR_LIST = attributeSelector(DATA_LIST);
const SELECTOR_ROW_ID = attributeSelector(DATA_ROW_ID);
const SELECTOR_ROW_ACTION = attributeSelector(DATA_ROW_ACTION);
const SELECTOR_RENAME_FORM = attributeSelector(DATA_RENAME_FORM);
const SELECTOR_RENAME_INPUT = attributeSelector(DATA_RENAME_INPUT);
const SELECTOR_IMPORT_INPUT = attributeSelector(DATA_IMPORT_INPUT);
const SELECTOR_IMPORT = attributeSelector(DATA_IMPORT);
const SELECTOR_EXPORT = attributeSelector(DATA_EXPORT);
const SELECTOR_CLOSE = attributeSelector(DATA_CLOSE);
const SELECTOR_FIRST_ROW_ACTION = `${SELECTOR_LIST} ${SELECTOR_ROW_ACTION}`;
const SELECTOR_REPLACE_CANCEL = `${SELECTOR_REPLACE_FORM} ${SELECTOR_CANCEL}`;

const HTML_SPECIAL_CHARACTERS = /[&<>"']/g;
const HTML_ESCAPES = Object.freeze({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
});

const clone = value => structuredClone(value);
const escapeHtml = text => String(text ?? '').replace(HTML_SPECIAL_CHARACTERS, character =>
{
    return HTML_ESCAPES[character];
});

function classList(...classNames)
{
    return classNames.join(CLASS_SEPARATOR);
}

function rowActionSelector(id, action)
{
    return `[${DATA_ROW_ID}="${CSS.escape(id)}"] [${DATA_ROW_ACTION}="${action}"]`;
}

function typeLabel(type)
{
    return type
        ? type[FIRST_INDEX].toUpperCase() + type.slice(REST_OF_WORD_START)
        : StudioText('cardTemplates.details.otherType');
}

// The one-line summary shown on hover: type, costs, rarity and effects.
function templateDetails(template, missingLayerIds = [])
{
    const card = template.card || {};
    const listSeparator = StudioText('cardTemplates.details.listSeparator');
    const staminaCost = StaminaCostOf(card) ?? DEFAULT_COST;
    const costs = [StudioText('cardTemplates.details.staminaCost', { amount: staminaCost })];
    if (card.manaCost)
    {
        costs.push(StudioText('cardTemplates.details.manaCost', { amount: card.manaCost }));
    }
    const effectOps = (card.effects || []).map(effect => effect.op);
    const effects = effectOps.join(listSeparator) || StudioText('cardTemplates.details.noEffects');
    const rarity = card.rarity || DEFAULT_RARITY;
    const parts = [
        typeLabel(template.cardType),
        costs.join(StudioText('cardTemplates.details.costSeparator')),
        rarity,
        effects,
    ];
    const lines = [parts.join(StudioText('cardTemplates.details.separator'))];
    if (missingLayerIds.length)
    {
        const layers = missingLayerIds.join(listSeparator);
        lines.push(StudioText('cardTemplates.details.missingLayers', { layers }));
    }
    return lines.join(LINE_SEPARATOR);
}

// Attribute values are escaped here; `true` writes a bare attribute.
function attributesHtml(attributes)
{
    return Object.entries(attributes)
        .map(([name, value]) =>
        {
            return value === true
                ? ` ${name}`
                : ` ${name}="${escapeHtml(value)}"`;
        })
        .join(NO_SEPARATOR);
}

// `content` is markup: escape any player text before passing it in.
function elementHtml(
    tag,
    attributes,
    content = '',
)
{
    return `<${tag}${attributesHtml(attributes)}>${content}</${tag}>`;
}

function voidElementHtml(tag, attributes)
{
    return `<${tag}${attributesHtml(attributes)} />`;
}

function buttonHtml(attributes, label)
{
    return elementHtml(
        TAG_BUTTON,
        {
            type: BUTTON_TYPE,
            ...attributes,
        },
        label,
    );
}

function cancelButtonHtml()
{
    return buttonHtml({
        class: CLASS_BUTTON,
        [DATA_CANCEL]: true,
    }, StudioText('cardTemplates.actions.cancel'));
}

function submitButtonHtml(label)
{
    return buttonHtml({
        type: SUBMIT_TYPE,
        class: CLASS_PRIMARY_BUTTON,
    }, label);
}

function actionsHtml(...buttons)
{
    return elementHtml(
        TAG_DIV,
        { class: CLASS_ACTIONS },
        buttons.join(NO_SEPARATOR),
    );
}

function errorHtml()
{
    return elementHtml(TAG_P, {
        class: CLASS_ERROR,
        role: ROLE_ALERT,
        [DATA_ERROR]: true,
    });
}

function titleHtml(
    id,
    text,
    extraAttributes = {},
)
{
    return elementHtml(
        TAG_H3,
        {
            id,
            ...extraAttributes,
        },
        text,
    );
}

function nameFormHtml()
{
    const nameInput = voidElementHtml(TAG_INPUT, {
        name: NAME_INPUT_NAME,
        maxlength: TEMPLATE_NAME_LIMIT,
        autocomplete: AUTOCOMPLETE_OFF,
        spellcheck: SPELLCHECK_OFF,
    });
    const nameLabel = StudioText('cardTemplates.saveDialog.nameLabel');
    return elementHtml(
        TAG_FORM,
        { [DATA_NAME_FORM]: true },
        [
            titleHtml(ID_SAVE_TITLE, StudioText('cardTemplates.saveDialog.title')),
            elementHtml(TAG_P, {
                class: CLASS_MUTED,
                [DATA_SOURCE]: true,
            }),
            elementHtml(
                TAG_LABEL,
                { class: CLASS_FIELD },
                nameLabel + nameInput,
            ),
            errorHtml(),
            actionsHtml(
                cancelButtonHtml(),
                submitButtonHtml(StudioText('cardTemplates.actions.save')),
            ),
        ].join(NO_SEPARATOR),
    );
}

function replaceFormHtml()
{
    return elementHtml(
        TAG_FORM,
        {
            [DATA_REPLACE_FORM]: true,
            hidden: true,
        },
        [
            titleHtml(
                ID_REPLACE_TITLE,
                '',
                { [DATA_REPLACE_TITLE]: true },
            ),
            elementHtml(
                TAG_P,
                { class: CLASS_MUTED },
                StudioText('cardTemplates.saveDialog.replaceNote'),
            ),
            actionsHtml(
                cancelButtonHtml(),
                submitButtonHtml(StudioText('cardTemplates.actions.replace')),
            ),
        ].join(NO_SEPARATOR),
    );
}

function saveDialogHtml()
{
    return nameFormHtml() + replaceFormHtml();
}

function pickerDialogHtml()
{
    return [
        titleHtml(ID_PICKER_TITLE, StudioText('cardTemplates.picker.title')),
        elementHtml(TAG_DIV, {
            class: CLASS_CHOICES,
            [DATA_CHOICES]: true,
        }),
        actionsHtml(cancelButtonHtml()),
    ].join(NO_SEPARATOR);
}

function managerActionsHtml()
{
    return actionsHtml(
        voidElementHtml(TAG_INPUT, {
            type: FILE_TYPE,
            accept: IMPORT_ACCEPT,
            hidden: true,
            [DATA_IMPORT_INPUT]: true,
        }),
        buttonHtml({
            class: CLASS_BUTTON,
            [DATA_IMPORT]: true,
        }, StudioText('cardTemplates.actions.importJson')),
        buttonHtml({
            class: CLASS_BUTTON,
            [DATA_EXPORT]: true,
        }, StudioText('cardTemplates.actions.exportJson')),
        buttonHtml({
            class: CLASS_PRIMARY_BUTTON,
            [DATA_CLOSE]: true,
        }, StudioText('cardTemplates.actions.close')),
    );
}

function managerDialogHtml()
{
    return [
        titleHtml(ID_MANAGER_TITLE, StudioText('cardTemplates.manager.title')),
        elementHtml(TAG_DIV, {
            class: CLASS_LIST,
            [DATA_LIST]: true,
        }),
        errorHtml(),
        managerActionsHtml(),
    ].join(NO_SEPARATOR);
}

function groupLabelHtml(type)
{
    return elementHtml(
        TAG_DIV,
        { class: CLASS_GROUP_LABEL },
        escapeHtml(typeLabel(type)),
    );
}

function layersGoneHtml(missing)
{
    return missing.length
        ? elementHtml(
            TAG_SPAN,
            { class: CLASS_NOTE },
            StudioText('cardTemplates.details.layersGone'),
        )
        : '';
}

function emptyListHtml(text)
{
    return elementHtml(
        TAG_P,
        { class: CLASS_EMPTY_LIST },
        text,
    );
}

function blankChoiceHtml()
{
    return buttonHtml({
        class: CLASS_BLANK_CHOICE_BUTTON,
        [DATA_CHOICE]: BLANK_CHOICE,
        title: StudioText('cardTemplates.picker.blankTip'),
    }, StudioText('cardTemplates.picker.blank'));
}

function templateChoiceHtml(template, layers)
{
    const missing = MissingArtLayerIds(template, layers);
    const name = elementHtml(
        TAG_SPAN,
        { class: CLASS_NAME },
        escapeHtml(template.name),
    );
    return buttonHtml({
        class: CLASS_CHOICE,
        [DATA_CHOICE]: template.id,
        title: templateDetails(template, missing),
    }, name + layersGoneHtml(missing));
}

// Each card type's label and its rows, or the empty note when there are no templates.
function groupedRowsHtml(
    templates,
    templateRowHtml,
    emptyText,
)
{
    const groups = GroupTemplatesByType(templates);
    const rows = [];
    for (const group of groups)
    {
        rows.push(groupLabelHtml(group.type));
        for (const template of group.templates)
        {
            rows.push(templateRowHtml(template));
        }
    }
    if (!groups.length)
    {
        rows.push(emptyListHtml(emptyText));
    }
    return rows;
}

function pickerChoicesHtml(templates, layers)
{
    const rows = groupedRowsHtml(
        templates,
        template => templateChoiceHtml(template, layers),
        StudioText('cardTemplates.picker.empty'),
    );
    return [
        blankChoiceHtml(),
        ...rows,
    ].join(NO_SEPARATOR);
}

function rowCancelHtml()
{
    return buttonHtml({
        class: CLASS_ROW_ACTION,
        [DATA_ROW_ACTION]: ACTION_CANCEL,
    }, StudioText('cardTemplates.actions.cancel'));
}

function renameRowHtml(template)
{
    const input = voidElementHtml(TAG_INPUT, {
        class: CLASS_RENAME_INPUT,
        [DATA_RENAME_INPUT]: true,
        maxlength: TEMPLATE_NAME_LIMIT,
        value: template.name,
        [ATTR_ARIA_LABEL]: StudioText('cardTemplates.manager.renameInputLabel', {
            name: template.name,
        }),
        autocomplete: AUTOCOMPLETE_OFF,
        spellcheck: SPELLCHECK_OFF,
    });
    const save = buttonHtml({
        type: SUBMIT_TYPE,
        class: CLASS_ROW_SAVE,
    }, StudioText('cardTemplates.actions.save'));
    return elementHtml(
        TAG_FORM,
        {
            class: CLASS_ROW,
            [DATA_ROW_ID]: template.id,
            [DATA_RENAME_FORM]: true,
        },
        input + save + rowCancelHtml(),
    );
}

function deleteRowHtml(template)
{
    const prompt = StudioText('cardTemplates.manager.deletePrompt', {
        name: escapeHtml(template.name),
    });
    const remove = buttonHtml({
        class: CLASS_ROW_DELETE,
        [DATA_ROW_ACTION]: ACTION_DELETE,
    }, StudioText('cardTemplates.actions.delete'));
    const promptHtml = elementHtml(
        TAG_SPAN,
        { class: CLASS_ROW_PROMPT },
        prompt,
    );
    return elementHtml(
        TAG_DIV,
        {
            class: CLASS_ROW,
            [DATA_ROW_ID]: template.id,
        },
        promptHtml + remove + rowCancelHtml(),
    );
}

function rowActionHtml(
    action,
    label,
    ariaLabel,
)
{
    return buttonHtml({
        class: CLASS_ROW_ACTION,
        [DATA_ROW_ACTION]: action,
        [ATTR_ARIA_LABEL]: ariaLabel,
    }, label);
}

function listRowHtml(template, layers)
{
    const missing = MissingArtLayerIds(template, layers);
    const name = elementHtml(
        TAG_SPAN,
        {
            class: CLASS_NAME,
            title: templateDetails(template, missing),
        },
        escapeHtml(template.name),
    );
    return elementHtml(
        TAG_DIV,
        {
            class: CLASS_ROW,
            [DATA_ROW_ID]: template.id,
        },
        [
            name,
            layersGoneHtml(missing),
            rowActionHtml(
                ACTION_RENAME,
                StudioText('cardTemplates.actions.rename'),
                StudioText('cardTemplates.manager.renameTip', { name: template.name }),
            ),
            rowActionHtml(
                ACTION_DELETE,
                StudioText('cardTemplates.actions.delete'),
                StudioText('cardTemplates.manager.deleteTip', { name: template.name }),
            ),
        ].join(NO_SEPARATOR),
    );
}

function managerRowHtml(
    template,
    layers,
    { mode, targetId },
)
{
    if (targetId === template.id && mode === MODE_RENAME)
    {
        return renameRowHtml(template);
    }
    if (targetId === template.id && mode === MODE_DELETE)
    {
        return deleteRowHtml(template);
    }
    return listRowHtml(template, layers);
}

function managerListHtml(
    templates,
    layers,
    rowMode,
)
{
    const rowHtml = template =>
    {
        return managerRowHtml(
            template,
            layers,
            rowMode,
        );
    };
    const rows = groupedRowsHtml(
        templates,
        rowHtml,
        StudioText('cardTemplates.manager.empty'),
    );
    return rows.join(NO_SEPARATOR);
}

function makeDialog(
    className,
    titleId,
    html,
)
{
    const dialog = document.createElement(TAG_DIALOG);
    dialog.className = classList(CLASS_DIALOG, className);
    dialog.setAttribute(ATTR_LABELLED_BY, titleId);
    dialog.innerHTML = html;
    document.body.append(dialog);
    return dialog;
}

function focusableButtons(container, selector)
{
    return [...container.querySelectorAll(selector)].filter(node =>
    {
        return !node.disabled && node.getClientRects().length;
    });
}

function arrowTarget(
    nodes,
    index,
    key,
)
{
    const step = key === KEY_UP
        ? STEP_BACK
        : STEP_FORWARD;
    if (key === KEY_HOME)
    {
        return nodes[FIRST_INDEX];
    }
    if (key === KEY_END)
    {
        return nodes.at(LAST_INDEX);
    }
    return nodes[(index + step + nodes.length) % nodes.length];
}

// Up and Down move between the buttons of a list; Home and End jump to its ends.
function wireArrowKeys(container, selector)
{
    container.addEventListener(EVENT_KEYDOWN, event =>
    {
        if (!LIST_KEYS.includes(event.key))
        {
            return;
        }
        const nodes = focusableButtons(container, selector);
        const index = nodes.indexOf(document.activeElement);
        if (index === MISSING_INDEX)
        {
            return;
        }
        event.preventDefault();
        const target = arrowTarget(
            nodes,
            index,
            event.key,
        );
        target?.focus();
    });
}

function onClick(element, handler)
{
    element.addEventListener(EVENT_CLICK, handler);
}

function onSubmit(form, handler)
{
    form.addEventListener(EVENT_SUBMIT, event =>
    {
        event.preventDefault();
        handler();
    });
}

function heldFileMessage(problem)
{
    return StudioText('cardTemplates.toasts.heldFile', {
        problem,
        path: CARD_TEMPLATES_PATH,
    });
}

// The templates themselves: Undo, the snapshot and the local draft cover `state.templates`.
// `state.savedTemplates` is the last stored copy.
class TemplateStore
{
    constructor(ctx)
    {
        this.ctx = ctx;
        this.state = ctx.state;
        // A stored file that fails the checks is kept exactly as it is, and Save writes it back.
        this.heldTemplates = null;
        this.heldProblem = '';
        this.onChange = () =>
        {
        };
        // studio.js registers this with RegisterStudioSaveFile, so File > Save writes it.
        this.saveFile = Object.freeze({
            name: CARD_TEMPLATES_SAVE_NAME,
            path: CARD_TEMPLATES_PATH,
            read: () =>
            {
                const templates = this.heldTemplates ?? this.state.templates;
                return { templates: clone(templates) };
            },
            apply: data =>
            {
                const storedFile = data
                    ? TemplateFile(data.templates)
                    : null;
                return this.applyStoredFile(storedFile);
            },
        });
    }

    parse(raw)
    {
        return ParseTemplateFile(raw, { checkCard: this.ctx.checkCard });
    }

    // A missing file means no templates.
    // A broken file loads none and is held until fixed, so no edit or Save can lose it.
    applyStoredFile(raw)
    {
        const parsed = raw == null
            ? { templates: [] }
            : this.parse(raw);
        const problem = parsed.problem || '';
        const entries = raw?.templates;
        const heldEntries = Array.isArray(entries)
            ? entries
            : [];
        this.heldProblem = problem;
        this.heldTemplates = problem
            ? clone(heldEntries)
            : null;
        this.state.templates = problem
            ? []
            : parsed.templates;
        this.state.savedTemplates = clone(this.state.templates);
        if (problem)
        {
            this.ctx.toast(heldFileMessage(problem));
        }
        return problem;
    }

    // True, with a toast, while a broken stored file is held.
    blocked()
    {
        if (!this.heldProblem)
        {
            return false;
        }
        this.ctx.toast(heldFileMessage(this.heldProblem));
        return true;
    }

    workingCopy()
    {
        return clone(this.state.templates);
    }

    // After File > Save wrote templates.json, the list it sent is the saved copy.
    markSaved(sentTemplates)
    {
        this.state.savedTemplates = clone(sentTemplates ?? this.state.templates);
    }

    changed()
    {
        const working = JSON.stringify(this.state.templates || []);
        return working !== JSON.stringify(this.state.savedTemplates || []);
    }

    // Draft templates are checked as a whole file first, so a bad draft keeps the saved ones.
    restoreDraft(list)
    {
        if (!Array.isArray(list) || this.heldProblem)
        {
            return false;
        }
        const parsed = this.parse(TemplateFile(list));
        if (parsed.problem)
        {
            return false;
        }
        this.state.templates = parsed.templates;
        return true;
    }

    revert()
    {
        this.state.templates = clone(this.state.savedTemplates || []);
    }

    find(id)
    {
        return this.state.templates.find(template => template.id === id);
    }

    // Every template change is one Undo step and goes into the draft; no card changes.
    commit(next)
    {
        this.ctx.pushHistory();
        this.state.templates = next;
        this.ctx.saveDraft({ autoName: false });
        this.onChange();
    }
}

// A template dialog, made on first use; each kind names its look and wires its own controls.
class TemplateDialog
{
    constructor(
        store,
        className,
        titleId,
        dialogHtml,
    )
    {
        this.store = store;
        this.className = className;
        this.titleId = titleId;
        this.dialogHtml = dialogHtml;
        this.dialog = null;
    }

    element()
    {
        if (this.dialog)
        {
            return this.dialog;
        }
        this.dialog = makeDialog(
            this.className,
            this.titleId,
            this.dialogHtml(),
        );
        this.wire();
        return this.dialog;
    }

    closeOnClick(selector)
    {
        onClick(this.dialog.querySelector(selector), () => this.dialog.close());
    }
}

// A dialog that lists the templates, redrawn when they change while it is open.
class TemplateListDialog extends TemplateDialog
{
    refresh()
    {
        if (this.dialog?.open)
        {
            this.render();
        }
    }
}

// Save as template… (card ⋮ menu): a name, the JSON dialog's checks, and a confirmed Replace.
class SaveTemplateDialog extends TemplateDialog
{
    constructor(store)
    {
        super(
            store,
            CLASS_SAVE_DIALOG,
            ID_SAVE_TITLE,
            saveDialogHtml,
        );
    }

    wire()
    {
        for (const button of this.dialog.querySelectorAll(SELECTOR_CANCEL))
        {
            onClick(button, () => this.dialog.close());
        }
        onSubmit(this.dialog.querySelector(SELECTOR_NAME_FORM), () => this.submit(false));
        onSubmit(this.dialog.querySelector(SELECTOR_REPLACE_FORM), () => this.submit(true));
    }

    showStep(replaceName = null)
    {
        const replacing = replaceName !== null;
        const titleId = replacing
            ? ID_REPLACE_TITLE
            : ID_SAVE_TITLE;
        this.dialog.querySelector(SELECTOR_NAME_FORM).hidden = replacing;
        this.dialog.querySelector(SELECTOR_REPLACE_FORM).hidden = !replacing;
        this.dialog.setAttribute(ATTR_LABELLED_BY, titleId);
        if (!replacing)
        {
            return;
        }
        const title = this.dialog.querySelector(SELECTOR_REPLACE_TITLE);
        title.textContent = StudioText('cardTemplates.saveDialog.replaceTitle', {
            name: replaceName,
        });
        const replaceCancel = this.dialog.querySelector(SELECTOR_REPLACE_CANCEL);
        replaceCancel.focus();
    }

    open(cardId)
    {
        if (this.store.blocked())
        {
            return;
        }
        const card = this.store.state.cards.find(entry => entry.id === cardId);
        if (!card)
        {
            return;
        }
        const dialog = this.element();
        dialog.dataset.cardId = cardId;
        this.showStep();
        const source = StudioText('cardTemplates.saveDialog.source', {
            name: card.name || card.id,
        });
        dialog.querySelector(SELECTOR_SOURCE).textContent = source;
        dialog.querySelector(SELECTOR_ERROR).textContent = '';
        const input = dialog.querySelector(SELECTOR_NAME_INPUT);
        input.value = card.name || '';
        dialog.showModal();
        input.focus();
        input.select();
    }

    showProblem(problem)
    {
        this.showStep();
        this.dialog.querySelector(SELECTOR_ERROR).textContent = problem;
    }

    submit(replace)
    {
        const { ctx, state } = this.store;
        const cardId = this.dialog.dataset.cardId;
        const card = state.cards.find(entry => entry.id === cardId);
        if (!card)
        {
            this.dialog.close();
            return;
        }
        // Same checks as the JSON dialog, before anything is stored.
        const cardProblem = ctx.checkCard(card);
        if (cardProblem)
        {
            this.showProblem(cardProblem);
            return;
        }
        const nameInput = this.dialog.querySelector(SELECTOR_NAME_INPUT);
        const result = SaveCardAsTemplate(
            state.templates,
            card,
            {
                name: nameInput.value,
                artLayerIds: ctx.artLayerIdsFor(card),
                replace,
            },
        );
        if (result.problem)
        {
            this.showProblem(result.problem);
            return;
        }
        if (result.taken)
        {
            this.showStep(result.taken.name);
            return;
        }
        this.finish(result);
    }

    finish(result)
    {
        this.store.commit(result.templates);
        this.dialog.close();
        const tokens = { name: result.template.name };
        const message = result.replaced
            ? StudioText('cardTemplates.toasts.replaced', tokens)
            : StudioText('cardTemplates.toasts.saved', tokens);
        this.store.ctx.toast(message);
    }
}

// The Add card picker: Blank first (today's New), then templates grouped by card type.
class TemplatePicker extends TemplateListDialog
{
    constructor(store)
    {
        super(
            store,
            CLASS_PICKER,
            ID_PICKER_TITLE,
            pickerDialogHtml,
        );
        this.opener = null;
        this.chosen = false;
    }

    wire()
    {
        this.closeOnClick(SELECTOR_CANCEL);
        const choices = this.dialog.querySelector(SELECTOR_CHOICES);
        onClick(choices, event =>
        {
            this.choose(event.target.closest(SELECTOR_CHOICE));
        });
        wireArrowKeys(choices, SELECTOR_CHOICE);
        this.dialog.addEventListener(EVENT_CLOSE, () => this.restoreFocus());
    }

    // Escape or Cancel: nothing is made, and focus goes back to Add card.
    restoreFocus()
    {
        if (this.chosen)
        {
            return;
        }
        const opener = this.opener;
        const openerVisible = opener?.isConnected && opener.getClientRects().length;
        const target = openerVisible
            ? opener
            : document.querySelector(SELECTOR_ADD_CARD_BUTTON);
        target?.focus();
    }

    choose(choice)
    {
        if (!choice)
        {
            return;
        }
        const id = choice.dataset.templateChoice;
        const isBlank = id === BLANK_CHOICE;
        const template = isBlank
            ? null
            : this.store.find(id);
        if (!isBlank && !template)
        {
            return;
        }
        this.chosen = true;
        this.dialog.close();
        if (template)
        {
            this.store.ctx.createCardFromTemplate(clone(template));
            return;
        }
        this.store.ctx.createBlankCard();
    }

    render()
    {
        const layers = this.store.ctx.artLayers();
        const html = pickerChoicesHtml(this.store.state.templates, layers);
        this.dialog.querySelector(SELECTOR_CHOICES).innerHTML = html;
    }

    open()
    {
        const dialog = this.element();
        const active = document.activeElement;
        this.opener = active instanceof HTMLElement
            ? active
            : null;
        this.chosen = false;
        this.render();
        dialog.showModal();
        dialog.querySelector(SELECTOR_BLANK_CHOICE).focus();
    }
}

// Tools > Card templates…: the list by card type, Rename and Delete per row, Import and Export.
class TemplateManager extends TemplateListDialog
{
    constructor(store)
    {
        super(
            store,
            CLASS_MANAGER,
            ID_MANAGER_TITLE,
            managerDialogHtml,
        );
        this.mode = MODE_LIST;
        this.targetId = null;
    }

    wire()
    {
        this.wireList();
        this.wireFileButtons();
        this.closeOnClick(SELECTOR_CLOSE);
    }

    wireList()
    {
        const list = this.dialog.querySelector(SELECTOR_LIST);
        onClick(list, event =>
        {
            this.runRowAction(event.target.closest(SELECTOR_ROW_ACTION));
        });
        onSubmit(list, () => this.submitRename());
        // Escape leaves a rename or a delete question first; only then does it close the dialog.
        this.dialog.addEventListener(EVENT_CANCEL, event =>
        {
            if (this.mode === MODE_LIST)
            {
                return;
            }
            event.preventDefault();
            this.leaveRowMode();
        });
    }

    wireFileButtons()
    {
        const importInput = this.dialog.querySelector(SELECTOR_IMPORT_INPUT);
        onClick(this.dialog.querySelector(SELECTOR_IMPORT), () =>
        {
            importInput.click();
        });
        importInput.addEventListener(EVENT_CHANGE, async () =>
        {
            const file = importInput.files?.[FIRST_INDEX];
            importInput.value = '';
            if (file)
            {
                this.importTemplates(await file.text());
            }
        });
        onClick(this.dialog.querySelector(SELECTOR_EXPORT), () =>
        {
            const data = TemplateFile(this.store.state.templates);
            this.store.ctx.downloadJsonFile(CARD_TEMPLATES_FILE_NAME, data);
        });
    }

    render()
    {
        const { ctx, state } = this.store;
        if (this.targetId && !this.store.find(this.targetId))
        {
            this.mode = MODE_LIST;
            this.targetId = null;
        }
        const html = managerListHtml(
            state.templates,
            ctx.artLayers(),
            {
                mode: this.mode,
                targetId: this.targetId,
            },
        );
        this.dialog.querySelector(SELECTOR_LIST).innerHTML = html;
    }

    setRowMode(
        mode,
        id,
        focusSelector,
    )
    {
        this.mode = mode;
        this.targetId = id;
        this.render();
        const target = this.dialog.querySelector(focusSelector);
        target?.focus();
        if (mode === MODE_RENAME)
        {
            target?.select();
        }
    }

    leaveRowMode()
    {
        const id = this.targetId;
        const action = this.mode === MODE_DELETE
            ? ACTION_DELETE
            : ACTION_RENAME;
        const focusSelector = id
            ? rowActionSelector(id, action)
            : SELECTOR_CLOSE;
        this.setRowMode(
            MODE_LIST,
            null,
            focusSelector,
        );
    }

    runRowAction(button)
    {
        if (!button)
        {
            return;
        }
        const row = button.closest(SELECTOR_ROW_ID);
        const id = row.dataset.templateId;
        const action = button.dataset.templateAction;
        this.dialog.querySelector(SELECTOR_ERROR).textContent = '';
        if (action === ACTION_CANCEL)
        {
            this.leaveRowMode();
            return;
        }
        if (action === ACTION_RENAME)
        {
            this.setRowMode(
                MODE_RENAME,
                id,
                SELECTOR_RENAME_INPUT,
            );
            return;
        }
        if (action !== ACTION_DELETE)
        {
            return;
        }
        if (this.mode === MODE_DELETE && this.targetId === id)
        {
            this.deleteTemplate(id);
            return;
        }
        this.setRowMode(
            MODE_DELETE,
            id,
            rowActionSelector(id, ACTION_CANCEL),
        );
    }

    submitRename()
    {
        const form = this.dialog.querySelector(SELECTOR_RENAME_FORM);
        if (!form)
        {
            return;
        }
        const id = form.dataset.templateId;
        const name = form.querySelector(SELECTOR_RENAME_INPUT).value;
        const result = RenameTemplate(
            this.store.state.templates,
            id,
            name,
        );
        if (result.problem)
        {
            this.dialog.querySelector(SELECTOR_ERROR).textContent = result.problem;
            return;
        }
        this.mode = MODE_LIST;
        this.store.commit(result.templates);
        const renameButton = this.dialog.querySelector(rowActionSelector(id, ACTION_RENAME));
        renameButton?.focus();
        const renamed = this.store.find(id);
        const message = StudioText('cardTemplates.toasts.renamed', { name: renamed?.name });
        this.store.ctx.toast(message);
    }

    firstFocusTarget()
    {
        return this.dialog.querySelector(SELECTOR_FIRST_ROW_ACTION)
            || this.dialog.querySelector(SELECTOR_IMPORT);
    }

    deleteTemplate(id)
    {
        const removed = this.store.find(id);
        this.mode = MODE_LIST;
        this.targetId = null;
        this.store.commit(DeleteTemplate(this.store.state.templates, id));
        this.firstFocusTarget().focus();
        this.store.ctx.toast(StudioText('cardTemplates.toasts.deleted', { name: removed?.name }));
    }

    // The whole file is checked before anything changes; a broken file names its first problem.
    importTemplates(text)
    {
        const { ctx, state } = this.store;
        const error = this.dialog.querySelector(SELECTOR_ERROR);
        const parsed = this.store.parse(text);
        if (parsed.problem)
        {
            error.textContent = StudioText('cardTemplates.toasts.notImported', {
                problem: parsed.problem,
            });
            return;
        }
        error.textContent = '';
        if (this.store.blocked())
        {
            return;
        }
        if (!parsed.templates.length)
        {
            ctx.toast(StudioText('cardTemplates.toasts.noTemplatesInFile'));
            return;
        }
        const merged = MergeImportedTemplates(state.templates, parsed.templates);
        this.store.commit(merged.templates);
        const count = merged.added.length;
        const message = count === SINGLE_COUNT
            ? StudioText('cardTemplates.toasts.importedOne', { count })
            : StudioText('cardTemplates.toasts.importedMany', { count });
        ctx.toast(message);
    }

    open()
    {
        const dialog = this.element();
        this.mode = MODE_LIST;
        this.targetId = null;
        dialog.querySelector(SELECTOR_ERROR).textContent = '';
        this.render();
        dialog.showModal();
        this.firstFocusTarget().focus();
    }
}

// ctx gives state, checkCard, pushHistory, saveDraft, toast, artLayerIdsFor and artLayers.
// It also gives createBlankCard, createCardFromTemplate and downloadJsonFile.
export function InitCardTemplatesUi(ctx)
{
    const store = new TemplateStore(ctx);
    const saveDialog = new SaveTemplateDialog(store);
    const picker = new TemplatePicker(store);
    const manager = new TemplateManager(store);
    // Redraws whatever template views are open (after Undo, Redo, imports and saves).
    const refresh = () =>
    {
        picker.refresh();
        manager.refresh();
    };
    store.onChange = refresh;
    return {
        markSaved: sentTemplates => store.markSaved(sentTemplates),
        workingCopy: () => store.workingCopy(),
        saveFile: store.saveFile,
        changed: () => store.changed(),
        restoreDraft: list => store.restoreDraft(list),
        revert: () => store.revert(),
        openSaveAsTemplate: cardId => saveDialog.open(cardId),
        openPicker: () => picker.open(),
        openManager: () => manager.open(),
        refresh,
    };
}
