// The plain words a card face's rules box prints, read from the face's markup.
// Shared by the Card text box and its parity test, so both read the face the game draws.
import faceConfig from './faceRulesText.json' with { type: 'json' };

const RULES_BOX = new RegExp(faceConfig.rulesBoxPattern);
const HIDDEN_PARTS = faceConfig.hiddenPartPatterns.map(pattern => new RegExp(pattern, 'g'));
const TAGS = /<[^>]+>/g;
const SPACES = /\s+/g;
const Entities = Object.freeze(faceConfig.entities);

function decodeEntities(text)
{
    return Object.entries(Entities).reduce(
        (decoded, [entity, character]) => decoded.replaceAll(entity, character),
        text,
    );
}

/** The rules text of a rendered card face's markup, with tags, templates and spacing removed. */
export function FaceRulesText(faceHtml)
{
    const box = RULES_BOX.exec(String(faceHtml));
    if (!box)
    {
        return '';
    }
    const visible = HIDDEN_PARTS.reduce((html, pattern) => html.replace(pattern, ''), box[1]);
    const spaced = visible.replace(TAGS, match => faceConfig.spacedTags.some(tag =>
        match.startsWith(`<${tag}`))
        ? ' '
        : '');
    return decodeEntities(spaced).replace(SPACES, ' ').trim();
}
