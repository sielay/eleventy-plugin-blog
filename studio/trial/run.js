// Round-trip trial: load each post's Markdown into an editor, read it
// back, and compare. Run: node run.js <folder of .md posts> [more folders]
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import MarkdownIt from "markdown-it";

// A browser-like global environment for the editors.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis;
for (const key of [
  "window", "document", "navigator", "Node", "Element", "HTMLElement", "Text", "DocumentFragment",
  "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame",
  "DOMParser", "XMLSerializer", "Range", "Selection", "KeyboardEvent", "MouseEvent", "Event",
  "CustomEvent", "InputEvent", "ClipboardEvent", "HTMLImageElement", "HTMLAnchorElement",
  "getSelection", "CSS", "ResizeObserver", "IntersectionObserver",
  "addEventListener", "removeEventListener", "dispatchEvent",
]) {
  if (dom.window[key] !== undefined && g[key] === undefined) {
    try { g[key] = typeof dom.window[key] === "function" && key[0] === key[0].toLowerCase() ? dom.window[key].bind(dom.window) : dom.window[key]; } catch {}
  }
}
// Node has its own Event classes; the editors must use the browser's.
for (const key of ["Event", "CustomEvent", "EventTarget"]) g[key] = dom.window[key];
g.window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
g.ResizeObserver ??= g.window.ResizeObserver;
dom.window.HTMLElement.prototype.scrollIntoView ??= () => {};
dom.window.Range.prototype.getBoundingClientRect ??= () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
dom.window.Range.prototype.getClientRects ??= () => [];
document.elementFromPoint ??= () => null;

const md = new MarkdownIt({ html: true, linkify: true, typographer: true });

/** Render to HTML and normalise, to compare meaning rather than bytes. */
const meaning = (text) =>
  md
    .render(text)
    .replace(/>\s+</g, "><")
    .replace(/\s+/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();

/** Raw HTML tags the author wrote by hand, which must survive. */
const htmlTags = (text) =>
  (text.replace(/```[\s\S]*?```/g, "").match(/<(iframe|img|div|figure|video|audio|table|span|br|p|a)\b[^>]*>/gi) || []).map((tag) =>
    tag.toLowerCase().replace(/\s+/g, " ")
  );

function freshRoot() {
  document.body.innerHTML = "";
  const root = document.createElement("div");
  document.body.append(root);
  return root;
}

const EDITORS = {
  async milkdown() {
    const { Editor, rootCtx, defaultValueCtx } = await import("@milkdown/kit/core");
    const { commonmark } = await import("@milkdown/kit/preset/commonmark");
    const { gfm } = await import("@milkdown/kit/preset/gfm");
    const { getMarkdown } = await import("@milkdown/kit/utils");
    return async (text) => {
      const editor = await Editor.make()
        .config((ctx) => {
          ctx.set(rootCtx, freshRoot());
          ctx.set(defaultValueCtx, text);
        })
        .use(commonmark)
        .use(gfm)
        .create();
      const out = editor.action(getMarkdown());
      await editor.destroy();
      return out;
    };
  },

  async "tiptap (official markdown)"() {
    const { Editor } = await import("@tiptap/core");
    const { default: StarterKit } = await import("@tiptap/starter-kit");
    const { Markdown } = await import("@tiptap/markdown");
    const { default: Image } = await import("@tiptap/extension-image");
    const { TableKit } = await import("@tiptap/extension-table");
    return async (text) => {
      const editor = new Editor({
        element: freshRoot(),
        extensions: [StarterKit, Image, TableKit, Markdown],
        content: text,
        contentType: "markdown",
      });
      const out = editor.getMarkdown();
      editor.destroy();
      return out;
    };
  },

  async "tiptap (tiptap-markdown)"() {
    const { Editor } = await import("@tiptap/core");
    const { default: StarterKit } = await import("@tiptap/starter-kit");
    const { Markdown } = await import("tiptap-markdown");
    const { default: Image } = await import("@tiptap/extension-image");
    const { TableKit } = await import("@tiptap/extension-table");
    return async (text) => {
      const editor = new Editor({
        element: freshRoot(),
        extensions: [StarterKit, Image, TableKit, Markdown.configure({ html: true })],
        content: text,
      });
      const out = editor.storage.markdown.getMarkdown();
      editor.destroy();
      return out;
    };
  },

  async "toast ui"() {
    const { default: Editor } = await import("@toast-ui/editor");
    return async (text) => {
      const editor = new Editor({ el: freshRoot(), initialValue: text, initialEditType: "wysiwyg", usageStatistics: false });
      const out = editor.getMarkdown();
      editor.destroy();
      return out;
    };
  },
};

function readCorpus(folders) {
  const posts = [];
  for (const folder of folders) {
    for (const file of fs.readdirSync(folder).filter((f) => f.endsWith(".md")).sort()) {
      const text = fs.readFileSync(path.join(folder, file), "utf8");
      const match = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
      posts.push({ file, body: match ? text.slice(match[0].length) : text });
    }
  }
  return posts;
}

const changedLines = (a, b) => {
  const x = a.split("\n");
  const y = new Set(b.split("\n"));
  return x.filter((line) => !y.has(line)).length;
};

const folders = process.argv.slice(2);
const only = process.env.EDITOR;
const corpus = readCorpus(folders);
const results = {};
fs.mkdirSync("results", { recursive: true });

for (const [name, load] of Object.entries(EDITORS)) {
  if (only && name !== only) continue;
  const row = { posts: corpus.length, crashed: 0, exact: 0, exactTrim: 0, sameMeaning: 0, htmlKept: 0, htmlPosts: 0, changedLines: [], failures: [] };
  let roundTrip;
  try {
    roundTrip = await load();
  } catch (error) {
    results[name] = { error: `could not load: ${error.message}` };
    console.log(`${name}: could not load: ${error.message}`);
    continue;
  }
  for (const post of corpus) {
    let out;
    try {
      out = await roundTrip(post.body);
    } catch (error) {
      row.crashed++;
      row.failures.push({ file: post.file, why: `crash: ${String(error.message).slice(0, 120)}` });
      continue;
    }
    if (out === post.body) row.exact++;
    if (out.trim() === post.body.trim()) row.exactTrim++;
    const sameMeaning = meaning(out) === meaning(post.body);
    if (sameMeaning) row.sameMeaning++;
    else row.failures.push({ file: post.file, why: "renders differently" });
    const tags = htmlTags(post.body);
    if (tags.length) {
      row.htmlPosts++;
      const kept = htmlTags(out);
      if (tags.every((tag) => kept.includes(tag))) row.htmlKept++;
      else row.failures.push({ file: post.file, why: "raw HTML lost or changed" });
    }
    row.changedLines.push(changedLines(post.body.trim(), out.trim()));
    fs.mkdirSync(path.join("results", name), { recursive: true });
    fs.writeFileSync(path.join("results", name, post.file), out);
  }
  const sorted = [...row.changedLines].sort((a, b) => a - b);
  row.medianChangedLines = sorted[Math.floor(sorted.length / 2)] ?? null;
  delete row.changedLines;
  results[name] = row;
  console.log(
    `${name}: exact ${row.exactTrim}/${row.posts}, same meaning ${row.sameMeaning}/${row.posts}, ` +
      `raw HTML kept ${row.htmlKept}/${row.htmlPosts}, crashed ${row.crashed}, median changed lines ${row.medianChangedLines}`
  );
}

fs.writeFileSync("results/summary.json", JSON.stringify(results, null, 2));
