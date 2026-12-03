// The draggable bar between a docked pane and the workspace: pointer drag, arrow keys, and a
// double-click that restores the default size. The pane's controller owns where sizes live.
import dockConfig from './dockablePane.json' with { type: 'json' };
import { BeginPointerDrag } from './pointerDrag.js';
import { SizeFromPointer } from './dockGeometry.js';
import { Render } from '../../dialogKit.js';

const {
    attributes: Attribute,
    classes: Classes,
    events: Events,
    sizes: Sizes,
    splitterAxis: Axes,
    tags: Tags,
    values: Values,
} = dockConfig;

function stepSize(mode)
{
    const bounds = Sizes[mode];
    return bounds.unit === dockConfig.fractionUnit
        ? dockConfig.keyboardStepFraction
        : dockConfig.keyboardStepPx;
}

export class DockSplitter
{
    /** `host` reads and writes sizes: { measure(mode), current(mode), apply(mode, size),
     *  commit(mode, size), reset(mode) }; `tooltip` is the hover text. */
    constructor(host, tooltip)
    {
        this.host = host;
        this.mode = null;
        this.element = Render({
            tag: Tags.splitter,
            className: Classes.splitter,
            title: tooltip,
        });
        this.element.setAttribute(Attribute.tabIndex, Values.splitterTabIndex);
        this.element.setAttribute(Attribute.role, dockConfig.roles.separator);
        this.element.addEventListener(Events.pointerDown, event => this.#start(event));
        this.element.addEventListener(Events.keyDown, event => this.#nudge(event));
        this.element.addEventListener(Events.dblClick, () => this.host.reset(this.mode));
    }

    /** Points the bar at a docked mode: orientation and the size range for assistive tools. */
    Configure(mode)
    {
        this.mode = mode;
        const axis = Axes[mode];
        this.element.className = [
            Classes.splitter,
            Classes[axis.classKey],
        ].join(Values.classSeparator);
        this.element.setAttribute(Attribute.ariaOrientation, axis.orientation);
        this.element.setAttribute(Attribute.ariaValueMin, String(Sizes[mode].min));
        this.element.setAttribute(Attribute.ariaValueMax, String(Sizes[mode].max));
        this.Refresh();
    }

    Refresh()
    {
        this.element.setAttribute(Attribute.ariaValueNow, String(this.host.current(this.mode)));
    }

    #sizeAt(point)
    {
        return SizeFromPointer(
            this.mode,
            point,
            this.host.measure(this.mode),
        );
    }

    #start(event)
    {
        const startSize = this.host.current(this.mode);
        const active = Classes.splitterActive;
        this.element.classList.add(active);
        const release = () => this.element.classList.remove(active);
        BeginPointerDrag({
            event,
            onMove: point => this.host.apply(this.mode, this.#sizeAt(point)),
            onCommit: (point) =>
            {
                release();
                this.host.commit(this.mode, this.#sizeAt(point));
                this.Refresh();
            },
            onCancel: () =>
            {
                release();
                this.host.apply(this.mode, startSize);
            },
        });
    }

    #nudge(event)
    {
        const axis = Axes[this.mode];
        const isIncrease = event.key === axis.arrowIncrease;
        if (!isIncrease && event.key !== axis.arrowDecrease)
        {
            return;
        }
        event.preventDefault();
        const move = isIncrease
            ? 1
            : -1;
        const size = this.host.current(this.mode) + (axis.sign * move * stepSize(this.mode));
        this.host.commit(this.mode, size);
        this.Refresh();
    }
}
