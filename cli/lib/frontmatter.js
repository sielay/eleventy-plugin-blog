const fs = require("fs");
const YAML = require("yaml");
const jsYaml = require("js-yaml");

const FENCE = /^---\r?\n([\s\S]*?)\r?\n?---\r?\n?/;

/**
 * Read a post.
 *
 * - `data` comes from js-yaml, the lenient reader Eleventy uses, so the
 *   CLI sees the same values as the build.
 * - `doc` is a `yaml` document for edits. It keeps comments, order, and
 *   quoting, so an edit changes only the keys it touches.
 * - The front matter is rewritten only after `touch(post)`. Otherwise it
 *   keeps its bytes, even when it is not strict YAML.
 */
function readPost(file) {
  const text = fs.readFileSync(file, "utf8");
  const match = text.match(FENCE);
  const yamlText = match ? match[1] : "";
  const doc = YAML.parseDocument(yamlText);
  let data = {};
  try {
    data = jsYaml.load(yamlText) || {};
  } catch {
    data = doc.errors.length ? {} : doc.toJS() || {};
  }
  return {
    file,
    text,
    hasFrontMatter: Boolean(match),
    frontMatterRaw: match ? match[0] : "",
    frontMatterChanged: false,
    doc,
    data,
    body: match ? text.slice(match[0].length) : text,
  };
}

/** The first YAML error in a post's front matter, as text, or null. */
function yamlError(post) {
  const error = post.doc.errors[0];
  if (!error) return null;
  const line = error.linePos && error.linePos[0] ? ` (front matter line ${error.linePos[0].line})` : "";
  return `${error.message.split("\n")[0]}${line}`;
}

/** Mark the front matter as edited. Refuses YAML the editor cannot keep. */
function touch(post) {
  const error = yamlError(post);
  if (error) {
    const err = new Error(
      `The front matter of ${post.file} is not strict YAML, so it cannot be edited safely: ${error}. Fix it in a text editor first.`
    );
    err.status = 422;
    throw err;
  }
  post.frontMatterChanged = true;
}

/** Serialise a post. Unedited front matter keeps its exact bytes. */
function serialisePost(post) {
  if (!post.frontMatterChanged) return `${post.frontMatterRaw}${post.body}`;
  // Keep `[a, b]` as written and never fold long lines.
  const yaml = post.doc.toString({ flowCollectionPadding: false, lineWidth: 0 }).replace(/\n*$/, "\n");
  return `---\n${yaml}---\n${post.body}`;
}

function writePost(post) {
  const next = serialisePost(post);
  fs.writeFileSync(post.file, next, "utf8");
  return next;
}

/** Build the text of a new post. */
function newPostText({ title, date, tags, draft = true, body = "" }) {
  const data = { title, date };
  if (tags && tags.length) data.tags = tags;
  if (draft) data.draft = true;
  const yaml = YAML.stringify(data, { lineWidth: 0 });
  return `---\n${yaml}---\n${body}`;
}

module.exports = { readPost, serialisePost, writePost, newPostText, touch, yamlError };
