// Card templates in the Studio (SS-004): storage, Save as template, the Add card picker and
// Tools > Card templates. The data rules live in cardTemplates.js.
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

const BLANK_CHOICE = 'blank';
const DEFAULT_COST = 0;
const DEFAULT_RARITY = 'common';
const NO_EFFECTS = 'no effects';
const OTHER_TYPE_LABEL = 'Other';
const DETAIL_SEPARATOR = ' · ';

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

const LIST_KEYS = Object.freeze([
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
]);
const KEY_UP = 'ArrowUp';
const KEY_HOME = 'Home';
const KEY_END = 'End';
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

const ID_SAVE_TITLE = 'card-template-save-title';
const ID_REPLACE_TITLE = 'card-template-replace-title';
const ID_PICKER_TITLE = 'card-template-picker-title';
const ID_MANAGER_TITLE = 'card-template-manager-title';

const ATTR_LABELLED_BY = 'aria-labelledby';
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

const TEXT_LAYERS_GONE = 'layers gone';
const TEXT_BLANK = 'Blank';
const TEXT_BLANK_TITLE = 'A blank Skill with New card defaults';
const TEXT_PICKER_EMPTY = "No templates yet. Use Save as template… in a card's ⋮ menu.";
const TEXT_MANAGER_EMPTY =
  "No templates yet. Use Save as template… in a card's ⋮ menu, or Import JSON.";
const TEXT_NO_TEMPLATES_IN_FILE = 'The file has no templates';
const TEXT_SAVED = 'Saved';
const TEXT_REPLACED = 'Replaced';

const HTML_ESCAPES = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

const clone = value => structuredClone(value);
const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, character =>
{
  return HTML_ESCAPES[character];
});

function rowActionSelector(id, action)
{
  return `[${DATA_ROW_ID}="${CSS.escape(id)}"] [${DATA_ROW_ACTION}="${action}"]`;
}

function typeLabel(type)
{
  return type
    ? type[0].toUpperCase() + type.slice(1)
    : OTHER_TYPE_LABEL;
}

// The one-line summary shown on hover: type, costs, rarity and effects.
function templateDetails(template, missingLayerIds = [])
{
  const card = template.card || {};
  const costs = [`${StaminaCostOf(card) ?? DEFAULT_COST} SP`];
  if (card.manaCost)
  {
    costs.push(`${card.manaCost} MP`);
  }
  const effects = (card.effects || []).map(effect => effect.op).join(', ') || NO_EFFECTS;
  const rarity = card.rarity || DEFAULT_RARITY;
  const parts = [
    typeLabel(template.cardType),
    costs.join(' '),
    rarity,
    effects,
  ];
  const lines = [parts.join(DETAIL_SEPARATOR)];
  if (missingLayerIds.length)
  {
    lines.push(`Art layers no longer there: ${missingLayerIds.join(', ')}`);
  }
  return lines.join('\n');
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
    .join('');
}

// `content` is markup: escape any player text before passing it in.
function elementHtml(tag, attributes, content = '')
{
  return `<${tag}${attributesHtml(attributes)}>${content}</${tag}>`;
}

function voidElementHtml(tag, attributes)
{
  return `<${tag}${attributesHtml(attributes)} />`;
}

function buttonHtml(attributes, label)
{
  return elementHtml(TAG_BUTTON, {
    type: BUTTON_TYPE,
    ...attributes,
  }, label);
}

function cancelButtonHtml()
{
  return buttonHtml({
    class: CLASS_BUTTON,
    [DATA_CANCEL]: true,
  }, 'Cancel');
}

function submitButtonHtml(label)
{
  return buttonHtml({
    type: SUBMIT_TYPE,
    class: `${CLASS_BUTTON} ${CLASS_PRIMARY}`,
  }, label);
}

function actionsHtml(...buttons)
{
  return elementHtml(TAG_DIV, { class: CLASS_ACTIONS }, buttons.join(''));
}

function errorHtml()
{
  return elementHtml(TAG_P, {
    class: CLASS_ERROR,
    role: ROLE_ALERT,
    [DATA_ERROR]: true,
  });
}

