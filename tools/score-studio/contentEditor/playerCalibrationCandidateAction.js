import config from './playerCalibrationCandidateConfig.json' with { type: 'json' };
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { RegisterSectionAction } from './sectionActions.js';
import { PlayerCalibrationCandidate } from './playerCalibrationCandidateModel.js';
import { PlayerCalibrationCandidateDialog } from './playerCalibrationCandidateDialog.js';

const settings = config.ui;

function current(context)
{
    return context?.signal && !context.signal.aborted && context.section?.file === settings.file;
}

function retired()
{
    return { committed: false, candidate: null, problems: [] };
}

async function addCandidate(context, payload, state)
{
    if (state.committed || !current(context))
    {
        return retired();
    }
    const root = context.store.Root(context.section.file);
    const result = PlayerCalibrationCandidate.Build({
        ...payload,
        existingFrames: root?.frames,
    });
    if (!result.candidate)
    {
        return result;
    }
    if (!current(context))
    {
        return retired();
    }
    state.committed = true;
    const candidate = result.candidate;
    root.frames[candidate.path] = candidate.record;
    context.store.MarkChanged(context.section.file);
    if (current(context))
    {
        context.setStatus?.(FillTemplate(settings.words.staged, { path: candidate.path }));
        if (current(context))
        {
            await context.showCreated?.(candidate.path);
        }
    }
    return { committed: true };
}

function createAdd(context)
{
    const state = { committed: false };
    return payload => addCandidate(context, payload, state);
}

/** @interface Explicit one-key staging through the existing open content store and Save owner. */
export const PlayerCalibrationCandidateAction = {
    /**
     * Opens detached inspection; imported metadata never stages before explicit Add.
     * @param {object} context Current calibration form action context.
     * @returns {object|null} Dialog lifetime, or null when the form is no longer current.
     */
    Open(context)
    {
        if (!current(context))
        {
            return null;
        }
        return PlayerCalibrationCandidateDialog.Open({ context, onAdd: createAdd(context) });
    },

    /**
     * Registers the action only when the host explicitly installs this feature.
     * @returns {void} Nothing; importing this module does not register any action.
     */
    Register()
    {
        RegisterSectionAction(
            settings.handler,
            context => PlayerCalibrationCandidateAction.Open(context),
        );
    },
};
