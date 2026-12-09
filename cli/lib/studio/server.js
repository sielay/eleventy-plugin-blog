const fs = require("fs");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { readPosts } = require("../site");
const { readPost, serialisePost, newPostText, touch } = require("../frontmatter");
const { mergeEdit, meaning } = require("../merge");
const { createClaude } = require("./claude");

const UI_DIR = path.join(__dirname, "..", "..", "studio-ui");
const DIST_DIR = path.join(__dirname, "..", "..", "studio-dist");
const MAX_BODY = 20 * 1024 * 1024; // images arrive as base64 JSON
const IMAGE_TYPES = { "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp", "image/svg+xml": ".svg", "image/avif": ".avif" };
const STATIC_TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".map": "application/json" };

const hashOf = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
const today = () => new Date().toISOString().slice(0, 10);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Is `file` inside `dir`? Blocks `../` and absolute paths. */
function inside(dir, file) {
  const relative = path.relative(dir, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, "Request too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new HttpError(400, "Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

/** Front matter fields the form edits, read from a post. */
function formFields(data) {
  const date = data.date instanceof Date ? data.date.toISOString().slice(0, 10) : data.date ? String(data.date) : "";
  return {
    title: data.title == null ? "" : String(data.title),
    date,
    description: data.description == null ? "" : String(data.description),
    tags: [].concat(data.tags || []).map(String),
    draft: Boolean(data.draft),
  };
}

/**
 * Apply the form to a post's YAML document. Only keys that changed are
 * written, so the rest of the front matter keeps its bytes.
 */
function applyFields(post, fields) {
  const before = formFields(post.data);
  const set = (key, value, empty) => {
    if (!post.frontMatterChanged) touch(post); // throws 422 on YAML it cannot keep
    if (empty) post.doc.delete(key);
    else post.doc.set(key, value);
  };
  if (fields.title !== undefined && fields.title !== before.title) set("title", fields.title, fields.title === "");
  if (fields.date !== undefined && fields.date !== before.date) set("date", fields.date, fields.date === "");
  if (fields.description !== undefined && fields.description !== before.description) {
    set("description", fields.description, fields.description === "");
  }
  if (fields.tags !== undefined) {
    const tags = fields.tags.map(String).filter(Boolean);
    if (tags.join("\u0000") !== before.tags.join("\u0000")) {
      const node = post.doc.get("tags", true);
      if (node && node.items && tags.length) {
        if (!post.frontMatterChanged) touch(post);
        // Keep untouched items (and their quotes); add new ones at the end.
        const kept = node.items.filter((item) => tags.includes(String(item.value ?? item)));
        const have = kept.map((item) => String(item.value ?? item));
        node.items = [...kept, ...tags.filter((tag) => !have.includes(tag)).map((tag) => post.doc.createNode(tag))];
      } else {
        set("tags", tags, tags.length === 0);
      }
    }
  }
  if (fields.draft !== undefined && fields.draft !== before.draft) set("draft", true, !fields.draft);
}

/**
 * Create the studio's HTTP server.
 * @param {Object} site from loadSite
 * @param {Object} options { token, imagesDir, imagesUrl, previewUrl, urlFor, claude }
 */
function createStudioServer(site, options) {
  const { token, claude = createClaude() } = options;
  const allowedHosts = new Set();

  const send = (res, status, body, type = "application/json; charset=utf-8") => {
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };

  const postFile = (relative) => {
    if (typeof relative !== "string" || !relative) throw new HttpError(400, "Missing file");
    const file = path.resolve(site.cwd, relative);
    if (!inside(site.input, file) || !file.endsWith(".md")) throw new HttpError(403, "That file is outside the site's posts");
    if (!fs.existsSync(file)) throw new HttpError(404, "No such post");
    return file;
  };

  const describe = (post) => ({
    file: path.relative(site.cwd, post.file),
    ...formFields(post.data),
    url: options.urlFor(post.file),
  });

  const routes = {
    "GET /api/site": async () => ({
      name: path.basename(site.cwd),
      previewUrl: options.previewUrl || null,
      imagesUrl: options.imagesUrl,
    }),

    "GET /api/posts": async () => {
      const posts = await readPosts(site);
      const tags = new Set();
      posts.forEach((post) => [].concat(post.data.tags || []).forEach((tag) => tags.add(String(tag))));
      return { posts: posts.map(describe), tags: [...tags].sort((a, b) => a.localeCompare(b)) };
    },

    "GET /api/post": async (url) => {
      const post = readPost(postFile(url.searchParams.get("file")));
      return { ...describe(post), body: post.body, hash: hashOf(post.text) };
    },

    // The editor sends its output right after loading. If that output
    // means something else, the post opens in Source view instead.
    "POST /api/check": async (_url, body) => {
      const post = readPost(postFile(body.file));
      return { safe: meaning(post.body) === meaning(String(body.baseline || "")) };
    },

    "POST /api/save": async (_url, body) => {
      const file = postFile(body.file);
      const post = readPost(file);
      if (body.hash && body.hash !== hashOf(post.text)) {
        throw new HttpError(409, "The file changed on disk since you opened it. Reload it before saving.");
      }
      if (body.source !== undefined) {
        post.body = String(body.source);
      } else if (body.edited !== undefined) {
        post.body = mergeEdit(post.body, String(body.baseline || ""), String(body.edited));
      }
      if (body.fields) applyFields(post, body.fields);
      const next = serialisePost(post);
      if (next !== post.text) {
        fs.writeFileSync(file, next, "utf8");
        if (options.onSaved) options.onSaved(file);
      }
      return { ...describe(readPost(file)), body: post.body, hash: hashOf(next), changed: next !== post.text };
    },

    "POST /api/new": async (_url, body) => {
      const title = String(body.title || "").trim();
      if (!title) throw new HttpError(400, "Give the post a title");
      const date = today();
      const slug = site.slug(title.toLowerCase()) || "post";
      const file = path.join(site.blogDir, `${date}-${slug}.md`);
      if (!inside(site.input, file)) throw new HttpError(403, "The blog folder is outside the site");
      if (fs.existsSync(file)) throw new HttpError(409, `${path.relative(site.cwd, file)} already exists`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, newPostText({ title, date, draft: true, body: "\n" }));
      if (options.onSaved) options.onSaved(file);
      return { file: path.relative(site.cwd, file) };
    },

    "POST /api/upload": async (_url, body) => {
      const ext = IMAGE_TYPES[body.type];
      if (!ext) throw new HttpError(415, "Only images can be added");
      const base = site.slug(String(body.name || "image").replace(/\.[^.]+$/, "").toLowerCase()) || "image";
      fs.mkdirSync(options.imagesDir, { recursive: true });
      let name = `${base}${ext}`;
      for (let i = 2; fs.existsSync(path.join(options.imagesDir, name)); i++) name = `${base}-${i}${ext}`;
      fs.writeFileSync(path.join(options.imagesDir, name), Buffer.from(String(body.data || ""), "base64"));
      return { url: `${options.imagesUrl.replace(/\/$/, "")}/${name}` };
    },

    "GET /api/claude/status": () => claude.status(),

    // Sends the post to Claude, and changes no file.
    "POST /api/claude/corrections": (_url, body, signal) => claude.corrections(body, signal),
    "POST /api/claude/details": (_url, body, signal) => claude.details(body, signal),
  };

  const server = http.createServer(async (req, res) => {
    try {
      // Block DNS rebinding: only accept our own host names.
      if (!allowedHosts.has(String(req.headers.host || "").toLowerCase())) throw new HttpError(403, "Unknown host");
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (url.pathname.startsWith("/api/")) {
        if (req.headers["x-studio-token"] !== token) throw new HttpError(403, "Missing or wrong token");
        if (req.method === "POST" && !String(req.headers["content-type"] || "").startsWith("application/json")) {
          throw new HttpError(415, "Send JSON");
        }
        const route = routes[`${req.method} ${url.pathname}`];
        if (!route) throw new HttpError(404, "No such API");
        const body = req.method === "POST" ? await readJson(req) : {};
        // Closing the request, as Cancel does, stops any work it started.
        const gone = new AbortController();
        res.once("close", () => gone.abort());
        send(res, 200, await route(url, body, gone.signal));
        return;
      }

      if (req.method !== "GET") throw new HttpError(405, "Method not allowed");
      if (url.pathname === "/") {
        if (url.searchParams.get("token") !== token) {
          send(res, 403, "Open the studio with the address the terminal printed.", "text/plain; charset=utf-8");
          return;
        }
        const html = fs.readFileSync(path.join(UI_DIR, "index.html"), "utf8").replace("__STUDIO_TOKEN__", token);
        send(res, 200, html, STATIC_TYPES[".html"]);
        return;
      }
      const name = path.basename(url.pathname);
      const fromDist = path.join(DIST_DIR, name);
      const fromUi = path.join(UI_DIR, name);
      const file = fs.existsSync(fromDist) ? fromDist : fromUi;
      if (!STATIC_TYPES[path.extname(name)] || !fs.existsSync(file)) throw new HttpError(404, "Not found");
      send(res, 200, fs.readFileSync(file), STATIC_TYPES[path.extname(name)]);
    } catch (error) {
      if (res.destroyed) return;
      const status = error.status || 500;
      send(res, status, { error: status === 500 ? `Studio error: ${error.message}` : error.message });
    }
  });

  /** Listen on 127.0.0.1 only. Resolves with the port. */
  server.start = (port = 0) =>
    new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        const actual = server.address().port;
        allowedHosts.add(`127.0.0.1:${actual}`);
        allowedHosts.add(`localhost:${actual}`);
        resolve(actual);
      });
    });

  return server;
}

module.exports = { createStudioServer, applyFields, formFields, inside };
