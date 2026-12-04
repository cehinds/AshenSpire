// The topbar's Publish button: opens the same dialog as File > Publish…
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import { StudioUi } from './studioState.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import { Render } from '../dialogKit.js';

const {
    classes: Classes,
    ids: Ids,
    tags: Tags,
    values: Values,
} = topbarConfig;

export class PublishButton
{
    constructor()
    {
        this.root = Render({
            tag: Tags.button,
            type: Values.buttonType,
            id: Ids.publish,
            className: Classes.publish,
            textContent: DeployText(Words.topbar.publishLabel),
            title: DeployText(Words.topbar.publishTip),
        });
        this.root.addEventListener(menuConfig.events.click, () => StudioUi.publishUi?.Open());
    }

    get Element()
    {
        return this.root;
    }
}
