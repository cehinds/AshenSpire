// Runs one build step in overlay mode and reports it: the step's own failure message, or a count.
// A tool's overlay branch calls this so its own file holds no overlay words.
import {
    OverlayMessage,
    OverlayMessageKeys,
} from '../project-overlay-config.mjs';

/**
 * Runs a compile and prints its result; a thrown error is printed and sets a failing exit code.
 * @param {() => { results: unknown[] }} compile The step; returns what it built.
 * @returns {void}
 */
export function RunOverlayCompile(compile)
{
    try
    {
        const built = compile();
        console.log(OverlayMessage(OverlayMessageKeys.contentBuilt, { count: built.results.length }));
    }
    catch (error)
    {
        console.error(error.message);
        process.exitCode = 1;
    }
}
