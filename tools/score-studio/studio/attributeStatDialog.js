// The Add stat dialog (a form that checks itself as you type) and the Remove stat confirm. Both
// are modals; they only ask, and hand the answer back for the page to apply.
import config from './attributeStatDialog.json' with { type: 'json' };
import editConfig from './attributeStatEdit.json' with { type: 'json' };
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    derivedStatCatalog as CATALOG,
} from '../../../src/content/generated/derivedStatCatalog.js';
import { DISCLOSURE_TIERS } from '../../../src/model/disclosure.js';
import {
    NewStatProblems,
    ShortLabelFromLabel,
    StatFieldsFromForm,
    StatIdFromLabel,
} from './attributeStatEdit.js';
import { SystemsText } from './kit/systemsText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import {
    DialogClasses,
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    RenderNote,
    RenderSelectField,
    ShowDialog,
} from '../dialogKit.js';

const FIELDS = editConfig.fields;
const ADD = config.add;
const REMOVE = config.remove;
const FORM = config.form;
const NONE = systemsConfig.emptyCount;

function textOf(area, name, tokens)
{
    return SystemsText([area.path, name].join(config.pathJoin), tokens);
}

function addText(name, tokens)
{
    return textOf(ADD, name, tokens);
}

function problemText(problem)
{
    return SystemsText(
        [ADD.path, ADD.words.problems, problem].join(config.pathJoin),
    );
}

function disclosureOptions()
{
    return DISCLOSURE_TIERS.map(tier => (
        {
            value: tier,
            label: SystemsText(
                [ADD.path, ADD.words.disclosureOptions, tier].join(config.pathJoin),
            ),
        }
    ));
}

// A text key cannot hold the id's dot, so the label sits under the id with the dot swapped.
function targetKey(target)
{
    return target.replace(ADD.targetDot, ADD.targetKeyDot);
}

function feedOptions()
{
    return [
        {
            value: FORM.emptyValue,
            label: addText(ADD.words.feedNone),
        },
        ...CATALOG.feedTargets.map(target => (
            {
                value: target,
                label: SystemsText(
                    [ADD.path, ADD.words.feedTargetLabels, targetKey(target)].join(config.pathJoin),
                ),
            }
        )),
    ];
}

function feedPerField()
{
    const input = Render({
        tag: DomTag.Input,
        type: InputType.number,
        name: FIELDS.feedPer,
        step: FORM.numberStep,
        value: String(editConfig.defaultFeedPer),
    });
    return Render({
        tag: DomTag.Label,
        className: DialogClasses.field,
        title: addText(ADD.words.feedPerTip),
    }, [
        Render({
            tag: DomTag.Span,
            textContent: addText(ADD.words.feedPer),
        }),
        input,
    ]);
}

function titled(field, tipName)
{
    field.title = addText(tipName);
    return field;
}

function textField(name, wordName, tipName)
{
    return titled(
        RenderNameField({
            name,
            label: addText(wordName),
            placeholder: addText(wordName),
        }),
        tipName,
    );
}

function groupOptions(groups)
{
    return groups.map(group => (
        {
            value: group.id,
            label: SystemsText(group.labelKey),
        }
    ));
}

function renderAddForm(groups, groupId)
{
    const problem = RenderNote(FORM.noValidity);
    return {
        problem,
        dialog: RenderDialog([
            RenderHeading(addText(ADD.words.heading)),
            textField(FIELDS.label, ADD.words.label, ADD.words.labelTip),
            textField(FIELDS.shortLabel, ADD.words.shortLabel, ADD.words.shortLabelTip),
            textField(FIELDS.id, ADD.words.id, ADD.words.idTip),
            titled(RenderSelectField({
                name: FIELDS.group,
                label: addText(ADD.words.group),
                options: groupOptions(groups),
                value: groupId,
            }), ADD.words.groupTip),
            titled(RenderSelectField({
                name: FIELDS.disclosure,
                label: addText(ADD.words.disclosure),
                options: disclosureOptions(),
            }), ADD.words.disclosureTip),
            titled(RenderSelectField({
                name: FIELDS.feedTarget,
                label: addText(ADD.words.feedTarget),
                options: feedOptions(),
            }), ADD.words.feedTargetTip),
            feedPerField(),
            textField(FIELDS.note, ADD.words.note, ADD.words.noteTip),
            problem,
            RenderActions([
                RenderButton({
                    label: addText(ADD.words.cancel),
                    value: DialogValues.cancel,
                    validates: false,
                }),
                RenderButton({
                    label: addText(ADD.words.create),
                    value: DialogValues.create,
                    primary: true,
                }),
            ]),
        ]),
    };
}