function titleHtml(id, text, extraAttributes = {})
{
  return elementHtml(TAG_H3, {
    id,
    ...extraAttributes,
  }, text);
}

function nameFormHtml()
{
  const nameInput = voidElementHtml(TAG_INPUT, {
    name: NAME_INPUT_NAME,
    maxlength: TEMPLATE_NAME_LIMIT,
    autocomplete: AUTOCOMPLETE_OFF,
    spellcheck: SPELLCHECK_OFF,
  });
  return elementHtml(TAG_FORM, { [DATA_NAME_FORM]: true }, [
    titleHtml(ID_SAVE_TITLE, 'Save as template'),
    elementHtml(TAG_P, {
      class: CLASS_MUTED,
      [DATA_SOURCE]: true,
    }),
    elementHtml(TAG_LABEL, { class: CLASS_FIELD }, `Template name ${nameInput}`),
    errorHtml(),
    actionsHtml(cancelButtonHtml(), submitButtonHtml('Save')),
  ].join(''));
}

function replaceFormHtml()
{
  return elementHtml(TAG_FORM, {
    [DATA_REPLACE_FORM]: true,
    hidden: true,
  }, [
    titleHtml(ID_REPLACE_TITLE, '', { [DATA_REPLACE_TITLE]: true }),
    elementHtml(TAG_P, { class: CLASS_MUTED }, 'Cards made from it stay as they are.'),
    actionsHtml(cancelButtonHtml(), submitButtonHtml('Replace')),
  ].join(''));
}

function saveDialogHtml()
{
  return nameFormHtml() + replaceFormHtml();
}

function pickerDialogHtml()
{
  return [
    titleHtml(ID_PICKER_TITLE, 'Add card'),
    elementHtml(TAG_DIV, {
      class: CLASS_CHOICES,
      [DATA_CHOICES]: true,
    }),
    actionsHtml(cancelButtonHtml()),
  ].join('');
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
    }, 'Import JSON…'),
    buttonHtml({
      class: CLASS_BUTTON,
      [DATA_EXPORT]: true,
    }, 'Export JSON'),
    buttonHtml({
      class: `${CLASS_BUTTON} ${CLASS_PRIMARY}`,
      [DATA_CLOSE]: true,
    }, 'Close'),
  );
}

function managerDialogHtml()
{
  return [
    titleHtml(ID_MANAGER_TITLE, 'Card templates'),
    elementHtml(TAG_DIV, {
      class: CLASS_LIST,
      [DATA_LIST]: true,
    }),
    errorHtml(),
    managerActionsHtml(),
  ].join('');
}

function groupLabelHtml(type)
{
  return elementHtml(TAG_DIV, { class: CLASS_GROUP_LABEL }, escapeHtml(typeLabel(type)));
}

function layersGoneHtml(missing)
{
  return missing.length
    ? elementHtml(TAG_SPAN, { class: CLASS_NOTE }, TEXT_LAYERS_GONE)
    : '';
}

function emptyListHtml(text)
{
  return elementHtml(TAG_P, { class: `${CLASS_MUTED} ${CLASS_EMPTY}` }, text);
}

function blankChoiceHtml()
{
  return buttonHtml({
    class: `${CLASS_CHOICE} ${CLASS_BLANK_CHOICE}`,
    [DATA_CHOICE]: BLANK_CHOICE,
    title: TEXT_BLANK_TITLE,
  }, TEXT_BLANK);
}

function templateChoiceHtml(template, layers)
{
  const missing = MissingArtLayerIds(template, layers);
  const name = elementHtml(TAG_SPAN, { class: CLASS_NAME }, escapeHtml(template.name));
  return buttonHtml({
    class: CLASS_CHOICE,
    [DATA_CHOICE]: template.id,
    title: templateDetails(template, missing),
  }, name + layersGoneHtml(missing));
}

