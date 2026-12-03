// Where the deploy controls send the user: the Play view (reloaded so it reads the local overlay)
// and the File > Publish flow.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import { StudioUi } from './studioState.js';
import { SetCustomizationView } from './views.js';
import { ReloadPlayView } from './playView.js';

/** Shows the Play view; `reload` makes the game frame read the current local build. */
export function SwitchToPlay(reload = true)
{
    SetCustomizationView(topbarConfig.views.play);
    if (reload)
    {
        ReloadPlayView();
    }
}

/** Opens the existing File > Publish to dev dialog. */
export function OpenPublish()
{
    StudioUi.publishUi?.Open();
}
