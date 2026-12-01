// File > Publish… modal: previews saved Studio changes grouped by kind, asks for a PR title,
// posts to /studio/publish (dev target), and shows the created PR link and review-to-test note.
import publishConfig from './publish.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import { isLocalServer } from './studioEnv.js';

const {
    allowedTargets: AllowedTargets,
    baseBranch: BaseBranch,
    endpoints: Endpoints,
    maxTitleLength: MaxTitleLength,
    tags: Tag,
    textKeys: Keys,
    ui: Ui,
} = publishConfig;

function el(tag, className, textContent = '')
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (textContent)
    {
        node.textContent = textContent;
    }
    return node;
}

function buildFileGroups(grouped)
{
    const nodes = [];
    for (const [group, files] of Object.entries(grouped || {}))
    {
        if (!files.length)
        {
            continue;
        }
        const section = el(Tag.div, Ui.groupClass);
        section.append(el(
            Tag.groupHeading,
            Ui.groupHeadingClass,
            StudioText(`${Keys.groupPrefix}${group}`),
        ));
        const list = el(Tag.list, Ui.fileListClass);
        for (const file of files)
        {
            list.append(el(Tag.item, '', file));
        }
        section.append(list);
        nodes.push(section);
    }
    return nodes;
}

function buildTitleField()
{
    const label = el(Tag.label, Ui.fieldClass, StudioText(Keys.titleLabel));
    const input = el(Tag.input, Ui.inputClass);
    input.id = Ui.titleInputId;
    input.type = Tag.textType;
    input.maxLength = MaxTitleLength;
    input.placeholder = StudioText(Keys.titlePlaceholder);
    input.value = StudioText(Keys.defaultTitle);
    label.append(input);
    return {
        label,
        input,
    };
}

function buildTargetField()
{
    const label = el(Tag.label, Ui.fieldClass, StudioText(Keys.targetLabel));
    const select = el(Tag.select, Ui.inputClass);
    select.id = Ui.targetSelectId;
    for (const target of AllowedTargets)
    {
        const option = el(Tag.option, '', target);
        option.value = target;
        select.append(option);
    }
    select.value = BaseBranch;
    label.append(select);
    return {
        label,
        select,
    };
}

function buildResultBox(prUrl)
{
    const box = el(Tag.div, Ui.resultClass);
    box.append(el(Tag.paragraph, '', StudioText(Keys.created)));
    if (prUrl)
    {
        const link = el(Tag.link, Ui.linkClass, prUrl);
        link.href = prUrl;
        link.target = Ui.linkTarget;
        link.rel = Ui.linkRel;
        box.append(link);
    }
    box.append(el(Tag.paragraph, Ui.noticeClass, StudioText(Keys.testNote)));
    return box;
}

export class PublishUi
{
    #getVersion;
    #toast;

    constructor({ getVersion = () => '', toast = () => {} } = {})
    {
        this.#getVersion = getVersion;
        this.#toast = toast;
    }

    async Open()
    {
        const dialog = el(Tag.dialog, Ui.dialogClass);
        const body = el(Tag.div, Ui.bodyClass);
        const heading = el(Tag.heading, '', StudioText(Keys.heading));
        const status = el(Tag.paragraph, Ui.noticeClass, StudioText(Keys.loading));
        const closeButton = el(Tag.button, Ui.buttonClass, StudioText(Keys.close));
        closeButton.type = Tag.buttonType;
        closeButton.id = Ui.closeButtonId;
        closeButton.addEventListener(DomEvent.Click, () => dialog.close());
        const actions = el(Tag.div, Ui.actionsClass);
        actions.append(closeButton);
        dialog.append(heading, body, actions);
        body.append(status);
        dialog.addEventListener(DomEvent.Close, () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
        if (!isLocalServer)
        {
            status.textContent = StudioText(Keys.needsServer);
            return;
        }
        await this.#loadPreview({
            body,
            actions,
            closeButton,
        });
    }

    async #loadPreview({
        body,
        actions,
        closeButton,
    })
    {
        try
        {
            const response = await fetch(Endpoints.primary);
            const data = await response.json();
            if (!response.ok || !data.ok)
            {
                body.replaceChildren(el(
                    Tag.paragraph,
                    Ui.errorClass,
                    data.error || StudioText(Keys.loadFailed),
                ));
                return;
            }
            if (!data.writable)
            {
                body.replaceChildren(el(Tag.paragraph, Ui.noticeClass, StudioText(Keys.needsWrite)));
                return;
            }
            this.#renderReady({
                body,
                actions,
                closeButton,
                data,
            });
        }
        catch (error)
        {
            body.replaceChildren(el(
                Tag.paragraph,
                Ui.errorClass,
                error.message || StudioText(Keys.loadFailed),
            ));
        }
    }

    #renderReady({
        body,
        actions,
        closeButton,
        data,
    })
    {
        body.replaceChildren();
        if (data.unrelated?.length)
        {
            body.append(el(
                Tag.paragraph,
                Ui.errorClass,
                StudioText(Keys.unrelated, {
                    files: data.unrelated.join(StudioText(Keys.listSeparator)),
                }),
            ));
            return;
        }
        if (!data.files?.length)
        {
            body.append(el(Tag.paragraph, Ui.noticeClass, StudioText(Keys.noChanges)));
            body.append(el(Tag.paragraph, Ui.noticeClass, StudioText(Keys.testNote)));
            return;
        }
        const { label: titleLabel, input: titleInput } = buildTitleField();
        const { label: targetLabel, select: targetSelect } = buildTargetField();
        const errorLine = el(Tag.paragraph, Ui.errorClass);
        const submit = el(Tag.button, Ui.primaryButtonClass, StudioText(Keys.submit));
        submit.type = Tag.buttonType;
        submit.id = Ui.submitButtonId;
        submit.addEventListener(DomEvent.Click, () => this.#submit({
            body,
            submit,
            titleInput,
            targetSelect,
            errorLine,
        }));
        body.append(
            titleLabel,
            targetLabel,
            ...buildFileGroups(data.grouped),
            el(Tag.paragraph, Ui.noticeClass, StudioText(Keys.testNote)),
            errorLine,
        );
        actions.replaceChildren(closeButton, submit);
    }

    async #submit({
        body,
        submit,
        titleInput,
        targetSelect,
        errorLine,
    })
    {
        const title = titleInput.value.trim();
        if (!title)
        {
            errorLine.textContent = StudioText(Keys.needTitle);
            titleInput.focus();
            return;
        }
        submit.disabled = true;
        errorLine.textContent = StudioText(Keys.publishing);
        try
        {
            const response = await fetch(Endpoints.primary, {
                method: Ui.postMethod,
                headers: { [Ui.contentTypeHeader]: Ui.jsonContentType },
                body: JSON.stringify({
                    target: targetSelect.value,
                    title,
                    studioVersion: this.#getVersion(),
                }),
            });
            const data = await response.json();
            if (!response.ok || !data.ok)
            {
                submit.disabled = false;
                errorLine.textContent = data.error || StudioText(Keys.publishFailed);
                return;
            }
            submit.remove();
            body.replaceChildren(buildResultBox(data.pr));
            this.#toast(StudioText(Keys.createdToast));
        }
        catch (error)
        {
            submit.disabled = false;
            errorLine.textContent = error.message || StudioText(Keys.publishFailed);
        }
    }
}
