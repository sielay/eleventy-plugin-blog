const fs = require("fs");
const YAML = require("yaml");

const FENCE = /^---\r?\n([\s\S]*?)\r?\n?---\r?\n?/;

/**
 * Read a post. Keeps the front matter as a YAML document, so an edit
 * changes only the keys it touches and keeps comments and order.
 */
function readPost(file) {
  const text = fs.readFileSync(file, "utf8");
  const match = text.match(FENCE);
  const doc = YAML.parseDocument(match ? match[1] : "");
  return {
    file,
    text,
    hasFrontMatter: Boolean(match),
    doc,
    data: doc.toJS() || {},
    body: match ? text.slice(match[0].length) : text,
  };
}

/** Serialise a post after its document changed. */
function serialisePost(post) {
  // Keep `[a, b]` as written and never fold long lines.
  const yaml = post.doc
    .toString({ flowCollectionPadding: false, lineWidth: 0 })
    .replace(/\n*$/, "\n");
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

module.exports = { readPost, serialisePost, writePost, newPostText };
