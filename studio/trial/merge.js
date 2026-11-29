// Clean-diff trial: simulate a one-word edit in Milkdown, then write the
// result back two ways and count changed lines against the original.
//   naive:  save the editor's Markdown as is
//   merged: three-way merge (original, editor's unedited output, edited
//           output), so lines the person did not touch keep their bytes
// Run: node merge.js <folder of .md posts> [more folders]
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import MarkdownIt from "markdown-it";
import { diff3Merge } from "node-diff3";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis;
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (key in g || key.startsWith("_")) continue;
  try {
    const value = dom.window[key];
    g[key] = typeof value === "function" && key[0] === key[0].toLowerCase() ? value.bind(dom.window) : value;
  } catch {}
}
for (const key of ["Event", "CustomEvent", "EventTarget"]) g[key] = dom.window[key];
for (const key of ["addEventListener", "removeEventListener", "dispatchEvent"]) g[key] = dom.window[key].bind(dom.window);
g.window = dom.window;
g.document = dom.window.document;
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
dom.window.Range.prototype.getBoundingClientRect ??= () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
dom.window.Range.prototype.getClientRects ??= () => [];
document.elementFromPoint ??= () => null;

const { Editor, rootCtx, defaultValueCtx, editorViewCtx } = await import("@milkdown/kit/core");
const { commonmark } = await import("@milkdown/kit/preset/commonmark");
const { gfm } = await import("@milkdown/kit/preset/gfm");
const { getMarkdown } = await import("@milkdown/kit/utils");

const md = new MarkdownIt({ html: true, linkify: true, typographer: true });
const meaning = (text) => md.render(text).replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();

/** Open, read back unedited, edit the first paragraph, read back again. */
async function editOnce(text) {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, text);
    })
    .use(commonmark)
    .use(gfm)
    .create();
  const unedited = editor.action(getMarkdown());
  let edited = null;
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    let at = null;
    view.state.doc.descendants((node, pos) => {
      if (at === null && node.type.name === "paragraph" && node.content.size > 0) at = pos + node.nodeSize - 1;
      return at === null;
    });
    if (at !== null) view.dispatch(view.state.tr.insertText(" EDITED", at));
  });
  edited = editor.action(getMarkdown());
  await editor.destroy();
  return { unedited, edited };
}

/**
 * Split Markdown into blocks: runs of text between blank lines, each
 * keeping its trailing blank lines, so joining them gives the text back.
 */
const blocks = (text) => text.match(/[^\n]*(?:\n(?!\n)[^\n]*)*\n*|\n+/g).filter((part) => part !== "");

function lineMerge(original, unedited, edited) {
  const lines = [];
  for (const region of diff3Merge(original.split("\n"), unedited.split("\n"), edited.split("\n"))) {
    lines.push(...(region.ok || region.conflict.b));
  }
  return lines.join("\n");
}

/** Keep the original's bytes wherever the person changed nothing. */
function mergeBack(original, unedited, edited) {
  // Compare blocks by their text without trailing blank lines, so spacing
  // differences do not hide a match.
  const key = (list) => list.map((block) => block.replace(/\n+$/, ""));
  const a = blocks(original);
  const o = blocks(unedited);
  const b = blocks(edited);
  const byKey = (list) => new Map(key(list).map((k, i) => [k, list[i]]));
  const aMap = byKey(a);
  const bMap = byKey(b);
  const regions = diff3Merge(key(a), key(o), key(b));
  let out = "";
  for (const region of regions) {
    if (region.ok) {
      // Unchanged or changed on one side only: prefer the original's bytes.
      out += region.ok.map((k) => aMap.get(k) ?? bMap.get(k) ?? `${k}\n\n`).join("");
    } else {
      // A real edit overlaps a formatting change. Try a line merge inside
      // this region, to keep untouched lines; if that changes what the
      // region means, take the edited region as the editor wrote it.
      const aText = region.conflict.a.map((k) => aMap.get(k) ?? `${k}\n\n`).join("");
      const oText = region.conflict.o.join("\n\n");
      const bText = region.conflict.b.map((k) => bMap.get(k) ?? `${k}\n\n`).join("");
      const lineMerged = lineMerge(aText, oText, bText);
      out += meaning(lineMerged) === meaning(bText) ? lineMerged : bText;
    }
  }
  return out;
}

const changed = (a, b) => {
  const before = a.trim().split("\n");
  const after = new Set(b.trim().split("\n"));
  return before.filter((line) => !after.has(line)).length;
};

const posts = [];
for (const folder of process.argv.slice(2)) {
  for (const file of fs.readdirSync(folder).filter((f) => f.endsWith(".md")).sort()) {
    const text = fs.readFileSync(path.join(folder, file), "utf8");
    const match = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
    posts.push({ file, body: match ? text.slice(match[0].length) : text });
  }
}

const stats = { posts: 0, edited: 0, naiveOneLine: 0, mergedOneLine: 0, mergedMeaningOk: 0, naive: [], merged: [] };
for (const post of posts) {
  const { unedited, edited } = await editOnce(post.body);
  if (!edited.includes("EDITED")) continue; // no paragraph to edit
  stats.posts++;
  const merged = mergeBack(post.body, unedited, edited);
  const n = changed(post.body, edited);
  const m = changed(post.body, merged);
  stats.naive.push(n);
  stats.merged.push(m);
  if (n <= 1) stats.naiveOneLine++;
  if (m <= 1) stats.mergedOneLine++;
  if (meaning(merged) === meaning(edited) && merged.includes("EDITED")) stats.mergedMeaningOk++;
  if (m > 1) (stats.big ||= []).push(`${post.file} ${m} lines; editor keeps meaning untouched: ${meaning(unedited) === meaning(post.body)}`);
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const max = (list) => Math.max(...list);
const summary = {
  posts: stats.posts,
  naive: { oneLineOrLess: stats.naiveOneLine, medianChangedLines: median(stats.naive), maxChangedLines: max(stats.naive) },
  merged: { oneLineOrLess: stats.mergedOneLine, medianChangedLines: median(stats.merged), maxChangedLines: max(stats.merged), sameMeaningAsEditor: stats.mergedMeaningOk },
};
summary.moreThanOneLine = stats.big || [];
fs.mkdirSync("results", { recursive: true });
fs.writeFileSync("results/merge-summary.json", JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));

