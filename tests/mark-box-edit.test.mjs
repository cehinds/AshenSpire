// A drag writes the expected offset, a resize the expected size, and a per-mark override
// inherits the group where it is blank.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    ApplyDrag,
    ApplyResize,
    ResolveMarkBox,
} from '../src/model/markBoxEdit.js';
import { SetSnapSettings } from '../src/model/snapGrid.js';
import FIXTURE from './fixtures/mark-box-edit.json' with { type: 'json' };

SetSnapSettings(FIXTURE.snapSettings);

function memoryAdapter()
{
    const state = {
        group: { ...FIXTURE.group },
        overrides: {},
    };
    return {
        state,
        groupBox: () => state.group,
        writeGroup: (values) => Object.assign(state.group, values),
        writeOverride: (markId, values) =>
        {
            state.overrides[markId] = {
                ...(state.overrides[markId] ?? {}),
                ...values,
            };
        },
    };
}

test(FIXTURE.dragTitle, () =>
{
    const adapter = memoryAdapter();
    ApplyDrag(adapter, '', FIXTURE.drag.start, FIXTURE.drag.delta);
    assert.equal(adapter.state.group.offsetXCqw, FIXTURE.drag.expectedGroup.offsetXCqw);
    assert.equal(adapter.state.group.offsetYCqw, FIXTURE.drag.expectedGroup.offsetYCqw);
    const loose = memoryAdapter();
    ApplyDrag(loose, '', FIXTURE.drag.start, FIXTURE.drag.snapOffDelta, { snapOff: true });
    assert.equal(loose.state.group.offsetXCqw, FIXTURE.drag.expectedSnapOff.offsetXCqw);
    assert.equal(loose.state.group.offsetYCqw, FIXTURE.drag.expectedSnapOff.offsetYCqw);
});

test(FIXTURE.snapTitle, () =>
{
    const adapter = memoryAdapter();
    ApplyDrag(adapter, '', FIXTURE.drag.start, FIXTURE.snap.delta);
    assert.equal(adapter.state.group.offsetXCqw, FIXTURE.snap.expected.offsetXCqw);
    assert.equal(adapter.state.group.offsetYCqw, FIXTURE.snap.expected.offsetYCqw);
});

test(FIXTURE.resizeTitle, () =>
{
    const adapter = memoryAdapter();
    ApplyResize(adapter, '', FIXTURE.resize.startSize, FIXTURE.resize.delta);
    assert.equal(adapter.state.group.sizeCqw, FIXTURE.resize.expected);
    ApplyResize(adapter, '', FIXTURE.resize.startSize, FIXTURE.resize.tooBig);
    assert.equal(adapter.state.group.sizeCqw, FIXTURE.resize.max);
    ApplyResize(adapter, '', FIXTURE.resize.startSize, FIXTURE.resize.tooSmall);
    assert.equal(adapter.state.group.sizeCqw, FIXTURE.resize.min);
});

test(FIXTURE.inheritTitle, () =>
{
    const adapter = memoryAdapter();
    ApplyDrag(adapter, FIXTURE.markId, FIXTURE.inherit.start, FIXTURE.inherit.delta);
    assert.equal(adapter.state.overrides[FIXTURE.markId].offsetXCqw, '');
    const box = ResolveMarkBox(FIXTURE.group, FIXTURE.inherit.override);
    assert.equal(box.sizeCqw, FIXTURE.inherit.resolvedFromGroupSize);
    assert.equal(box.offsetXCqw, FIXTURE.inherit.resolvedOwnOffsetX);
    assert.equal(box.offsetYCqw, FIXTURE.inherit.resolvedInheritedOffsetY);
});
