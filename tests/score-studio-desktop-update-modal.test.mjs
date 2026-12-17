// The update modal drops a check that resolves after its dialog was closed or reopened.
import test from 'node:test';
import assert from 'node:assert/strict';

function fakeElement(tag)
{
    const listeners = {};
    const element = {
        tagName: tag,
        children: [],
        attributes: {},
        style: {},
        classList: {
            add: () => undefined,
            remove: () => undefined,
            toggle: () => undefined,
        },
        open: false,
        append: (...nodes) => element.children.push(...nodes),
        replaceChildren: (...nodes) =>
        {
            element.children = nodes;
        },
        setAttribute: (name, value) =>
        {
            element.attributes[name] = value;
        },
        addEventListener: (type, handler) =>
        {
            listeners[type] = [...(listeners[type] ?? []), handler];
        },
        remove: () => undefined,
        showModal: () =>
        {
            element.open = true;
        },
        close: () =>
        {
            element.open = false;
            (listeners.close ?? []).forEach((handler) => handler({}));
        },
    };
    return element;
}

globalThis.document = {
    body: fakeElement('body'),
    createElement: fakeElement,
};

const { CreateUpdateModal } = await import('../tools/score-studio/desktopUpdateModal.js');

// Every text and id the dialog draws, depth first.
function drawn(node)
{
    const own = `${node.id ?? ''}:${node.textContent ?? ''}`;
    return [own, ...(node.children ?? []).map(drawn)].join('|');
}

function deferred()
{
    let resolve;
    const promise = new Promise((done) =>
    {
        resolve = done;
    });
    return {
        promise,
        resolve,
    };
}

test('a check that resolves after the dialog closed and reopened is dropped', async () =>
{
    const checks = [];
    const adapter = {
        getInfo: async () => ({
            channel: 'dev',
            version: '1.0.0.1',
        }),
        checkForUpdate: () =>
        {
            const pending = deferred();
            checks.push(pending);
            return pending.promise;
        },
        onProgress: () => () => undefined,
    };
    const modal = CreateUpdateModal({
        adapter,
        toast: () => undefined,
    });
    const first = modal.open();
    await new Promise((resolve) => setImmediate(resolve));
    const dialog = document.body.children.at(-1);
    dialog.close();
    const second = modal.open();
    await new Promise((resolve) => setImmediate(resolve));
    const checking = drawn(dialog);
    checks[0].resolve({
        status: 'available',
        version: '9.9.9.9',
    });
    await first;
    const afterStale = drawn(dialog);
    assert.equal(afterStale, checking, 'the reopened dialog still shows its own check');
    checks[1].resolve({ status: 'current' });
    await second;
});
