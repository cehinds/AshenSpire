#!/usr/bin/env node
// Compares the Studio workspace page with the design mockup: boxes and styles, then pixels.
// Usage and every word it prints live in studio-mockup-parity.json.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CheckAreas, ParseArgs } from './studio-mockup-parity/args.mjs';
import { LaunchBrowser, LoadPlaywright } from './studio-mockup-parity/browser.mjs';
import { AreaNames, Fill, LoadConfig, ValidateConfig } from './studio-mockup-parity/config.mjs';
import { BuildMarkdown, BuildSummary, ExitCodeFor } from './studio-mockup-parity/report.mjs';
import { RunParity } from './studio-mockup-parity/run.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOOPBACK = '127.0.0.1';
const ABSOLUTE_URL = /^(https?|file):/;
const JSON_INDENT = 2;

export function ResolveUrl(value, baseUrl)
{
  return ABSOLUTE_URL.test(value) ? value : new URL(value, baseUrl).href;
}

function needsServer(urls)
{
  return urls.some((url) => !ABSOLUTE_URL.test(url));
}

async function startServer()
{
  const { serve } = await import('./serve.mjs');
  const started = await serve({
    root: ROOT,
    port: 0,
    open: false,
    quiet: true,
    host: LOOPBACK,
  });
  return { server: started.server, baseUrl: `http://${LOOPBACK}:${started.port}/` };
}

function chosenUrls(options, config)
{
  const mockup = options.mockup ?? config.mockup.defaultPath;
  const selfStudio = options.studio ?? mockup;
  const studio = options.self ? selfStudio : options.studio ?? config.studio.defaultPath;
  return [mockup, studio];
}

function writeReports(result, outDir, config)
{
  mkdirSync(outDir, { recursive: true });
  const markdownPath = join(outDir, config.reportFiles.markdown);
  writeFileSync(markdownPath, BuildMarkdown(result, config.text));
  const jsonPath = join(outDir, config.reportFiles.json);
  writeFileSync(jsonPath, JSON.stringify(result, null, JSON_INDENT));
  return markdownPath;
}

async function runWithBrowser(options, config)
{
  const known = AreaNames(config);
  CheckAreas(options.areas, known, config.text);
  const [mockupPath, studioPath] = chosenUrls(options, config);
  const playwright = LoadPlaywright(config);
  const browser = await LaunchBrowser(playwright, config, options.browser);
  const local = needsServer([mockupPath, studioPath]) ? await startServer() : null;
  try
  {
    const baseUrl = local?.baseUrl;
    const outDir = resolve(ROOT, options.out ?? config.outputDir);
    const result = await RunParity({
      browser,
      config,
      self: options.self,
      areas: options.areas.length > 0 ? options.areas : known,
      urls: { mockup: ResolveUrl(mockupPath, baseUrl), studio: ResolveUrl(studioPath, baseUrl) },
      outDir,
    });
    const reportPath = writeReports(result, outDir, config);
    console.log(BuildSummary(result, reportPath, config.text));
    return ExitCodeFor(result, config.exitCodes);
  }
  finally
  {
    await browser.close();
    local?.server.close();
  }
}

export async function Main(argv)
{
  const config = LoadConfig();
  const problems = ValidateConfig(config);
  if (problems.length > 0)
  {
    problems.forEach((problem) => console.error(Fill(config.text.badConfig, { problem })));
    return config.exitCodes.unusable;
  }
  try
  {
    const options = ParseArgs(argv, config.text);
    if (options.help)
    {
      console.log(config.text.usage);
      return config.exitCodes.ok;
    }
    return await runWithBrowser(options, config);
  }
  catch (error)
  {
    console.error(error.message);
    console.error(config.text.usage);
    return config.exitCodes.unusable;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href)
{
  process.exitCode = await Main(process.argv.slice(2));
}
