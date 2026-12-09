// Turn speech results into text that fits where the cursor is.

const PARAGRAPH = /[\s,.]*\b(?:new paragraph|nowy akapit)(?![\p{L}\p{N}])[\s,.]*/iu;

/** Split at a spoken "new paragraph". */
export const spokenParts = (speech) => speech.trim().split(PARAGRAPH);

/**
 * @param {string} before the text before the cursor, in its paragraph
 * @param {string} speech
 */
export function fitted(before, speech) {
  let text = speech.trim();
  if (!text) return "";
  if (/(^|[.!?…]["'”’)]*)\s*$/.test(before)) text = text[0].toLocaleUpperCase() + text.slice(1);
  const space = before && !/[\s(["“‘]$/.test(before) && !/^[,.;:!?…)\]]/.test(text);
  return (space ? " " : "") + text;
}
