// Layer 1: compares the boxes and computed styles read from the mockup and from Studio.

import { Fill } from './config.mjs';

const BOX_DIGITS = 2;

function boxProblems(entry, mockupBox, studioBox, config)
{
  return entry.compare
    .filter((key) => Math.abs(mockupBox[key] - studioBox[key]) > config.boxTolerancePx)
    .map((key) =>
    {
      return Fill(config.text.boxDiff, {
        key,
        mockup: Number(mockupBox[key].toFixed(BOX_DIGITS)),
        studio: Number(studioBox[key].toFixed(BOX_DIGITS)),
      });
    });
}

function styleProblems(entry, mockupStyles, studioStyles, config)
{
  return entry.styles
    .filter((property) => mockupStyles[property] !== studioStyles[property])
    .map((property) =>
    {
      return Fill(config.text.styleDiff, {
        property,
        mockup: mockupStyles[property],
        studio: studioStyles[property],
      });
    });
}

function problemsFor(entry, mockupFact, studioFact, config)
{
  if (studioFact === null)
  {
    return [config.text.absentInStudio];
  }
  return [
    ...boxProblems(entry, mockupFact.box, studioFact.box, config),
    ...styleProblems(entry, mockupFact.styles, studioFact.styles, config),
  ];
}

// Facts are index-aligned with entries; a null fact means the selector matched nothing.
export function CompareFacts(entries, mockupFacts, studioFacts, config)
{
  const breaches = [];
  const absentInMockup = [];
  entries.forEach((entry, index) =>
  {
    if (mockupFacts[index] === null)
    {
      absentInMockup.push(entry.selector);
      return;
    }
    if (entry.dataDriven)
    {
      return;
    }
    const problems = problemsFor(entry, mockupFacts[index], studioFacts[index], config);
    if (problems.length > 0)
    {
      breaches.push({ area: entry.area, selector: entry.selector, problem: problems.join('; ') });
    }
  });
  return { checked: entries.length - absentInMockup.length, breaches, absentInMockup };
}
