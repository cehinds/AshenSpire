// Functions that run inside the page (Playwright serialises them), so each is self-contained.

// One fact per entry, or null when the selector matches nothing.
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

// The box of each area's selector, keyed by area name; null when it matches nothing.
export function ReadAreaBoxes(areaSelectors)
{
  const boxes = {};
  Object.entries(areaSelectors).forEach(([name, selector]) =>
  {
    const element = document.querySelector(selector);
    const rect = element === null ? null : element.getBoundingClientRect();
    boxes[name] = rect === null
      ? null
      : { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
  });
  return boxes;
}

// Decodes two PNG data URLs, diffs them with the DiffRgba source, returns the diff as a PNG.
export async function DiffImages(input)
{
  const draw = async (dataUrl) =>
  {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  };
  const first = await draw(input.first);
  const second = await draw(input.second);
  if (first.width !== second.width || first.height !== second.height)
  {
    return {
      mismatch: true,
      first: [first.width, first.height],
      second: [second.width, second.height],
    };
  }
  const diffRgba = new Function(`return ${input.source}`)();
  const result = diffRgba(first.data, second.data, input.options);
  const out = document.createElement('canvas');
  out.width = first.width;
  out.height = first.height;
  out.getContext('2d').putImageData(new ImageData(result.diff, first.width, first.height), 0, 0);
  return { differing: result.differing, total: result.total, png: out.toDataURL('image/png') };
}
