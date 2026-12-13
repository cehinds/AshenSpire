// What the Terminal's Errors tab lists: the same problems the status bar counts (cards whose JSON
// the editors cannot draw, and every rule a custom deck breaks), one row each.
import diagnostics from '../health/diagnostics.json' with { type: 'json' };
import hosted from '../config/hosted.json' with { type: 'json' };
import { DeckRuleBreaks } from '../../../deckRules.js';
import { RuleFieldId } from '../../../deckRulesModel.js';
import { RuleBreakText } from '../../../deckRulesUi.js';
import { CardJsonProblem } from '../../cardJsonDialog.js';
import { state } from '../../studioState.js';

const { levels } = hosted.terminal;
const UNNAMED_DECK = '';

function cardTarget(card)
{
    const fieldId = diagnostics.cardFields.find(field => CardJsonProblem({ [field]: card[field] }));
    return card.id
        ? { cardId: card.id, fieldId }
        : undefined;
}

function cardProblems()
{
    return state.cards
        .filter(Boolean)
        .map((card) => ({
            card,
            message: CardJsonProblem(card),
        }))
        .filter((problem) => problem.message)
        .map(({ card, message }) => (
            {
                level: levels.error,
                path: card.name || card.id,
                text: message,
                kind: diagnostics.kinds.card,
                target: cardTarget(card),
            }
        ));
}

function deckProblems()
{
    return (state.customDecks ?? []).flatMap((deck) =>
        DeckRuleBreaks(deck, state.cards)
            .map((ruleBreak) => (
                {
                    level: levels.error,
                    path: deck.name || UNNAMED_DECK,
                    text: RuleBreakText(ruleBreak, (classId) => classId),
                    target: {
                        deckId: deck.id,
                        fieldId: RuleFieldId(ruleBreak),
                    },
                }
            ))
    );
}

/**
 * Keep card problems first and count one row per terminal problem.
 * @returns {object[]} Current terminal findings.
 */
export function ProblemItems()
{
    return [...cardProblems(), ...deckProblems()];
}
