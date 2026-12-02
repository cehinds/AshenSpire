let originalSlot;
let mountedSection;
let observer;

export function ReleaseDesignRules()
{
    if (mountedSection && originalSlot?.parentNode)
    {
        originalSlot.after(mountedSection);
        mountedSection.removeAttribute('data-design-shared-rules');
    }
    observer?.disconnect();
    mountedSection = null;
}

export function RenderDesignRules(host)
{
    if (host.contains(mountedSection))
    {
        return;
    }
    ReleaseDesignRules();
    const section = document.querySelector('[data-section="art-layers"]');
    if (!section)
    {
        return;
    }
    if (!originalSlot)
    {
        originalSlot = document.createComment('shared rule controls');
        section.before(originalSlot);
    }
    section.dataset.designSharedRules = '';
    section.open = true;
    mountedSection = section;
    host.append(section);
    // The outer dock may remove a selection before rendering its next contextual pane.
    observer ??= new MutationObserver(() =>
    {
        if (mountedSection && !mountedSection.isConnected)
        {
            ReleaseDesignRules();
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
}
