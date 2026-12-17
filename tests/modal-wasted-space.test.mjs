import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { balance } from '../src/content/balance.js';
import { UsesInlineRewardConfirm } from '../src/ui/components/rewardInlineConfirm.js';

const FIXTURE = JSON.parse(readText('./fixtures/modal-wasted-space.json'));

function readText(relativePath)
{
    return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

// One runner for every stylesheet case: each pattern must match, each absent one must not.
function checkSourceCases(sourceCases)
{
    for (const sourceCase of sourceCases)
    {
        const sourceText = readText(sourceCase.file);
        for (const pattern of sourceCase.matches)
        {
            assert.match(
                sourceText,
                new RegExp(pattern),
                `${sourceCase.file}: ${pattern}`,
            );
        }
        for (const pattern of sourceCase.absent)
        {
            assert.doesNotMatch(
                sourceText,
                new RegExp(pattern),
                `${sourceCase.file}: ${pattern}`,
            );
        }
    }
}

test(FIXTURE.testNames.spacing, () =>
{
    checkSourceCases(FIXTURE.spacingCases);
    const tokens = JSON.parse(readText(FIXTURE.tokensFile));
    const expected = FIXTURE.barToken;
    const barToken = tokens[expected.group][expected.name];
    const tokensCss = readText(FIXTURE.tokensCssFile);
    assert.equal(barToken.css, expected.css);
    assert.ok(barToken.$note);
    assert.ok(tokensCss.includes(`${barToken.css}: ${barToken.px}px;`));
});

test(FIXTURE.testNames.density, () =>
{
    checkSourceCases(FIXTURE.densityCases);
});

// The inline confirmation is a design choice; design-choice-reward-confirm drives both styles.
test(FIXTURE.testNames.rewardConfirm, () =>
{
    const defaultStyle = balance.designChoices.rewardConfirmStyle;
    assert.equal(defaultStyle, FIXTURE.rewardConfirm.modalStyle);
    assert.equal(UsesInlineRewardConfirm(), false);
});
