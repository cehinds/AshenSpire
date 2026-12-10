// tests/score-studio-source-keyed.test.mjs - Open in Code on a keyed path (file.json#key) loads
// and saves the key's value as its own JSON document. Values: fixtures/source-keyed.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/source-keyed.json' with { type: 'json' };

const { testNames } = cases;
const keyedPath = (key) => `${cases.moduleFile}${cases.keySeparator}${key}`;
const requests = [];

function response(status, body)
{
    return {
        ok: status === cases.okStatus,
        status,
        text: async () => body,
        json: async () => ({ ok: true }),
    };
}

globalThis.fetch = async (url, options) =>
{
    requests.push({ url: String(url), options });
    if (String(url) === cases.saveRoute)
    {
        return response(cases.okStatus, cases.emptyBody);
    }
    const known = String(url).endsWith(cases.moduleFile);
    return known
        ? response(
            cases.okStatus,
            JSON.stringify(
                cases.moduleDoc,
                null,
                cases.jsonIndent,
            ),
        )
        : response(cases.notFoundStatus, cases.emptyBody);
};
globalThis.crypto ??= (await import('node:crypto')).webcrypto;

const sources = await import(cases.sourceFilesModule);

test(testNames.load, async () =>
{
    const path = keyedPath(cases.key);
    assert.equal(await sources.LoadSourceText(path), true);
    assert.equal(sources.SourceTextOf(path), cases.keyText);
});

test(testNames.editable, () =>
{
    assert.equal(sources.IsEditableSourcePath(keyedPath(cases.key)), true);
    assert.equal(sources.IsEditableSourcePath(cases.plainEditable), true);
    assert.equal(sources.IsEditableSourcePath(cases.plainSource), false);
});

test(testNames.missing, async () =>
{
    assert.equal(await sources.LoadSourceText(keyedPath(cases.missingKey)), false);
});

test(testNames.save, async () =>
{
    const path = keyedPath(cases.key);
    await sources.LoadSourceText(path);
    requests.length = 0;
    const result = await sources.SaveSourceText(path, cases.newText);
    assert.equal(result.problem, cases.noProblem);
    const sent = JSON.parse(requests[0].options.body);
    assert.equal(sent.path, path);
    assert.equal(sent.text, cases.newText);
});
