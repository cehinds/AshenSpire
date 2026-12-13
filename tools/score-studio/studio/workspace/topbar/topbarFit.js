// How row A's right side shrinks: fixed widths first, then smaller ones, then icons, then it
// folds into one button. The choice is pure; FitTopbar() writes it onto the bar.
import { ObserveLayout } from '../../kit/coalescedRender.js';
import topbar from '../config/topbar.json' with { type: 'json' };
import { KitFrame } from '../kit/kitHost.js';
import { Pixels } from '../kit/el.js';

const { fit, ids } = topbar;
const STAGE_CLASSES = [...Object.values(fit.stages), fit.burger.stage];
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

/** True when the menus and the fold button leave the project name too little room. */
export function MenusNeedBurger(width, menusWidth, foldWidth)
{
    return menusWidth + fit.gap + foldWidth + fit.burger.nameMinPx > width;
}

function menusRowWidth(bar)
{
    const buttons = [...bar.querySelectorAll(ids.menuButtons)].filter((button) => !button.hidden);
    const widths = buttons.reduce((sum, button) => sum + Math.max(button.offsetWidth, button.scrollWidth), 0);
    return Math.ceil(widths + Math.max(buttons.length - 1, 0) * menuGap(bar));
}

function menuGap(bar)
{
    return parseFloat(getComputedStyle(bar.querySelector(ids.menus)).columnGap) || 0;
}

function innerWidth(bar)
{
    const style = getComputedStyle(bar);
    return bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
}

function foldMenus(bar, stage, width, menusWidth)
{
    const foldWidth = bar.querySelector(`#${ids.fold}`).offsetWidth;
    const folds = stage === fit.stages.menu && MenusNeedBurger(width, menusWidth, foldWidth);
    bar.classList.toggle(fit.burger.stage, folds);
    return folds
        ? bar.querySelector(`#${ids.burger}`).offsetWidth
        : menusWidth;
}

/** Picks the stage for the bar's width now and writes its class and size variables. */
export function FitTopbar()
{
    const bar = KitFrame()?.querySelector(ids.bar);
    if (!bar)
    {
        return null;
    }
    bar.classList.remove(...STAGE_CLASSES);
    const menusWidth = menusRowWidth(bar);
    const width = innerWidth(bar);
    const picked = PickTopbarStage(width, menusWidth);
    bar.classList.add(picked.stage);
    bar.dataset[fit.stageAttribute] = picked.stage;
    const shownWidth = foldMenus(bar, picked.stage, width, menusWidth);
    bar.style.setProperty(fit.burger.menusWidthVariable, Pixels(shownWidth));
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
    ObserveLayout(frame, () =>
    {
        onResize?.();
        FitTopbar();
    });
    FitTopbar();
}
