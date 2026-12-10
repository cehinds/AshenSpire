// tools/score-studio/studio/kit/ruleBuilder.js — shared composable `WHEN -> IF -> LIMIT / ODDS -> DO`
// rule builder used across Attributes, Rewards, and other dynamic Studio systems.
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import { MoveItem } from './listOrder.js';
import { MakeElement as makeElement } from './ruleFields.js';
import { BuildRuleBands } from './ruleBands.js';
import {
    ReadClauses,
    WriteClauses,
} from '../triggerRuleModel.js';
import { WireBandDrag } from './ruleBandDrag.js';
import {
    MakeDragGrip,
    WireDragList,
} from './dragList.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './dom.js';

const {
    classes,
    sizes,
    defaults,
    flags,
    labels,
    selectors,
} = rbConfig;

function buildRuleHead({
    doc,
    rule,
    index,
    mutate,
    schema,
})
{
    const tools = schema.ruleTools;
    const head = makeElement(doc, DomTag.Div, classes.cardHead);
    const defaultTitle = `${labels.rulePrefix}${index + defaults.one}`;
    const titleInput = makeElement(doc, DomTag.Input, classes.inlineInput);
    titleInput.type = InputType.text;
    titleInput.value = rule.name || defaultTitle;
    titleInput.style.flex = sizes.titleFlex;
    titleInput.addEventListener(DomEvent.Change, () =>
    {
        mutate(draft =>
        {
            draft[index].name = titleInput.value.trim() || defaultTitle;
        });
    });

    const enabledWrap = makeElement(doc, DomTag.Label, classes.checkLabel);
    const enabledBox = doc.createElement(DomTag.Input);
    enabledBox.type = InputType.checkbox;
    enabledBox.checked = rule.enabled !== flags.no;
    enabledBox.addEventListener(DomEvent.Change, () =>
    {
        mutate(draft =>
        {
            draft[index].enabled = enabledBox.checked;
        });
    });
    const enabledLabel = makeElement(
        doc,
        DomTag.Span,
        '',
        labels.enabled,
    );
    enabledWrap.append(enabledBox, enabledLabel);

    const rowActions = {
        copy: {
            label: labels.copy,
            run: () => mutate(draft => copyRuleAt(draft, index)),
        },
        remove: {
            label: labels.remove,
            run: () => mutate(draft => draft.splice(index, defaults.one)),
        },
    };
    head.append(
        MakeDragGrip(doc, labels.dragRule, classes.ruleGrip),
        titleInput,
        enabledWrap,
    );
    if (tools)
    {
        head.append(buildRuleTools({
            doc,
            rule,
            tools,
            rowActions,
        }));
        return head;
    }
    head.append(...Object.values(rowActions).map(action => actionButton(doc, action)));
    return head;
}

function copyRuleAt(draft, index)
{
    const copy = structuredClone(draft[index]);
    copy.id = `${copy.id || labels.ruleFallbackId}_${Date.now()}`;
    copy.name = `${copy.name || labels.ruleFallbackName}${labels.copySuffix}`;
    draft.splice(index + defaults.one, defaults.zero, copy);
}

function actionButton(doc, action)
{
    const button = makeElement(doc, DomTag.Button, classes.btn, action.label);
    button.type = InputType.button;
    button.addEventListener(DomEvent.Click, action.run);
    return button;
}

// The tools are html the page supplies; their clicks go back to the page with the rule's actions.
function buildRuleTools({
    doc,
    rule,
    tools,
    rowActions,
})
{
    const holder = makeElement(doc, DomTag.Span, classes.tools);
    holder.innerHTML = tools.html(rule);
    holder.addEventListener(DomEvent.Click, event => tools.onClick(event, {
        rule,
        rowActions,
    }));
    return holder;
}

/**
 * Renders a list of composable `WHEN -> IF -> LIMIT / ODDS -> DO` rules with add/delete/toggle.
 */
function buildRuleCard({
    doc,
    rule,
    index,
    schema,
    mutate,
})
{
    const card = makeElement(doc, DomTag.Div, classes.card);
    card.setAttribute(rbConfig.ruleIdAttribute, rule.id ?? '');
    const edit = change => mutate((draft) =>
    {
        draft[index] = WriteClauses(draft[index], change(ReadClauses(draft[index])));
    });
    const textLine = schema.ruleText?.build({
        doc,
        rule,
        commit: next => mutate((draft) =>
        {
            draft[index] = next;
        }),
    });
    card.addEventListener(
        rbConfig.events.preview,
        event => textLine?.setPreview?.(event.detail.text),
    );
    WireBandDrag({
        card,
        rule,
        edit,
    });
    card.append(
        buildRuleHead({
            doc,
            rule,
            index,
            mutate,
            schema,
        }),
        ...(textLine ? [textLine] : []),
        ...BuildRuleBands({
            doc,
            rule,
            schema,
            edit,
        }),
    );
    return card;
}

/**
 * Draws the rules into container. Returns { Append(rule) }, which adds one more rule's card at the
 * end and leaves the cards already drawn alone.
 */
export function RenderRuleBuilder({
    doc,
    container,
    rules,
    schema,
    onChange,
})
{
    container.replaceChildren();
    const list = makeElement(doc, DomTag.Div, classes.list);
    const safeRules = Array.isArray(rules) ? rules : [];

    const mutate = updater =>
    {
        const next = structuredClone(safeRules);
        updater(next);
        onChange(next);
    };

    safeRules.forEach((rule, index) =>
    {
        list.append(buildRuleCard({
            doc,
            rule,
            index,
            schema,
            mutate,
        }));
    });

    WireDragList({
        root: list,
        listSelector: selectors.list,
        itemSelector: selectors.card,
        gripClass: classes.ruleGrip,
        onMove: move => onChange(structuredClone(
            MoveItem(safeRules, move.fromIndex, move.toIndex),
        )),
        accepts: ({ fromList, toList }) => fromList === toList,
    });

    const empty = schema.hideFooter && !safeRules.length
        ? makeElement(doc, DomTag.Div, classes.muted, schema.emptyText)
        : null;
    const handle = {
        Append: (rule) =>
        {
            safeRules.push(structuredClone(rule));
            empty?.remove();
            const card = buildRuleCard({
                doc,
                rule,
                index: safeRules.length - defaults.one,
                schema,
                mutate,
            });
            list.append(card);
            return card;
        },
    };
    if (schema.hideFooter)
    {
        container.append(...[list, empty].filter(Boolean));
        return handle;
    }
    const footer = makeElement(doc, DomTag.Div, classes.footer);
    const addBtn = makeElement(
        doc,
        DomTag.Button,
        classes.btnPrimary,
        schema.addLabel || labels.addRule,
    );
    addBtn.type = InputType.button;
    addBtn.addEventListener(DomEvent.Click, () =>
    {
        mutate(draft =>
        {
            draft.push(structuredClone(schema.defaultRule()));
        });
    });
    footer.append(addBtn);
    for (const preset of schema.presets || [])
    {
        const presetBtn = makeElement(
            doc,
            DomTag.Button,
            classes.btn,
            preset.label,
        );
        presetBtn.type = InputType.button;
        presetBtn.addEventListener(DomEvent.Click, () =>
        {
            mutate(draft =>
            {
                draft.push(structuredClone(preset.rule()));
            });
        });
        footer.append(presetBtn);
    }

    container.append(list, footer);
    return handle;
}
