// The formatting toolbar and link box for the visual editor.
import { editorViewCtx } from "@milkdown/kit/core";
import {
  createCodeBlockCommand,
  insertHrCommand,
  liftListItemCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  wrapInBlockquoteCommand,
  wrapInBulletListCommand,
  wrapInHeadingCommand,
  wrapInOrderedListCommand,
} from "@milkdown/kit/preset/commonmark";
import { toggleStrikethroughCommand } from "@milkdown/kit/preset/gfm";
import { redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import { lift } from "@milkdown/kit/prose/commands";
import { callCommand } from "@milkdown/kit/utils";

const $ = (id) => document.getElementById(id);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const mod = isMac ? "⌘" : "Ctrl+";

// Each button: what it shows, its name, its shortcut, and what it does.
const BUTTONS = [
  { id: "strong", label: "B", name: "Bold", keys: `${mod}B`, mark: "strong", run: () => callCommand(toggleStrongCommand.key) },
  { id: "emphasis", label: "I", name: "Italic", keys: `${mod}I`, mark: "emphasis", run: () => callCommand(toggleEmphasisCommand.key) },
  { id: "strike", label: "S", name: "Strikethrough", keys: `${mod}Alt+X`, mark: "strike_through", run: () => callCommand(toggleStrikethroughCommand.key) },
  { id: "code", label: "</>", name: "Inline code", keys: `${mod}E`, mark: "inlineCode", run: () => callCommand(toggleInlineCodeCommand.key) },
  { id: "link", label: "Link", name: "Link", keys: `${mod}K`, mark: "link", run: null },
  { sep: true },
  { id: "bullet", label: "• List", name: "Bulleted list", node: "bullet_list", run: () => toggleList("bullet_list") },
  { id: "ordered", label: "1. List", name: "Numbered list", node: "ordered_list", run: () => toggleList("ordered_list") },
  { id: "quote", label: "Quote", name: "Quote", node: "blockquote", run: () => toggleQuote() },
  { id: "codeblock", label: "{ }", name: "Code block", node: "code_block", run: () => toggleCodeBlock() },
  { id: "hr", label: "―", name: "Divider", run: () => callCommand(insertHrCommand.key) },
  { id: "image", label: "Image", name: "Add an image", run: null },
  { sep: true },
  { id: "undo", label: "Undo", name: "Undo", keys: `${mod}Z`, run: () => callCommand(undoCommand.key) },
  { id: "redo", label: "Redo", name: "Redo", keys: isMac ? "⌘⇧Z" : "Ctrl+Y", run: () => callCommand(redoCommand.key) },
];

/** Run a ProseMirror command against the editor's view. */
const prose = (command) => (ctx) => {
  const view = ctx.get(editorViewCtx);
  return command(view.state, view.dispatch, view);
};

/** Nearest ancestor of the selection with one of these node names. */
function ancestor($pos, names) {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (names.includes(node.type.name)) return { node, depth, pos: $pos.before(depth) };
  }
  return null;
}

function toggleList(name) {
  return (ctx) => {
    const view = ctx.get(editorViewCtx);
    const list = ancestor(view.state.selection.$from, ["bullet_list", "ordered_list"]);
    if (!list) return callCommand(name === "bullet_list" ? wrapInBulletListCommand.key : wrapInOrderedListCommand.key)(ctx);
    if (list.node.type.name === name) return callCommand(liftListItemCommand.key)(ctx);
    // Switch between bulleted and numbered without rebuilding the list.
    view.dispatch(view.state.tr.setNodeMarkup(list.pos, view.state.schema.nodes[name]));
    return true;
  };
}

function toggleQuote() {
  return (ctx) => {
    const view = ctx.get(editorViewCtx);
    if (ancestor(view.state.selection.$from, ["blockquote"])) return prose(lift)(ctx);
    return callCommand(wrapInBlockquoteCommand.key)(ctx);
  };
}

function toggleCodeBlock() {
  return (ctx) => {
    const view = ctx.get(editorViewCtx);
    if (view.state.selection.$from.parent.type.name === "code_block") return callCommand(turnIntoTextCommand.key)(ctx);
    return callCommand(createCodeBlockCommand.key)(ctx);
  };
}

/** The run of text around `pos` that carries one link, or null. */
function linkRange(state, pos) {
  const type = state.schema.marks.link;
  const $pos = state.doc.resolve(pos);
  const start = $pos.start();
  const runs = [];
  $pos.parent.forEach((child, offset) => {
    const from = start + offset;
    const to = from + child.nodeSize;
    const mark = type.isInSet(child.marks);
    const last = runs[runs.length - 1];
    if (mark && last && last.mark.eq(mark) && last.to === from) last.to = to;
    else if (mark) runs.push({ mark, from, to });
  });
  return runs.find((run) => run.from <= pos && pos <= run.to) || null;
}

/** What the toolbar should show for the current selection. */
function selectionState(state) {
  const { $from, from, to, empty } = state.selection;
  const hasMark = (name) => {
    const type = state.schema.marks[name];
    if (!type) return false;
    return empty ? Boolean(type.isInSet(state.storedMarks || $from.marks())) : state.doc.rangeHasMark(from, to, type);
  };
  const list = ancestor($from, ["bullet_list", "ordered_list"]);
  const active = {
    strong: hasMark("strong"),
    emphasis: hasMark("emphasis"),
    strike: hasMark("strike_through"),
    code: hasMark("inlineCode"),
    link: hasMark("link"),
    bullet: list?.node.type.name === "bullet_list",
    ordered: list?.node.type.name === "ordered_list",
    quote: Boolean(ancestor($from, ["blockquote"])),
    codeblock: $from.parent.type.name === "code_block",
  };
  const parent = $from.parent;
  const block = parent.type.name === "heading" ? String(parent.attrs.level) : parent.type.name === "paragraph" ? "p" : "";
  return { active, block };
}

