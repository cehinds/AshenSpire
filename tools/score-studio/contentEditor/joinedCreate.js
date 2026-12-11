// A new record of a joined section: the template's block for each home, filled with the typed id
// and name, written into every home at once. It only changes the open store; Save writes it.
import config from './joinConfig.json' with { type: 'json' };
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';
import { GetFieldValue } from './fieldPaths.js';
import { HomeKeys } from './joinShapes.js';
import { KeyPartEntries } from './keyParts.js';
import { NameFromId } from './nameFromId.js';
import { SlotsFor } from './joinedEntries.js';

const NO_PREFIX = '';
const ID_FIELD = config.tokens.id;
const NAME_FIELD = config.tokens.name;
const TEXT_TYPE = config.types.text;
const OBJECT_TYPE = config.types.object;
const PART_SEPARATOR = config.partSeparator;

function fillDeep(value, tokens)
{
    if (typeof value === TEXT_TYPE)
    {
        return FillTemplate(
            value,
            tokens,
        );
    }
    if (Array.isArray(value))
    {
        return value.map((item) => fillDeep(item, tokens));
    }
    if (value === null || typeof value !== OBJECT_TYPE)
    {
        return value;
    }
    return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
            key,
            fillDeep(item, tokens),
        ]),
    );
}

// The first problem of a key a home already holds (any letter case), else null.
async function clashProblem(
    templates,
    id,
    slots,
    store,
)
{
    for (const slot of Object.values(slots))
    {
        // A home found by several columns holds the key when a row has all of them.
        const columns = Object.keys(slot.Home.matchFields);
        const composite = typeof slot.Home.match === OBJECT_TYPE;
        const joined = (read) => columns.map(read).join(PART_SEPARATOR);
        const held = await HomeKeys(
            store,
            slot.Home,
            composite
                ? (row) => joined((column) => GetFieldValue(
                    row,
                    column,
                ))
                : undefined,
        );
        const problem = templates.NewIdProblem(
            id,
            composite
                ? joined((column) => slot.Home.matchFields[column])
                : slot.Key,
            held.filter(Boolean).map(String),
        );
        if (problem)
        {
            return problem;
        }
    }
    return null;
}

function newRecord(
    join,
    blocks,
    newId,
)
{
    const primaryBlock = blocks[join.primary] ?? {};
    const fields = {
        [ID_FIELD]: newId,
        ...primaryBlock,
    };
    const idTemplate = join.key ?? join.idTemplate ?? config.defaultIdTemplate;
    const joinId = FillTemplate(
        idTemplate,
        fields,
    );
    return {
        id: joinId,
        fields,
        matches: (row) => FillTemplate(
            idTemplate,
            row,
        ) === joinId,
    };
}

/**
 * { problem } when the id is empty, badly formed or held by any home in any letter case, else
 * the { key, id } of the record it wrote into every home. `values` fills more tokens, such as a
 * class id; a section's `idPrefix` starts every new id.
 */
export async function CreateJoined({
    section,
    store,
    templates,
    entries,
    templateId,
    id,
    values = {},
})
{
    const { join } = section;
    const typed = String(id ?? NO_PREFIX).trim();
    const newId = typed
        ? `${section.idPrefix ?? NO_PREFIX}${typed}`
        : typed;
    const missingPart = KeyPartEntries(join.keyParts)
        .map((part) => part.name)
        .filter((part) => part !== ID_FIELD)
        .find((part) => !String(values[part] ?? NO_PREFIX).trim());
    if (missingPart)
    {
        return {
            problem: FillTemplate(
                config.problems.missingPart,
                { part: missingPart },
            ),
        };
    }
    const name = String(values[NAME_FIELD] ?? NO_PREFIX).trim() || NameFromId(typed);
    const tokens = {
        ...values,
        [NAME_FIELD]: name,
        [config.tokens.nameUnderscored]: name.replaceAll(
            config.tokens.space,
            config.tokens.underscore,
        ),
        [ID_FIELD]: newId,
    };
    const blocks = fillDeep(
        templates.Blocks(
            templateId,
            newId,
        ),
        tokens,
    );
    const record = newRecord(
        join,
        blocks,
        newId,
    );
    const entryClash = templates.NewIdProblem(
        newId,
        record.id,
        entries.map((entry) => entry.key),
    );
    const slots = SlotsFor(
        join,
        store,
        record,
    );
    const { [join.primary]: unused, ...others } = slots;
    const problem = entryClash ?? await clashProblem(
        templates,
        newId,
        others,
        store,
    );
    if (problem)
    {
        return { problem };
    }
    for (const [homeId, slot] of Object.entries(slots))
    {
        if (blocks[homeId] || !slot.Home.optional)
        {
            slot.Create(blocks[homeId] ?? {});
        }
    }
    return {
        key: record.id,
        id: record.id,
        fields: record.fields,
    };
}
