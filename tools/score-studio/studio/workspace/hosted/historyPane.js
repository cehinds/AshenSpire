// Y, History: Studio's timeline of changes (press an entry to step to that state) in the pane body.
import hosted from '../config/hosted.json' with { type: 'json' };
import { FeatureContext } from '../../features/featureContext.js';
import { Create as CreateTimeline } from '../../history/historyPane.js';
import { HostElement } from './hostElement.js';

const { history } = hosted;

/** Fills Y's body with Studio's history timeline. */
export function DrawHistoryBody(body)
{
    const timeline = CreateTimeline(FeatureContext({ id: history.feature }));
    HostElement(history.pane, timeline, body, { created: true });
}
