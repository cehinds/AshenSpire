// The topbar's Publish button: opens the same dialog as File > Publish…
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import { StudioUi } from './studioState.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import { Render } from '../dialogKit.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    classes: Classes,
    ids: Ids,
    values: Values,
} = topbarConfig;

export class PublishButton
{
    constructor()
    {
        this.root = Render({
            tag: DomTag.Button,
            type: InputType.button,
            id: Ids.publish,
            className: Classes.publish,
            textContent: DeployText(Words.topbar.publishLabel),
            title: DeployText(Words.topbar.publishTip),
        });
        this.root.addEventListener(DomEvent.Click, () => StudioUi.publishUi?.Open());
    }

    get Element()
    {
        return this.root;
    }
}
