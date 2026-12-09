// The studio page. Bundled with Milkdown into studio-dist/app.js.
import { Editor, rootCtx, defaultValueCtx, editorViewCtx, editorViewOptionsCtx } from "@milkdown/kit/core";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import { history } from "@milkdown/kit/plugin/history";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { splitBlock } from "@milkdown/kit/prose/commands";
import { upload, uploadConfig } from "@milkdown/kit/plugin/upload";
import { getMarkdown, replaceAll } from "@milkdown/kit/utils";
import { createToolbar } from "./toolbar.js";
import { createClaudePanel } from "./claude.js";
import { createDictation } from "./dictation.js";
import { fitted, spokenParts } from "./dictation-text.js";

const token = document.querySelector('meta[name="studio-token"]').content;
const $ = (id) => document.getElementById(id);

const state = {
  site: null,
  posts: [],
  tags: [],
  current: null, // { file, hash, body, url }
  editor: null,
  baseline: "",
  mode: "visual", // or "source"
  bodyDirty: false,
  fieldsDirty: false,
  loading: false,
};

async function api(method, url, body, signal) {
  // Absolute, because <base> points at the preview site for images.
  const response = await fetch(new URL(url, location.origin), {
    method,
    headers: { "X-Studio-Token": token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function status(text) {
  $("status").textContent = text;
}

const dirty = () => state.bodyDirty || state.fieldsDirty;

function updateButtons() {
  const open = Boolean(state.current);
  $("save").disabled = !open || !dirty();
  $("publish").disabled = !open || !$("f-draft").checked;
  $("toggle-source").disabled = !open;
  $("toggle-source").setAttribute("aria-pressed", String(state.mode === "source"));
  $("dictate").disabled = !open;
  $("toggle-claude").disabled = !open;
  $("toggle-preview").disabled = !open || !state.site?.previewUrl;
  status(open ? (dirty() ? "Unsaved changes" : "Saved") : "");
}

// ---- Post list ------------------------------------------------------

function renderList() {
  const query = $("search").value.trim().toLowerCase();
  const list = $("post-list");
  list.replaceChildren();
  const posts = [...state.posts]
    .filter((post) => !query || post.title.toLowerCase().includes(query) || post.file.toLowerCase().includes(query))
    .sort((a, b) => Number(b.draft) - Number(a.draft) || String(b.date).localeCompare(String(a.date)));
  for (const post of posts) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-current", String(state.current?.file === post.file));
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = post.title || "(no title)";
    if (post.draft) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "draft";
      title.append(badge);
    }
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = post.date || "no date";
    button.append(title, meta);
    button.addEventListener("click", () => openPost(post.file));
    item.append(button);
    list.append(item);
  }
}

async function loadPosts() {
  const data = await api("GET", "/api/posts");
  state.posts = data.posts;
  state.tags = data.tags;
  $("tag-options").replaceChildren(
    ...data.tags.map((tag) => Object.assign(document.createElement("option"), { value: tag }))
  );
  renderList();
}

// ---- Editor ---------------------------------------------------------

async function uploadImages(files, schema) {
  const nodes = [];
  for (const file of Array.from(files)) {
    if (!file.type.startsWith("image/")) continue;
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    try {
      const { url } = await api("POST", "/api/upload", { name: file.name, type: file.type, data });
      nodes.push(schema.nodes.image.createAndFill({ src: url, alt: file.name.replace(/\.[^.]+$/, "") }));
    } catch (error) {
      status(error.message);
    }
  }
  return nodes;
}

async function mountEditor(markdown) {
  if (state.editor) {
    const old = state.editor;
    state.editor = null;
    await old.destroy();
  }
  const root = $("editor");
  root.replaceChildren();
  state.loading = true;
  state.editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, markdown);
      ctx.update(editorViewOptionsCtx, (prev) => ({ ...prev, attributes: { spellcheck: "true", "aria-label": "Post" } }));
      ctx.get(listenerCtx).markdownUpdated((_ctx, next) => {
        if (state.loading) return;
        state.bodyDirty = next !== state.baseline;
        updateButtons();
      });
      ctx.get(listenerCtx).selectionUpdated(() => toolbar.refresh());
      ctx.get(listenerCtx).updated(() => toolbar.refresh());
      ctx.update(uploadConfig.key, (prev) => ({ ...prev, uploader: (files, schema) => uploadImages(files, schema) }));
    })
    .use(commonmark)
    .use(gfm)
    .use(history)
    .use(listener)
    .use(upload)
    .create();
  state.baseline = state.editor.action(getMarkdown());
  state.loading = false;
  toolbar.refresh();
}

