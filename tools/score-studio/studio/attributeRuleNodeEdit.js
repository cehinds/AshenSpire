// The text side of "Edit as text" for the rules of one attribute: the text of a row, the clauses
// after text is read in its place, the keyword suggestions for a part, and the whole sentence a
// change would give (the rule text line previews it).
import editConfig from './triggerRuleNodeEdit.json' with { type: 'json' };
import {
    FormatRuleText,
    SuggestRuleTokens,
    TriggerRuleVocab,
} from '../../../src/model/triggerRuleText.js';
import {
    ApplyNodeText,
    NodeText,
} from './triggerRuleNodeEdit.js';
import { WriteClauses } from './triggerRuleModel.js';

const EMPTY = '';

function suggestionsFor(vocab, band)
{
    return (text, caret, force) =>
    {
        const found = SuggestRuleTokens(
            text,
            caret,
            vocab,
            force,
            editConfig.kindOfBand[band],
        );
        return {
            ...found,
            items: found.items.map(item => (
                {
                    insert: item.insert,
                    label: item.label,
                    detail: item.detail ?? EMPTY,
                    title: item.detail ?? EMPTY,
                }
            )),
        };
    };
}

// A do row with a stored formula has an amount the text cannot say, so it is not edited as text.
function hasFormula(clauses, target)
{
    return target.band === editConfig.bands.dos
        && clauses.dos[target.where]?.[editConfig.keys.formula] !== undefined;
}

/** { canEdit, text, apply, suggest(band), sentence } for the attribute's rule text model. */
export function CreateNodeEdit(attribute)
{
    const vocab = TriggerRuleVocab(attribute);
    return {
        canEdit: (clauses, target) => !hasFormula(clauses, target),
        text: (clauses, target) => NodeText(clauses, target, vocab),
        apply: (clauses, target, text) => ApplyNodeText(clauses, target, text, vocab),
        suggest: band => suggestionsFor(vocab, band),
        sentence: (rule, clauses) => FormatRuleText(WriteClauses(rule, clauses), vocab),
    };
}
