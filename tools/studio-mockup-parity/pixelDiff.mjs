// Pixel maths for layer 2. DiffRgba is self-contained: its source also runs inside the browser.

const PERCENT = 100;

// Compares two same-size RGBA buffers; a pixel differs when any channel differs by more than
// the threshold. Returns the count and an RGBA buffer that marks the differing pixels.
export function DiffRgba(first, second, options)
{
  const channels = 4;
  const total = first.length / channels;
  const diff = new Uint8ClampedArray(first.length);
  let differing = 0;
  for (let pixel = 0; pixel < total; pixel += 1)
  {
    const start = pixel * channels;
    let changed = false;
    for (let channel = 0; channel < channels; channel += 1)
    {
      const gap = Math.abs(first[start + channel] - second[start + channel]);
      changed = changed || gap > options.threshold;
    }
    const colour = changed ? options.differing : options.matching;
    for (let channel = 0; channel < channels - 1; channel += 1)
    {
      diff[start + channel] = changed
        ? colour[channel]
        : Math.round(first[start + channel] * options.matchingScale);
    }
    diff[start + channels - 1] = colour[channels - 1];
    differing += changed ? 1 : 0;
  }
  return { differing, total, diff };
}

export function PercentDiffering(differing, total)
{
  return total === 0 ? 0 : (differing / total) * PERCENT;
}

export function IsBreach(percent, budgetPercent)
{
  return percent > budgetPercent;
}

export function DiffOptions(config)
{
  return {
    threshold: config.pixelChannelThreshold,
    differing: config.diffColours.differing,
    matching: config.diffColours.matching,
    matchingScale: config.diffColours.matchingScale,
  };
}
