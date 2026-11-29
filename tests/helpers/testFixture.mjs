// Reads a test's JSON fixture and fills its `{name}` selector templates, so selectors, labels and
// case tables live in tests/fixtures/ and not in the test file.
import { readFileSync } from 'node:fs';

const FIXTURE_FOLDER = new URL('../fixtures/', import.meta.url);
const TEMPLATE_SLOT = /\{([A-Za-z0-9_]+)\}/g;

export function LoadTestFixture(fileName)
{
    const fixtureUrl = new URL(fileName, FIXTURE_FOLDER);
    return JSON.parse(readFileSync(fixtureUrl, 'utf8'));
}

export function FillTemplate(template, values)
{
    return template.replace(TEMPLATE_SLOT, (slot, name) =>
    {
        if (!Object.hasOwn(values, name))
        {
            throw new RangeError(`template "${template}" has no value for {${name}}`);
        }
        return String(values[name]);
    });
}
