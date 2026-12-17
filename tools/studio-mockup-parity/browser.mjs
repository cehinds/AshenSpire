// Playwright access: loading it, opening a normalised page, and capturing one side.

import { createRequire } from 'node:module';
import { Fill } from './config.mjs';
import { ReadAreaBoxes, ReadFacts } from './pageReaders.mjs';

const require = createRequire(import.meta.url);
const HTTP_ERROR_FROM = 400;
const SCREENSHOT_TYPE = 'png';

export class UnusableError extends Error
{
}

export function LoadPlaywright(config)
{
  const candidates = ['playwright', ...config.browser.playwrightFallbacks];
  for (const candidate of candidates)
  {
    try
    {
      return require(candidate);
    }
    catch
    {
      // try the next place Playwright may live
    }
  }
  throw new UnusableError(config.text.noPlaywright);
}

export async function LaunchBrowser(playwright, config, explicitPath)
{
  const envPath = config.browser.executablePathEnv
    .map((name) => process.env[name])
    .find((value) => value !== undefined && value !== '');
  try
  {
    return await playwright.chromium.launch({
      executablePath: explicitPath ?? envPath ?? undefined,
      args: config.browser.launchArgs,
    });
  }
  catch (error)
  {
    const reason = String(error.message).split('\n')[0];
    throw new UnusableError(Fill(config.text.noBrowser, { reason }));
  }
}

async function gotoOrFail(page, url, side, config)
{
  const missing = new UnusableError(Fill(config.text.pageMissing, { side, url }));
  let response = null;
  try
  {
    response = await page.goto(url, { timeout: config.pageTimeoutMs });
  }
  catch
  {
    throw missing;
  }
  if (response !== null && response.status() >= HTTP_ERROR_FROM)
  {
    throw missing;
  }
}

async function waitUntilReady(page, profile, side, url, config)
{
  if (profile.readySelector === undefined)
  {
    return;
  }
  try
  {
    await page.waitForSelector(profile.readySelector, { timeout: config.readyTimeoutMs });
  }
  catch
  {
    const selector = profile.readySelector;
    throw new UnusableError(Fill(config.text.readyTimeout, { side, selector, url }));
  }
}

// A fresh context per page keeps storage empty; the profile adds the mockup's own clean-up.
export async function OpenPage(browser, profile, url, side, config)
{
  const context = await browser.newContext({
    viewport: config.viewport,
    deviceScaleFactor: config.deviceScaleFactor,
  });
  const page = await context.newPage();
  if (profile.clearStorageKeys !== undefined)
  {
    await page.addInitScript((keys) =>
    {
      keys.forEach((key) => localStorage.removeItem(key));
    }, profile.clearStorageKeys);
  }
  await gotoOrFail(page, url, side, config);
  if (profile.normaliseCss !== undefined)
  {
    await page.addStyleTag({ content: profile.normaliseCss });
  }
  await waitUntilReady(page, profile, side, url, config);
  await page.waitForTimeout(config.settleMs);
  return page;
}

export function ClipFromBox(box)
{
  const left = Math.floor(box.x);
  const top = Math.floor(box.y);
  return {
    x: left,
    y: top,
    width: Math.ceil(box.x + box.w) - left,
    height: Math.ceil(box.y + box.h) - top,
  };
}

async function shootAreas(page, clips, config)
{
  await page.addStyleTag({ content: config.maskCss });
  await page.waitForTimeout(config.settleMs);
  const shots = {};
  for (const [name, clip] of Object.entries(clips))
  {
    shots[name] = await page.screenshot({ clip, type: SCREENSHOT_TYPE });
  }
  return shots;
}

// Reads layer 1 facts unmasked, then masks text and faces and shoots each area clip.
export async function CaptureSide(page, request, config)
{
  const facts = await page.evaluate(ReadFacts, request.entries);
  const boxes = await page.evaluate(ReadAreaBoxes, request.areaSelectors);
  const clips = request.clips ?? Object.fromEntries(
    Object.entries(boxes)
      .filter(([, box]) => box !== null)
      .map(([name, box]) => [name, ClipFromBox(box)]),
  );
  const shots = await shootAreas(page, clips, config);
  return { facts, boxes, clips, shots };
}
