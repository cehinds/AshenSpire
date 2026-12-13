import { CaptureView, RestoreView } from './workspaceView.js';
import { SubscribeGalleryFilter } from '../gallery/galleryFilterState.js';
import { OnGallerySelected } from '../gallery/galleryRedraw.js';
import { OnInspectorChange } from '../inspector/inspectorState.js';
import { Subscribe } from '../panels/panelsStore.js';
import editor from '../../../contentEditor/contentEditorUi.json' with { type: 'json' };
import config from './navigation.json' with { type: 'json' };
import surfaces from './documents.json' with { type: 'json' };

function focusPoint(node)
{
    return {
        anchor: new WeakRef(node),
        id: node.id,
        tool: node.getAttribute(config.tool),
        start: node.selectionStart,
        end: node.selectionEnd,
    };
}

function restoreFocus(point)
{
    if (!point)
    {
        return;
    }
    const linked = point.anchor.deref();
    const next = point.tool
        ? [...document.querySelectorAll(config.toolSelector)].find(node =>
            node.getAttribute(config.tool) === point.tool
        )
        : document.getElementById(point.id);
    const target = linked?.isConnected
        ? linked
        : next;
    if (!target || target.disabled || !target.getClientRects().length)
    {
        return;
    }
    target.focus({ preventScroll: true });
    if (Number.isInteger(point.start) && Number.isInteger(target.selectionStart))
    {
        target.setSelectionRange(point.start, point.end);
    }
}

function scrollPoints(frame)
{
    const points = [];
    const nodes = frame.querySelectorAll(config.scrollers);
    nodes.forEach((node, index) =>
    {
        if (node.scrollTop || node.scrollLeft || node.scrollHeight > node.clientHeight)
        {
            points.push({
                index,
                anchor: new WeakRef(node),
                top: node.scrollTop,
                left: node.scrollLeft,
            });
        }
    });
    return points;
}

function restoreScroll(frame, points)
{
    const nodes = frame.querySelectorAll(config.scrollers);
    for (const point of points)
    {
        const linked = point.anchor.deref();
        const target = linked?.isConnected
            ? linked
            : nodes[point.index];
        if (target)
        {
            target.scrollTop = point.top;
            target.scrollLeft = point.left;
        }
    }
}

class Navigation
{
    constructor(host)
    {
        this.host = host;
        this.frame = host.frame;
        this.queue = () => this.Queue();
        this.follow = event => this.Follow(event);
        this.keys = event => this.Keys(event);
        this.release = [
            OnInspectorChange(this.queue),
            OnGallerySelected(this.queue),
            SubscribeGalleryFilter(this.queue),
            Subscribe(this.queue),
        ];
        window.addEventListener(editor.sectionEvent, this.queue);
        window.addEventListener(config.event, this.keys);
        config.captures.forEach(type =>
            this.frame.addEventListener(
                type,
                this.follow,
                true,
            )
        );
        this.Queue();
    }

    Dispose()
    {
        this.release.forEach(stop => stop());
        window.removeEventListener(editor.sectionEvent, this.queue);
        window.removeEventListener(config.event, this.keys);
        config.captures.forEach(type =>
            this.frame.removeEventListener(
                type,
                this.follow,
                true,
            )
        );
    }

    Follow(event)
    {
        if (!this.host.root.hidden || this.restoring || event.target.closest(config.ignore))
        {
            return;
        }
        if (event.target.matches(config.focusScope))
        {
            this.last = focusPoint(event.target);
        }
        this.Queue();
    }

    Keys(event)
    {
        if (
            this.frame.isConnected && this.host.root.hidden && event.altKey
            && !event.defaultPrevented
            && [surfaces.keys.next, surfaces.keys.back].includes(event.key)
            && !this.frame.querySelector(config.overlay)
        )
        {
            this.host.Key(event);
        }
    }

    Queue()
    {
        if (!this.frame.isConnected)
        {
            this.Dispose();
            return;
        }
        if (this.queued || this.restoring || !this.host.root.hidden)
        {
            return;
        }
        this.queued = true;
        requestAnimationFrame(() =>
        {
            this.queued = false;
            this.Capture();
        });
    }

    Capture()
    {
        if (this.restoring || !this.host.root.hidden || !document.querySelector(config.ready))
        {
            return;
        }
        const view = CaptureView();
        const { order } = this.host;
        const previous = order.history.findLast(row => row.workspace);
        if (previous && previous.project !== view.project)
        {
            order.ResetVisits();
            this.last = null;
        }
        view.focus = this.last;
        view.scroll = scrollPoints(this.frame);
        order.Visit(view);
        this.host.SyncNavigation();
    }

    async Restore(view)
    {
        this.restoring = view;
        try
        {
            const restored = await RestoreView(view);
            if (restored && this.host.order.workspace === view)
            {
                this.last = view.focus;
                requestAnimationFrame(() => this.ReturnTo(view));
            }
        }
        finally
        {
            if (this.restoring === view)
            {
                this.restoring = null;
            }
        }
    }

    ReturnTo(view)
    {
        if (this.host.order.workspace !== view || !this.host.root.hidden)
        {
            return;
        }
        restoreScroll(this.frame, view.scroll);
        restoreFocus(view.focus);
    }
}

/**
 * Attach workspace navigation after Studio's live selection providers have been installed.
 * @param {object} host Document host for the current frame.
 * @returns {object} Navigation listener and view capture API.
 */
export function InstallNavigation(host)
{
    return new Navigation(host);
}
