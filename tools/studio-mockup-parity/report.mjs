// Formats the parity result as report.md and report.json, and picks the exit code.

import { Fill } from './config.mjs';

const PERCENT_DIGITS = 3;

function formatPercent(percent)
{
  return Number(percent.toFixed(PERCENT_DIGITS));
}

function layer1Lines(layer1, text)
{
  const lines = [
    text.layer1Title,
    '',
    Fill(text.layer1Summary, { checked: layer1.checked, breaches: layer1.breaches.length }),
    '',
  ];
  if (layer1.breaches.length === 0)
  {
    return [...lines, text.noBreaches, ''];
  }
  const rows = layer1.breaches.map((breach) => Fill(text.layer1Row, breach));
  return [...lines, text.layer1Header, '|---|---|---|', ...rows, ''];
}

function layer2Row(area, text)
{
  const result = area.breach ? text.resultBreach : text.resultOk;
  const detail = area.note === undefined ? '' : ` (${area.note})`;
  return Fill(text.layer2Row, {
    area: area.area,
    differing: area.differing,
    total: area.total,
    percent: formatPercent(area.percent),
    budget: area.budget,
    result: result + detail,
  });
}

function layer2Lines(layer2, text)
{
  const rows = layer2.map((area) => layer2Row(area, text));
  return [text.layer2Title, '', text.layer2Header, '|---|---|---|---|---|', ...rows, ''];
}

export function CountBreaches(result)
{
  return {
    layer1: result.layer1.breaches.length,
    layer2: result.layer2.filter((area) => area.breach).length,
  };
}

export function Verdict(result, text)
{
  const counts = CountBreaches(result);
  return counts.layer1 + counts.layer2 === 0 ? text.verdictPass : text.verdictFail;
}

export function ExitCodeFor(result, exitCodes)
{
  const counts = CountBreaches(result);
  return counts.layer1 + counts.layer2 === 0 ? exitCodes.ok : exitCodes.breach;
}

export function BuildMarkdown(result, text)
{
  const header = Fill(text.reportRun, {
    mockup: result.mockupUrl,
    studio: result.studioUrl,
    areas: result.areas.join(', '),
    verdict: Verdict(result, text),
  });
  return [
    text.reportTitle,
    '',
    header,
    '',
    ...layer1Lines(result.layer1, text),
    ...layer2Lines(result.layer2, text),
  ].join('\n');
}

export function BuildSummary(result, reportPath, text)
{
  const counts = CountBreaches(result);
  return Fill(text.summary, {
    verdict: Verdict(result, text),
    layer1: counts.layer1,
    layer2: counts.layer2,
    path: reportPath,
  });
}
