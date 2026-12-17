// How many of a test file's tests run, read the way the test runner reads tests/registry.json.
import { FileSelection } from '../../../tests/helpers/test-registry.mjs';

// { testsOn, testsTotal } for one `files` entry of the test registry.
export function TestSwitchCounts(entry)
{
    const selection = FileSelection(entry.FileRoot(), entry.key);
    return {
        testsOn: selection.total - selection.off.length,
        testsTotal: selection.total,
    };
}
