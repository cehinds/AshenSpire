// Reads a test's JSON fixture and fills its `{name}` selector templates, so selectors, labels and
// case tables live in tests/fixtures/ and not in the test file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURE_FOLDER = fileURLToPath(new URL('../fixtures/', import.meta.url));
const TEMPLATE_SLOT = /\{([A-Za-z0-9_]+)\}/g;

export function LoadTestFixture(fileName)
{
    const fixturePath = join(FIXTURE_FOLDER, fileName);
    return JSON.parse(readFileSync(fixturePath, 'utf8'));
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