function pickerChoicesHtml(templates, layers)
{
  const groups = GroupTemplatesByType(templates);
  const rows = [blankChoiceHtml()];
  for (const group of groups)
  {
    rows.push(groupLabelHtml(group.type));
    for (const template of group.templates)
    {
      rows.push(templateChoiceHtml(template, layers));
    }
  }
  if (!groups.length)
  {
    rows.push(emptyListHtml(TEXT_PICKER_EMPTY));
  }
  return rows.join('');
}

function rowCancelHtml()
{
  return buttonHtml({
    class: CLASS_ROW_ACTION,
    [DATA_ROW_ACTION]: ACTION_CANCEL,
  }, 'Cancel');
}

function renameRowHtml(template)
{
  const input = voidElementHtml(TAG_INPUT, {
    class: CLASS_RENAME_INPUT,
    [DATA_RENAME_INPUT]: true,
    maxlength: TEMPLATE_NAME_LIMIT,
    value: template.name,
    'aria-label': `New name for ${template.name}`,
    autocomplete: AUTOCOMPLETE_OFF,
    spellcheck: SPELLCHECK_OFF,
  });
  const save = buttonHtml({
    type: SUBMIT_TYPE,
    class: `${CLASS_ROW_ACTION} ${CLASS_PRIMARY}`,
  }, 'Save');
  return elementHtml(TAG_FORM, {
    class: CLASS_ROW,
    [DATA_ROW_ID]: template.id,
    [DATA_RENAME_FORM]: true,
  }, input + save + rowCancelHtml());
}

function deleteRowHtml(template)
{
  const prompt = `Delete template ${escapeHtml(template.name)}?`;
  const remove = buttonHtml({
    class: `${CLASS_ROW_ACTION} ${CLASS_DANGER}`,
    [DATA_ROW_ACTION]: ACTION_DELETE,
  }, 'Delete');
  return elementHtml(TAG_DIV, {
    class: CLASS_ROW,
    [DATA_ROW_ID]: template.id,
  }, elementHtml(TAG_SPAN, { class: CLASS_ROW_PROMPT }, prompt) + remove + rowCancelHtml());
}

function rowActionHtml(action, label, name)
{
  return buttonHtml({
    class: CLASS_ROW_ACTION,
    [DATA_ROW_ACTION]: action,
    'aria-label': `${label} ${name}`,
  }, label);
}

function listRowHtml(template, layers)
{
  const missing = MissingArtLayerIds(template, layers);
  const name = elementHtml(TAG_SPAN, {
    class: CLASS_NAME,
    title: templateDetails(template, missing),
  }, escapeHtml(template.name));
  return elementHtml(TAG_DIV, {
    class: CLASS_ROW,
    [DATA_ROW_ID]: template.id,
  }, [
    name,
    layersGoneHtml(missing),
    rowActionHtml(ACTION_RENAME, 'Rename', template.name),
    rowActionHtml(ACTION_DELETE, 'Delete', template.name),
  ].join(''));
}

function managerRowHtml(template, layers, { mode, targetId })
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

function managerListHtml(templates, layers, rowMode)
{
  const groups = GroupTemplatesByType(templates);
  const rows = [];
  for (const group of groups)
  {
    rows.push(groupLabelHtml(group.type));
    for (const template of group.templates)
    {
      rows.push(managerRowHtml(template, layers, rowMode));
    }
  }
  if (!groups.length)
  {
    rows.push(emptyListHtml(TEXT_MANAGER_EMPTY));
  }
  return rows.join('');
}

function makeDialog(className, titleId, html)
{
  const dialog = document.createElement(TAG_DIALOG);
  dialog.className = `${CLASS_DIALOG} ${className}`;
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

function arrowTarget(nodes, index, key)
{
  const step = key === KEY_UP
    ? STEP_BACK
    : STEP_FORWARD;
  if (key === KEY_HOME)
  {
    return nodes[0];
  }
  if (key === KEY_END)
  {
    return nodes.at(-1);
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
    if (index < 0)
    {
      return;
    }
    event.preventDefault();
    arrowTarget(nodes, index, event.key)?.focus();
  });
}