const editorMarkdown = () => state.editor.action(getMarkdown());

const toolbar = createToolbar(() => state.editor, uploadImages);

function showMode() {
  toolbar.show(state.mode === "visual");
  $("editor").hidden = state.mode !== "visual";
  $("source").hidden = state.mode !== "source";
}

// ---- Form -----------------------------------------------------------

function fillForm(post) {
  $("f-title").value = post.title;
  $("f-date").value = /^\d{4}-\d{2}-\d{2}/.test(post.date) ? post.date.slice(0, 10) : "";
  $("f-description").value = post.description;
  $("f-tags").value = post.tags.join(", ");
  $("f-draft").checked = post.draft;
  $("f-file").textContent = post.file;
  $("f-url").textContent = post.url || "";
  $("f-url").href = post.url && state.site.previewUrl ? state.site.previewUrl + post.url : "#";
}

const formFields = () => ({
  title: $("f-title").value,
  date: $("f-date").value,
  description: $("f-description").value,
  tags: $("f-tags").value.split(",").map((tag) => tag.trim()).filter(Boolean),
  draft: $("f-draft").checked,
});

for (const id of ["f-title", "f-date", "f-description", "f-tags", "f-draft"]) {
  $(id).addEventListener("input", () => {
    state.fieldsDirty = true;
    updateButtons();
  });
}

// ---- Open and save --------------------------------------------------

function showNotice(text) {
  $("notice").textContent = text || "";
  $("notice").hidden = !text;
}

async function openPost(file) {
  if (dirty() && !confirm("Discard unsaved changes?")) return;
  dictation.reset();
  try {
    const post = await api("GET", `/api/post?file=${encodeURIComponent(file)}`);
    state.current = post;
    state.bodyDirty = false;
    state.fieldsDirty = false;
    $("empty").hidden = true;
    $("details").hidden = false;
    claudePanel.reset();
    fillForm(post);
    showNotice("");
    $("source").value = post.body;
    // Relative images in the post resolve against the real site.
    document.querySelector("base").href = post.url && state.site.previewUrl ? `${state.site.previewUrl}${post.url}` : "/";
    await mountEditor(post.body);
    const { safe } = await api("POST", "/api/check", { file, baseline: state.baseline });
    state.mode = safe ? "visual" : "source";
    if (!safe) {
      showNotice("This post has Markdown the visual editor would change, such as unusual list indentation. It opens in Source view, so it stays exactly as written.");
    }
    showMode();
    renderList();
    refreshPreview();
    updateButtons();
  } catch (error) {
    status(error.message);
  }
}

async function save() {
  if (!state.current || !dirty()) return;
  const body = { file: state.current.file, hash: state.current.hash };
  if (state.mode === "source") {
    if (state.bodyDirty) body.source = $("source").value;
  } else if (state.bodyDirty) {
    body.baseline = state.baseline;
    body.edited = editorMarkdown();
  }
  if (state.fieldsDirty) body.fields = formFields();
  status("Saving…");
  try {
    const saved = await api("POST", "/api/save", body);
    state.current = { ...state.current, ...saved };
    state.bodyDirty = false;
    state.fieldsDirty = false;
    // The editor's current output becomes the new baseline.
    if (state.mode === "visual") state.baseline = editorMarkdown();
    $("source").value = saved.body;
    await loadPosts();
    updateButtons();
    status(saved.changed ? "Saved" : "No changes to save");
    setTimeout(refreshPreview, 800);
  } catch (error) {
    status(error.message);
  }
}

async function toggleSource() {
  if (!state.current) return;
  if (state.mode === "visual") {
    $("source").value = state.bodyDirty ? editorMarkdown() : state.current.body;
    if (state.bodyDirty) {
      // Save the visual edit first, so Source shows the file as it is.
      await save();
      $("source").value = state.current.body;
    }
    state.mode = "source";
  } else {
    if (state.bodyDirty) await save();
    await mountEditor(state.current.body);
    const { safe } = await api("POST", "/api/check", { file: state.current.file, baseline: state.baseline });
    if (!safe) {
      showNotice("The visual editor would change this post's Markdown, so it stays in Source view.");
      updateButtons();
      return;
    }
    showNotice("");
    state.mode = "visual";
  }
  showMode();
  updateButtons();
}

