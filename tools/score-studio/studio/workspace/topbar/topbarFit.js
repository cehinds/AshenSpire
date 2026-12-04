// How row A's right side shrinks: fixed widths first, then smaller ones, then icons, then it
// folds into one button. The choice is pure; FitTopbar() writes it onto the bar.
import topbar from '../config/topbar.json' with { type: 'json' };
import { KitFrame } from '../kit/kitHost.js';
import { Pixels } from '../kit/el.js';

const { fit, ids } = topbar;
const STAGE_CLASSES = Object.values(fit.stages);
const PARTS = Object.keys(fit.widths);
const LAST_STEP = 0;
const SIDES = 2;

function sizesAtScale(scale)
{
    return Object.fromEntries(PARTS.map((part) =>
    {
        const [smallest, fixed] = fit.widths[part];
        return [part, Math.round(smallest + (fixed - smallest) * scale)];
    }));
}

function sizesFit(sizes, width, menusWidth)
{
    const side = (width - sizes.run) / SIDES - fit.gap;
    const right = sizes.publish + fit.gap + sizes.branch + fit.gap + sizes.pill;
    return side >= menusWidth && side >= right;
}

/** The stage and part widths that fit a bar this wide, with menus this wide on its left. */
export function PickTopbarStage(width, menusWidth)
{
    for (let step = fit.scaleSteps; step >= LAST_STEP; step -= 1)
    {
        const sizes = sizesAtScale(step / fit.scaleSteps);
        if (sizesFit(sizes, width, menusWidth))
        {
            return {
                stage: step === fit.scaleSteps
                    ? fit.stages.full
                    : fit.stages.scaled,
                sizes,
            };
        }
    }
    const icons = { ...fit.icons };
    return {
        stage: sizesFit(icons, width, menusWidth)
            ? fit.stages.icons
            : fit.stages.menu,
        sizes: icons,
    };
}

function innerWidth(bar)
{
    const style = getComputedStyle(bar);
    return bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
}

/** Picks the stage for the bar's width now and writes its class and size variables. */
export function FitTopbar()
{
    const bar = KitFrame()?.querySelector(ids.bar);
    if (!bar)
    {
        return null;
    }
    const menusWidth = bar.querySelector(ids.menus).scrollWidth;
    const picked = PickTopbarStage(innerWidth(bar), menusWidth);
    bar.classList.remove(...STAGE_CLASSES);
    bar.classList.add(picked.stage);
    bar.dataset[fit.stageAttribute] = picked.stage;
    PARTS.forEach((part) =>
    {
        bar.style.setProperty(fit.variables[part], Pixels(picked.sizes[part]));
    });
    return picked.stage;
}

/** Refits the bar whenever the frame changes size. */
export function InstallTopbarFit(onResize)
{
    const frame = KitFrame();
    if (!frame || typeof ResizeObserver === 'undefined')
    {
        return;
    }
    new ResizeObserver(() =>
    {
        onResize?.();
        FitTopbar();
    }).observe(frame);
    FitTopbar();
}
