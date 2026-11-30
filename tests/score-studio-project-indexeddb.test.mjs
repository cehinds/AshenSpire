// The IndexedDB backend reports a write only when its transaction completes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateIndexedDbBackend } from '../tools/score-studio/projects/projectBackends.js';

const completeEvent = 'complete';
const abortEvent = 'abort';
const successEvent = 'success';

// One database whose transaction ends with the given event after the put request succeeds.
function fakeIndexedDb(endingEvent)
{
    return {
        open()
        {
            const request = new EventTarget();
            setTimeout(() =>
            {
                request.result = {
                    transaction: () =>
                    {
                        const transaction = new EventTarget();
                        transaction.error = new Error('commit failed');
                        transaction.objectStore = () => ({
                            put: () =>
                            {
                                const put = new EventTarget();
                                setTimeout(() => put.dispatchEvent(new Event(successEvent)));
                                setTimeout(
                                    () => transaction.dispatchEvent(new Event(endingEvent)),
                                    2,
                                );
                                return put;
                            },
                        });
                        return transaction;
                    },
                };
                request.dispatchEvent(new Event(successEvent));
            });
            return request;
        },
    };
}

test('a write resolves on transaction complete', async () =>
{
    const backend = CreateIndexedDbBackend(fakeIndexedDb(completeEvent));
    await backend.write({ id: 'a' });
});

test('a commit-time abort rejects the write even though the put succeeded', async () =>
{
    const backend = CreateIndexedDbBackend(fakeIndexedDb(abortEvent));
    await assert.rejects(backend.write({ id: 'a' }), /commit failed/);
});