/**
 * Build the toolbar.
 * @param {() => import("@milkdown/kit/core").Editor | null} getEditor
 * @param {(files: FileList, schema: object) => Promise<object[]>} uploadImages
 */
export function createToolbar(getEditor, uploadImages) {
  const bar = $("toolbar");
  const buttons = {};

  const block = document.createElement("select");
  block.id = "tb-block";
  block.setAttribute("aria-label", "Text style");
  block.title = "Text style";
  for (const [value, text] of [["p", "Paragraph"], ["1", "Heading 1"], ["2", "Heading 2"], ["3", "Heading 3"], ["4", "Heading 4"], ["5", "Heading 5"], ["6", "Heading 6"], ["", "—"]]) {
    const option = new Option(text, value);
    if (value === "") option.disabled = true;
    block.append(option);
  }
  bar.append(block);

  for (const spec of BUTTONS) {
    if (spec.sep) {
      const sep = document.createElement("span");
      sep.className = "sep";
      sep.setAttribute("aria-hidden", "true");
      bar.append(sep);
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = `tb tb-${spec.id}`;
    button.textContent = spec.label;
    button.title = spec.keys ? `${spec.name} (${spec.keys})` : spec.name;
    button.setAttribute("aria-label", spec.name);
    if (spec.mark || spec.node) button.setAttribute("aria-pressed", "false");
    // Keep the editor's selection when the button is pressed.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      if (spec.id === "link") return openLinkBox();
      if (spec.id === "image") return $("tb-file").click();
      run(spec.run());
    });
    buttons[spec.id] = button;
    bar.append(button);
  }

  const file = document.createElement("input");
  file.type = "file";
  file.id = "tb-file";
  file.accept = "image/*";
  file.multiple = true;
  file.hidden = true;
  file.addEventListener("change", async () => {
    const editor = getEditor();
    if (!editor || !file.files.length) return;
    const schema = editor.action((ctx) => ctx.get(editorViewCtx).state.schema);
    const nodes = await uploadImages(file.files, schema);
    file.value = "";
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      let tr = view.state.tr;
      for (const node of nodes) tr = tr.replaceSelectionWith(node, false);
      view.dispatch(tr.scrollIntoView());
      view.focus();
    });
  });
  bar.append(file);

  function run(action) {
    const editor = getEditor();
    if (!editor) return;
    editor.action(action);
    editor.action((ctx) => ctx.get(editorViewCtx).focus());
    refresh();
  }

  block.addEventListener("change", () => {
    const value = block.value;
    run(value === "p" ? callCommand(turnIntoTextCommand.key) : callCommand(wrapInHeadingCommand.key, Number(value)));
  });

  function refresh() {
    const editor = getEditor();
    if (!editor) return;
    const { active, block: current } = editor.action((ctx) => selectionState(ctx.get(editorViewCtx).state));
    for (const [id, on] of Object.entries(active)) buttons[id]?.setAttribute("aria-pressed", String(on));
    block.value = current;
  }

  // ---- Link box -------------------------------------------------------

  const dialog = $("link-box");
  const urlInput = $("link-url");
  const textInput = $("link-text");
  let target = null; // { from, to } in the document, or null for the cursor

  function openLinkBox() {
    const editor = getEditor();
    if (!editor) return;
    editor.action((ctx) => {
      const { state } = ctx.get(editorViewCtx);
      const { from, to, empty } = state.selection;
      const range = linkRange(state, from);
      if (empty && range) target = { from: range.from, to: range.to };
      else target = { from, to };
      const mark = range?.mark || (!empty && state.doc.rangeHasMark(from, to, state.schema.marks.link) ? linkRange(state, to)?.mark : null);
      urlInput.value = mark?.attrs.href || "";
      textInput.value = state.doc.textBetween(target.from, target.to, " ");
      $("link-remove").hidden = !mark;
    });
    dialog.showModal();
    urlInput.focus();
    urlInput.select();
  }

  function applyLink(href) {
    const editor = getEditor();
    if (!editor || !target) return;
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const type = view.state.schema.marks.link;
      let { from, to } = target;
      let tr = view.state.tr;
      const text = textInput.value;
      const current = view.state.doc.textBetween(from, to, " ");
      if (href && (from === to || (text && text !== current))) {
        const words = text || href;
        tr = tr.insertText(words, from, to);
        to = from + words.length;
      }
      tr = tr.removeMark(from, to, type);
      if (href) tr = tr.addMark(from, to, type.create({ href }));
      view.dispatch(tr.scrollIntoView());
      view.focus();
    });
    target = null;
    refresh();
  }

  $("link-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const href = urlInput.value.trim();
    dialog.close();
    applyLink(href);
  });
  $("link-remove").addEventListener("click", () => {
    dialog.close();
    applyLink("");
  });
  $("link-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    getEditor()?.action((ctx) => ctx.get(editorViewCtx).focus());
  });

  // Ctrl+K or ⌘K opens the link box while typing in the editor.
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && $("editor").contains(document.activeElement)) {
      event.preventDefault();
      openLinkBox();
    }
  });

  return {
    refresh,
    show(visible) {
      bar.hidden = !visible;
    },
  };
}

export { linkRange, selectionState };