function inputNamed(dialog, name)
{
    return dialog.querySelector(FORM.nameSelector.replace(FORM.nameToken, name));
}

// The id and short label follow the label until the person types in them.
function bindFollowers(dialog)
{
    const label = inputNamed(dialog, FIELDS.label);
    const followers = [
        [FIELDS.id, StatIdFromLabel],
        [FIELDS.shortLabel, ShortLabelFromLabel],
    ].map(([name, derive]) => (
        {
            input: inputNamed(dialog, name),
            derive,
            typed: false,
        }
    ));
    followers.forEach(follower => follower.input.addEventListener(DomEvent.Input, () =>
    {
        follower.typed = true;
    }));
    label.addEventListener(DomEvent.Input, () =>
    {
        followers
            .filter(follower => !follower.typed)
            .forEach(follower =>
            {
                follower.input.value = follower.derive(label.value);
            });
    });
}

function applyProblems(dialog, problemNote, problems)
{
    Object.values(FIELDS).forEach(name =>
    {
        const input = inputNamed(dialog, name);
        input.setCustomValidity(problems[name]
            ? problemText(problems[name])
            : FORM.noValidity);
    });
    const [first] = Object.values(problems);
    problemNote.textContent = first
        ? problemText(first)
        : FORM.noValidity;
}

function bindLiveChecks(dialog, problemNote, context)
{
    const form = dialog.querySelector(DomTag.Form);
    const check = () => applyProblems(dialog, problemNote, NewStatProblems({
        fields: StatFieldsFromForm(new FormData(form)),
        table: context.table,
        attributeIds: context.attributeIds,
    }));
    form.addEventListener(DomEvent.Input, check);
    form.addEventListener(DomEvent.Change, check);
    check();
}

/**
 * Asks for a new stat. context: table (the derived-stat table), attributeIds, groups (the
 * formula groups) and groupId (the group the stat starts in). Gives its fields, or null.
 */
export async function ShowAddStatDialog(context)
{
    const { dialog, problem } = renderAddForm(context.groups, context.groupId);
    bindFollowers(dialog);
    bindLiveChecks(dialog, problem, context);
    const { value, formData } = await ShowDialog(dialog);
    return value === DialogValues.create
        ? StatFieldsFromForm(formData)
        : null;
}

function removeText(name, tokens)
{
    return textOf(REMOVE, name, tokens);
}

function referenceLine(reference)
{
    return RenderNote(removeText(REMOVE.words.reference, {
        [REMOVE.tokens.owner]: reference.owner,
        [REMOVE.tokens.path]: reference.path.join(REMOVE.pathSeparator),
    }));
}

function blockedLines(references)
{
    const shown = references.slice(NONE, REMOVE.referenceLimit);
    const rest = references.length - shown.length;
    return [
        RenderNote(removeText(REMOVE.words.blocked)),
        ...shown.map(referenceLine),
        ...(rest > NONE
            ? [RenderNote(removeText(REMOVE.words.more, { [REMOVE.tokens.rest]: rest }))]
            : []),
    ];
}

function removeBody(context)
{
    const blocked = context.references.length > NONE;
    return [
        RenderHeading(removeText(REMOVE.words.heading, { [REMOVE.tokens.label]: context.label })),
        RenderNote(removeText(REMOVE.words.note)),
        RenderNote(removeText(REMOVE.words.weights, {
            [REMOVE.tokens.count]: context.weightCount,
        })),
        ...(blocked
            ? blockedLines(context.references)
            : []),
    ];
}

function removeActions(blocked)
{
    const confirm = RenderButton({
        label: removeText(REMOVE.words.confirm),
        value: DialogValues.create,
        primary: true,
    });
    confirm.disabled = blocked;
    return RenderActions([
        RenderButton({
            label: removeText(REMOVE.words.cancel),
            value: DialogValues.cancel,
            validates: false,
        }),
        confirm,
    ]);
}

/**
 * Asks before a stat is removed. context: label, weightCount (attribute weights that go with
 * it) and references (what still uses it). Confirm stays disabled while anything references
 * the stat. Gives true when the person confirms.
 */
export async function ShowRemoveStatDialog(context)
{
    const blocked = context.references.length > NONE;
    const dialog = RenderDialog([
        ...removeBody(context),
        removeActions(blocked),
    ]);
    const { value } = await ShowDialog(dialog);
    return value === DialogValues.create;
}
