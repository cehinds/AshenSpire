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
import { IsStatFormula } from '../../../src/model/actionFormula.js';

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

// A do row whose formula is an engine spec has an amount the text cannot say, so it is not
// edited as text; a stat-row formula is written in the text.
function hasUnwritableFormula(clauses, target)
{
    if (target.band !== editConfig.bands.dos)
    {
        return false;
    }
    const formula = clauses.dos[target.where]?.[editConfig.keys.formula];
    return formula !== undefined && !IsStatFormula(formula);
}

/** For the attribute's rules, where a formula may name any of attributes: { canEdit, text, apply, suggest(band), sentence } for the attribute's rule text model. */
export function CreateNodeEdit(attribute, attributes)
{
    const vocab = TriggerRuleVocab(attribute, attributes);
    return {
        canEdit: (clauses, target) => !hasUnwritableFormula(clauses, target),
        text: (clauses, target) => NodeText(clauses, target, vocab),
        apply: (clauses, target, text) => ApplyNodeText(clauses, target, text, vocab),
        suggest: band => suggestionsFor(vocab, band),
        sentence: (rule, clauses) => FormatRuleText(WriteClauses(rule, clauses), vocab),
    };
}