$("source").addEventListener("input", () => {
  state.bodyDirty = $("source").value !== state.current.body;
  updateButtons();
});

async function publish() {
  $("f-draft").checked = false;
  $("f-date").value = new Date().toISOString().slice(0, 10);
  state.fieldsDirty = true;
  await save();
}

async function newPost() {
  if (dirty() && !confirm("Discard unsaved changes?")) return;
  const title = prompt("Title of the new post");
  if (!title) return;
  try {
    const { file } = await api("POST", "/api/new", { title });
    state.bodyDirty = false;
    state.fieldsDirty = false;
    await loadPosts();
    await openPost(file);
  } catch (error) {
    status(error.message);
  }
}

// ---- Claude ---------------------------------------------------------

const claudePanel = createClaudePanel({
  api,
  read() {
    if (!state.current || !state.editor) return null;
    const { title, description, tags } = formFields();
    const body = state.mode === "source" ? $("source").value : editorMarkdown();
    return { file: state.current.file, title, description, body, tags, blogTags: state.tags };
  },
  // Corrections land as unsaved edits, the same as typing them.
  write(field, text) {
    if (field !== "body") {
      $(`f-${field}`).value = text;
      state.fieldsDirty = true;
    } else if (state.mode === "source") {
      $("source").value = text;
      state.bodyDirty = text !== state.current.body;
    } else {
      state.editor.action(replaceAll(text));
      state.bodyDirty = editorMarkdown() !== state.baseline;
    }
    updateButtons();
  },
});

// ---- Dictation ------------------------------------------------------

function dictateVisual(speech) {
  const view = state.editor.ctx.get(editorViewCtx);
  spokenParts(speech).forEach((part, i) => {
    if (i > 0) splitBlock(view.state, view.dispatch);
    const { $from } = view.state.selection;
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, " ");
    const text = fitted(before, part);
    if (text) view.dispatch(view.state.tr.insertText(text).scrollIntoView());
  });
  state.bodyDirty = editorMarkdown() !== state.baseline;
}

function dictateSource(speech) {
  const source = $("source");
  spokenParts(speech).forEach((part, i) => {
    if (i > 0) source.setRangeText("\n\n", source.selectionStart, source.selectionEnd, "end");
    const before = source.value.slice(0, source.selectionStart).split("\n").pop();
    source.setRangeText(fitted(before, part), source.selectionStart, source.selectionEnd, "end");
  });
  state.bodyDirty = source.value !== state.current.body;
}

const dictation = createDictation({
  insert(speech) {
    if (!state.current || !state.editor || state.loading) return;
    if (state.mode === "source") dictateSource(speech);
    else dictateVisual(speech);
    updateButtons();
  },
  tidy: () => claudePanel.tidy(),
});

// ---- Preview --------------------------------------------------------

function refreshPreview() {
  const frame = $("preview-frame");
  if ($("preview").hidden || !state.current?.url || !state.site.previewUrl) return;
  frame.src = `${state.site.previewUrl}${state.current.url}?t=${Date.now()}`;
}

function togglePreview() {
  const shown = $("preview").hidden;
  $("preview").hidden = !shown;
  document.querySelector(".layout").classList.toggle("with-preview", shown);
  $("toggle-preview").setAttribute("aria-pressed", String(shown));
  refreshPreview();
}

// ---- Start ----------------------------------------------------------

$("save").addEventListener("click", save);
$("publish").addEventListener("click", publish);
$("new-post").addEventListener("click", newPost);
$("toggle-source").addEventListener("click", toggleSource);
$("toggle-preview").addEventListener("click", togglePreview);
$("search").addEventListener("input", renderList);
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "s") {
    event.preventDefault();
    save();
  }
});
window.addEventListener("beforeunload", (event) => {
  if (dirty()) event.preventDefault();
});

state.site = await api("GET", "/api/site");
$("site-name").textContent = state.site.name;
await loadPosts();
updateButtons();
