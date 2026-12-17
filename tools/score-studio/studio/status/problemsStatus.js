// How many things the Studio already flags: cards whose JSON the editors cannot render, and
// every rule a custom deck breaks.
import { state } from '../studioState.js';
import { CardJsonProblem } from '../cardJsonDialog.js';
import { DeckRuleBreaks } from '../../deckRules.js';

function countProblems()
{
    const cardProblems = state.cards.filter((card) => CardJsonProblem(card)).length;
    const deckProblems = (state.customDecks ?? [])
        .reduce((total, deck) => total + DeckRuleBreaks(deck, state.cards).length, 0);
    return String(cardProblems + deckProblems);
}

export function Create()
{
    return countProblems;
}