function onSubmit(form, handler)
{
  form.addEventListener(EVENT_SUBMIT, event =>
  {
    event.preventDefault();
    handler();
  });
}

// The templates themselves: Undo, the snapshot and the local draft cover `state.templates`;
// `state.savedTemplates` is the last stored copy.
function heldFileMessage(problem)
{
  const fix = `Fix ${CARD_TEMPLATES_PATH}; Save keeps it as it is.`;
  return `Card templates did not load (${problem}). ${fix}`;
}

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
    // studio.js registers this with RegisterStudioSaveFile, so File > Save writes templates.json.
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
        return this.applyStoredFile(data
          ? TemplateFile(data.templates)
          : null);
      },
    });
  }

  parse(raw)
  {
    return ParseTemplateFile(raw, { checkCard: this.ctx.checkCard });
  }

  // A missing file means no templates. A file that fails the checks loads none and is held,
  // so no edit or Save can lose it; new templates wait until it is fixed.
  applyStoredFile(raw)
  {
    const parsed = raw == null
      ? { templates: [] }
      : this.parse(raw);
    const problem = parsed.problem || '';
    const entries = raw?.templates;
    this.heldProblem = problem;
    this.heldTemplates = problem
      ? clone(Array.isArray(entries) ? entries : [])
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

// Save as template… (card ⋮ menu): a name, the JSON dialog's checks, and a confirmed Replace.
class SaveTemplateDialog
{
  constructor(store)
  {
    this.store = store;
    this.dialog = null;
  }

  element()
  {
    if (this.dialog)
    {
      return this.dialog;
    }
    this.dialog = makeDialog(CLASS_SAVE_DIALOG, ID_SAVE_TITLE, saveDialogHtml());
    for (const button of this.dialog.querySelectorAll(SELECTOR_CANCEL))
    {
      button.addEventListener(EVENT_CLICK, () => this.dialog.close());
    }
    onSubmit(this.dialog.querySelector(SELECTOR_NAME_FORM), () => this.submit(false));
    onSubmit(this.dialog.querySelector(SELECTOR_REPLACE_FORM), () => this.submit(true));
    return this.dialog;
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
    title.textContent = `Replace template ${replaceName}?`;
    this.dialog.querySelector(`${SELECTOR_REPLACE_FORM} ${SELECTOR_CANCEL}`).focus();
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
    const source = `Keeps the mechanics of "${card.name || card.id}". `
      + 'New cards from it get their own ID and name.';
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
    const card = state.cards.find(entry => entry.id === this.dialog.dataset.cardId);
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
    const result = SaveCardAsTemplate(state.templates, card, {
      name: this.dialog.querySelector(SELECTOR_NAME_INPUT).value,
      artLayerIds: ctx.artLayerIdsFor(card),
      replace,
    });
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
    const verb = result.replaced
      ? TEXT_REPLACED
      : TEXT_SAVED;
    this.store.ctx.toast(`${verb} template "${result.template.name}"`);
  }
}

// The Add card picker: Blank first (today's New), then templates grouped by card type.
class TemplatePicker
{
  constructor(store)
  {
    this.store = store;
    this.dialog = null;
    this.opener = null;
    this.chosen = false;
  }

  element()
  {
    if (this.dialog)
    {
      return this.dialog;
    }
    this.dialog = makeDialog(CLASS_PICKER, ID_PICKER_TITLE, pickerDialogHtml());
    this.dialog.querySelector(SELECTOR_CANCEL).addEventListener(EVENT_CLICK, () =>
    {
      this.dialog.close();
    });
    const choices = this.dialog.querySelector(SELECTOR_CHOICES);
    choices.addEventListener(EVENT_CLICK, event =>
    {
      this.choose(event.target.closest(SELECTOR_CHOICE));
    });
    wireArrowKeys(choices, SELECTOR_CHOICE);
    this.dialog.addEventListener(EVENT_CLOSE, () => this.restoreFocus());
    return this.dialog;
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

  refresh()
  {
    if (this.dialog?.open)
    {
      this.render();
    }
  }
}

// Tools > Card templates…: the list by card type, Rename and Delete per row, Import and Export.
class TemplateManager
{
  constructor(store)
  {
    this.store = store;
    this.dialog = null;
    this.mode = MODE_LIST;
    this.targetId = null;
  }

  element()
  {
    if (this.dialog)
    {
      return this.dialog;
    }
    this.dialog = makeDialog(CLASS_MANAGER, ID_MANAGER_TITLE, managerDialogHtml());
    this.wireList();
    this.wireFileButtons();
    this.dialog.querySelector(SELECTOR_CLOSE).addEventListener(EVENT_CLICK, () =>
    {
      this.dialog.close();
    });
    return this.dialog;
  }

  wireList()
  {
    const list = this.dialog.querySelector(SELECTOR_LIST);
    list.addEventListener(EVENT_CLICK, event =>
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
    this.dialog.querySelector(SELECTOR_IMPORT).addEventListener(EVENT_CLICK, () =>
    {
      importInput.click();
    });
    importInput.addEventListener(EVENT_CHANGE, async () =>
    {
      const file = importInput.files?.[0];
      importInput.value = '';
      if (file)
      {
        this.importTemplates(await file.text());
      }
    });
    this.dialog.querySelector(SELECTOR_EXPORT).addEventListener(EVENT_CLICK, () =>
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
    const html = managerListHtml(state.templates, ctx.artLayers(), {
      mode: this.mode,
      targetId: this.targetId,
    });
    this.dialog.querySelector(SELECTOR_LIST).innerHTML = html;
  }

  setRowMode(mode, id, focusSelector)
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
    this.setRowMode(MODE_LIST, null, focusSelector);
  }

  runRowAction(button)
  {
    if (!button)
    {
      return;
    }
    const id = button.closest(SELECTOR_ROW_ID).dataset.templateId;
    const action = button.dataset.templateAction;
    this.dialog.querySelector(SELECTOR_ERROR).textContent = '';
    if (action === ACTION_CANCEL)
    {
      this.leaveRowMode();
      return;
    }
    if (action === ACTION_RENAME)
    {
      this.setRowMode(MODE_RENAME, id, SELECTOR_RENAME_INPUT);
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
    this.setRowMode(MODE_DELETE, id, rowActionSelector(id, ACTION_CANCEL));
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
    const result = RenameTemplate(this.store.state.templates, id, name);
    if (result.problem)
    {
      this.dialog.querySelector(SELECTOR_ERROR).textContent = result.problem;
      return;
    }
    this.mode = MODE_LIST;
    this.store.commit(result.templates);
    this.dialog.querySelector(rowActionSelector(id, ACTION_RENAME))?.focus();
    this.store.ctx.toast(`Renamed template to "${this.store.find(id)?.name}"`);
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
    this.store.ctx.toast(`Deleted template "${removed?.name}". Undo brings it back.`);
  }

  // The whole file is checked before anything changes; a broken file names its first problem.
  importTemplates(text)
  {
    const { ctx, state } = this.store;
    const error = this.dialog.querySelector(SELECTOR_ERROR);
    const parsed = this.store.parse(text);
    if (parsed.problem)
    {
      error.textContent = `Not imported: ${parsed.problem}`;
      return;
    }
    error.textContent = '';
    if (this.store.blocked())
    {
      return;
    }
    if (!parsed.templates.length)
    {
      ctx.toast(TEXT_NO_TEMPLATES_IN_FILE);
      return;
    }
    const merged = MergeImportedTemplates(state.templates, parsed.templates);
    this.store.commit(merged.templates);
    const count = merged.added.length;
    const plural = count === 1
      ? ''
      : 's';
    ctx.toast(`Imported ${count} template${plural}`);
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

  refresh()
  {
    if (this.dialog?.open)
    {
      this.render();
    }
  }
}

/** ctx: { state, checkCard(card), pushHistory, saveDraft, toast, artLayerIdsFor(card), artLayers(),
 *  createBlankCard(), createCardFromTemplate(template), downloadJsonFile(name, data) }. */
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
