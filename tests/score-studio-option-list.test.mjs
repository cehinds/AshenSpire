// kit/optionList builds <option> and <optgroup> lists consistently across Score Studio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    AppendOptionGroups,
    CreateOption,
    CreateOptionGroup,
    FillGroupedSelect,
    FillSelect,
} from '../tools/score-studio/studio/kit/optionList.js';

function fakeElement(tag)
{
    const node = {
        tagName: tag.toUpperCase(),
        children: [],
        value: '',
        textContent: '',
        label: '',
        selected: false,
        disabled: false,
        appendChild(child)
        {
            this.children.push(child);
            return child;
        },
        replaceChildren(...nodes)
        {
            this.children = [...nodes];
        },
    };
    return node;
}

globalThis.document = {
    createElement: fakeElement,
};

test('CreateOption and CreateOptionGroup handle tuples and option objects', () =>
{
    const opt = CreateOption([
        'bleed',
        'Bleed',
    ]);
    assert.equal(opt.tagName, 'OPTION');
    assert.equal(opt.value, 'bleed');
    assert.equal(opt.textContent, 'Bleed');

    const group = CreateOptionGroup('Statuses', [
        {
            value: 'ward',
            label: 'Ward',
            selected: true,
            disabled: true,
        },
    ]);
    assert.equal(group.tagName, 'OPTGROUP');
    assert.equal(group.label, 'Statuses');
    assert.equal(group.children.length, 1);
    assert.equal(group.children[0].selected, true);
    assert.equal(group.children[0].disabled, true);
});

test('FillSelect handles placeholder, selected, and keepCurrent with fallback', () =>
{
    const select = fakeElement('select');
    select.value = 'b';
    FillSelect(
        select,
        [
            [
                'a',
                'Alpha',
            ],
            [
                'b',
                'Beta',
            ],
        ],
        {
            placeholder: [
                'all',
                'All',
            ],
            keepCurrent: true,
        },
    );
    assert.equal(select.children.length, 3);
    assert.equal(select.value, 'b');

    FillSelect(
        select,
        [
            [
                'a',
                'Alpha',
            ],
        ],
        {
            placeholder: [
                'all',
                'All',
            ],
            keepCurrent: true,
        },
    );
    assert.equal(select.value, 'all');

    FillSelect(
        select,
        [
            [
                'a',
                'Alpha',
            ],
            [
                'b',
                'Beta',
            ],
        ],
        {
            selected: 'b',
        },
    );
    assert.equal(select.value, 'b');

    select.value = 'missing';
    FillSelect(
        select,
        [
            [
                'a',
                'Alpha',
            ],
            [
                'b',
                'Beta',
            ],
        ],
        {
            keepCurrent: true,
            fallback: 'b',
        },
    );
    assert.equal(select.value, 'b');
});

test('FillGroupedSelect and AppendOptionGroups skip empty groups', () =>
{
    const select = fakeElement('select');
    const placeholder = FillGroupedSelect(
        select,
        [
            {
                label: 'Empty',
                options: [],
            },
            {
                label: 'Effects',
                options: [
                    [
                        'effect:damage',
                        'Damage',
                    ],
                ],
            },
        ],
        {
            placeholder: [
                '',
                'Pick...',
            ],
            selected: '',
        },
    );
    assert.equal(placeholder.textContent, 'Pick...');
    assert.equal(select.children.length, 2);
    assert.equal(select.children[1].label, 'Effects');

    AppendOptionGroups(select, [
        {
            label: 'Tags',
            options: [
                [
                    'tag:aoe',
                    'AOE',
                ],
            ],
        },
    ]);
    assert.equal(select.children.length, 3);
});
