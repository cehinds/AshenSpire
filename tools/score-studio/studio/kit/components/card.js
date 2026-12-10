// tools/score-studio/studio/kit/components/card.js — standalone StatCard, StatCardsGrid,
// RuleCard, and ClauseRow components backed by standalone `.html` partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    ClassNames,
    CommonAttrsHtml,
    JoinHtml,
} from './attrUtils.js';
import { PillHtml } from './badge.js';

const {
    classes: CLS,
    tokens: TOKENS,
} = compConfig;

/** Standalone metric stat card backed by `_StatCard.html`. */
export function StatCardHtml({
    label = TOKENS.empty,
    value = null,
    valueHtml = null,
    formula = null,
    formulaHtml = null,
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.statCard, className),
        title: formula !== null && formula !== undefined
            ? String(formula)
            : null,
        style,
    });
    const valueBlock = valueHtml !== null && valueHtml !== undefined
        ? valueHtml
        : (
            value !== null && value !== undefined
                ? RenderPartial(PARTIALS.span, {
                    attrs: CommonAttrsHtml({ className: CLS.statValue }),
                    content: EscapeHtml(String(value)),
                })
                : TOKENS.empty
        );
    const formulaBlock = formulaHtml !== null && formulaHtml !== undefined
        ? formulaHtml
        : (
            formula !== null && formula !== undefined
                ? RenderPartial(PARTIALS.span, {
                    attrs: CommonAttrsHtml({ className: CLS.statFormula }),
                    content: EscapeHtml(String(formula)),
                })
                : TOKENS.empty
        );
    return RenderPartial(PARTIALS.statCard, {
        attrs,
        labelClass: CLS.statLabel,
        label,
        valueBlock,
        formulaBlock,
    });
}

/** Standalone stat cards grid backed by `_StatCardsGrid.html`. */
export function StatCardsGridHtml({
    cards = [],
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.statCards, className),
        style,
    });
    return RenderPartial(PARTIALS.statCardsGrid, {
        attrs,
        cards: JoinHtml(cards),
    });
}

/** Standalone rule clause row (`WHEN` / `IF` / `ODDS` / `GIVE`) backed by `_ClauseRow.html`. */
export function ClauseRowHtml({
    pillLabel = null,
    pillTone = null,
    content = [],
    className = null,
} = {})
{
    const pill = pillLabel
        ? PillHtml({ label: pillLabel, tone: pillTone })
        : TOKENS.empty;
    return RenderPartial(PARTIALS.clauseRow, {
        attrs: CommonAttrsHtml({ className: ClassNames(CLS.clauseRow, className) }),
        pill,
        content: JoinHtml(content),
    });
}

/** Standalone composable rule card body backed by `_RuleCard.html`. */
export function RuleCardHtml({
    head = [],
    clauses = [],
} = {})
{
    return RenderPartial(PARTIALS.ruleCard, {
        headClass: CLS.ruleCardHead,
        head: JoinHtml(head),
        clauses: JoinHtml(clauses),
    });
}
