/* pixel mask of enabled templates, for the canvas cleaner */
import { coordsFromString } from '../../core/utils.js';
import templateLoader from '../../ui/templateLoader.js';

function encodeBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export default async function createTemplateMask(
  canvasId,
  topLeft,
  bottomRight,
  templateList,
  palette,
) {
  if (!topLeft || !bottomRight || !palette?.rgb) {
    throw new Error('Select valid coordinates and load a canvas palette.');
  }
  const [x, y] = coordsFromString(topLeft) || [];
  const [u, v] = coordsFromString(bottomRight) || [];
  if (![x, y, u, v].every(Number.isInteger) || x > u || y > v) {
    throw new Error('Enter a valid top-left and bottom-right coordinate.');
  }
  const width = u - x + 1;
  const height = v - y + 1;
  if (width * height > 100000) {
    throw new Error('Template cleanup is limited to 100,000 pixels per run.');
  }
  await templateLoader.loadAllMissing();
  const mask = new Uint8Array(width * height);
  const colorIndices = new Map();
  for (let i = 0; i < palette.rgb.length; i += 3) {
    const rgb = `${palette.rgb[i]},${palette.rgb[i + 1]},${palette.rgb[i + 2]}`;
    colorIndices.set(rgb, (i / 3) + 1);
  }

  for (const template of templateList) {
    if (!template.enabled || String(template.canvasId) !== String(canvasId)) {
      continue;
    }
    const image = templateLoader.getTemplateSync(template.imageId);
    if (!image) continue;
    const left = Math.max(x, template.x);
    const top = Math.max(y, template.y);
    const right = Math.min(u + 1, template.x + template.width);
    const bottom = Math.min(v + 1, template.y + template.height);
    if (left >= right || top >= bottom) continue;
    const imageData = image.getContext('2d').getImageData(
      left - template.x,
      top - template.y,
      right - left,
      bottom - top,
    );
    for (let py = top; py < bottom; py += 1) {
      for (let px = left; px < right; px += 1) {
        const target = (py - y) * width + px - x;
        if (mask[target]) continue;
        const source = ((py - top) * (right - left) + px - left) * 4;
        if (imageData.data[source + 3] <= 200) continue;
        const rgb = [
          imageData.data[source],
          imageData.data[source + 1],
          imageData.data[source + 2],
        ].join(',');
        const color = colorIndices.get(rgb);
        if (color > 1) mask[target] = color;
      }
    }
  }
  if (!mask.some((color) => color)) {
    throw new Error('No enabled template pixels overlap the selected area.');
  }
  return encodeBase64(mask);
}
