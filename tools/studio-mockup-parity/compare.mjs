// Layer 1: compares the boxes and computed styles read from the mockup and from Studio.

import { Fill } from './config.mjs';

function boxProblems(entry, mockupBox, studioBox, config)
{
  return entry.compare
    .filter((key) => Math.abs(mockupBox[key] - studioBox[key]) > config.boxTolerancePx)
    .map((key) =>
    {
      return Fill(config.text.boxDiff, {
        key,
        mockup: mockupBox[key],
        studio: studioBox[key],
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
    const problems = problemsFor(entry, mockupFacts[index], studioFacts[index], config);
    if (problems.length > 0)
    {
      breaches.push({ area: entry.area, selector: entry.selector, problem: problems.join('; ') });
    }
  });
  return { checked: entries.length - absentInMockup.length, breaches, absentInMockup };
}

// Runs inside the page: one fact per entry, or null when the selector matches nothing.
export function ReadFacts(entries)
{
  return entries.map((entry) =>
  {
    const element = document.querySelector(entry.selector);
    if (element === null)
    {
      return null;
    }
    const rect = element.getBoundingClientRect();
    const computed = getComputedStyle(element);
    const styles = {};
    entry.styles.forEach((property) =>
    {
      styles[property] = computed.getPropertyValue(property);
    });
    return { box: { x: rect.x, y: rect.y, w: rect.width, h: rect.height }, styles };
  });
}
