const { diff3Merge } = require("node-diff3");
const MarkdownIt = require("markdown-it");

/**
 * Merge an edit back into the original Markdown.
 *
 * A visual editor rewrites formatting it did not need to touch: list
 * markers, spacing, escaping. To keep a file's diff to what the person
 * changed, merge three versions:
 *
 *   original  the file on disk
 *   baseline  the editor's output right after loading, with no edit
 *   edited    the editor's output after the edit
 *
 * Changes between baseline and edited are the person's. Everything else
 * keeps the original's bytes. See docs/EDITOR-TRIAL.md for the numbers.
 */

const md = new MarkdownIt({ html: true, linkify: true, typographer: true });

/** What the Markdown means: its rendered HTML, with spacing normalised. */
function meaning(text) {
  return md
    .render(text)
    .replace(/>\s+</g, "><")
    .replace(/\s+/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

/**
 * Split Markdown into blocks: runs of text between blank lines, each
 * keeping its trailing blank lines, so joining them gives the text back.
 */
function blocks(text) {
  return (text.match(/[^\n]*(?:\n(?!\n)[^\n]*)*\n*|\n+/g) || []).filter((part) => part !== "");
}

const keyOf = (block) => block.replace(/\n+$/, "");

function lineMerge(original, baseline, edited) {
  const lines = [];
  for (const region of diff3Merge(original.split("\n"), baseline.split("\n"), edited.split("\n"))) {
    lines.push(...(region.ok || region.conflict.b));
  }
  return lines.join("\n");
}

/**
 * @param {string} original file body on disk
 * @param {string} baseline editor output before the edit
 * @param {string} edited editor output after the edit
 * @returns {string} the new body
 */
function mergeEdit(original, baseline, edited) {
  if (edited === baseline) return original;
  // Editors drop blank lines at the start and end. Keep the original's.
  const lead = original.match(/^(?:[ \t]*\r?\n)*/)[0];
  const trail = original.slice(lead.length).match(/(?:\r?\n[ \t]*)*$/)[0];
  const merged = mergeBlocks(original.slice(lead.length, original.length - trail.length), baseline.trim(), edited.trim());
  return `${lead}${merged.replace(/^(?:[ \t]*\r?\n)+|(?:\r?\n[ \t]*)+$/g, "")}${trail}`;
}

function mergeBlocks(original, baseline, edited) {
  const a = blocks(original);
  const o = blocks(baseline);
  const b = blocks(edited);
  const aMap = new Map(a.map((block) => [keyOf(block), block]));
  const bMap = new Map(b.map((block) => [keyOf(block), block]));
  const text = (keys, ...maps) =>
    keys.map((key) => maps.map((map) => map.get(key)).find((v) => v !== undefined) ?? `${key}\n\n`).join("");

  let out = "";
  for (const region of diff3Merge(a.map(keyOf), o.map(keyOf), b.map(keyOf))) {
    if (region.ok) {
      // Changed on one side at most: prefer the original's bytes.
      out += text(region.ok, aMap, bMap);
      continue;
    }
    // An edit overlaps a formatting change. Merge line by line inside the
    // region; if that changes what the region means, use the edit as the
    // editor wrote it.
    const aText = text(region.conflict.a, aMap);
    const oText = region.conflict.o.join("\n\n");
    const bText = text(region.conflict.b, bMap);
    // Blank lines between blocks are separators, not content: merge the
    // lines without them, then keep the edited region's separator.
    const strip = (t) => t.replace(/\n+$/, "");
    const separator = bText.slice(strip(bText).length);
    const merged = lineMerge(strip(aText), strip(oText), strip(bText)) + separator;
    out += meaning(merged) === meaning(bText) ? merged : bText;
  }

  // Last guard: the whole result must mean what the editor shows.
  if (meaning(out) !== meaning(edited)) return edited;
  return out;
}

module.exports = { mergeEdit, meaning, blocks };
