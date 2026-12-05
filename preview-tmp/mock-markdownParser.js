/* Minimal preview-only stub for MarkdownParser when MString.js is absent */
export function parseText(text) {
  return [[['t', String(text || '')]]];
}

export function parseParagraph(text) {
  return [[['t', String(text || '')]]];
}

export default {
  parseText,
  parseParagraph,
};
