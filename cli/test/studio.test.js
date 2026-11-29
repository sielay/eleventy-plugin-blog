const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { loadSite } = require("../lib/site");
const { createStudioServer } = require("../lib/studio/server");

const PLUGIN = path.join(__dirname, "..", "..", "index.js");
const DIR = path.join(__dirname, ".tmp-studio");
const TOKEN = "test-token";

function makeSite() {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIR, "src", "blog"), { recursive: true });
  fs.writeFileSync(path.join(DIR, "package.json"), '{"name":"site","private":true}');
  fs.writeFileSync(
    path.join(DIR, "eleventy.config.js"),
    `module.exports = function (c) { c.addPlugin(require(${JSON.stringify(PLUGIN)})); return { dir: { input: "src" } }; };\n`
  );
  const post = (name, text) => fs.writeFileSync(path.join(DIR, "src", "blog", name), text);
  post("2026-01-01-lists.md", "---\n# keep\ntitle: Lists\ntags: ['one', 'two']\n---\n\nIntro.\n\n - a\n - b\n\nOutro.\n");
  post("2026-01-02-loose.md", '---\ntitle: Loose\ndescription: "line one\n"\n---\nBody.\n');
}

let server;
let port;
let site;

test.before(async () => {
  makeSite();
  site = await loadSite(DIR);
  server = createStudioServer(site, {
    token: TOKEN,
    imagesDir: path.join(DIR, "src", "blog", "images"),
    imagesUrl: "/blog/images/",
    previewUrl: null,
    urlFor: () => null,
  });
  port = await server.start(0);
});

test.after(() => {
  server.close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

function request(method, url, { body, token = TOKEN, host } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path: url,
        headers: {
          Host: host || `127.0.0.1:${port}`,
          ...(token ? { "X-Studio-Token": token } : {}),
          ...(data ? { "Content-Type": "application/json" } : {}),
        },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {}
          resolve({ status: res.statusCode, json, text });
        });
      }
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

const read = (name) => fs.readFileSync(path.join(DIR, "src", "blog", name), "utf8");

test("rejects requests without the token", async () => {
  assert.equal((await request("GET", "/api/posts", { token: null })).status, 403);
  assert.equal((await request("GET", "/api/posts", { token: "wrong" })).status, 403);
});

test("rejects other host names (DNS rebinding)", async () => {
  assert.equal((await request("GET", "/api/posts", { host: "evil.example:80" })).status, 403);
});

test("the page needs the token in its address", async () => {
  assert.equal((await request("GET", "/", { token: null })).status, 403);
});

test("lists posts with their details", async () => {
  const { status, json } = await request("GET", "/api/posts");
  assert.equal(status, 200);
  assert.deepEqual(json.posts.map((post) => post.title).sort(), ["Lists", "Loose"]);
  assert.deepEqual(json.tags, ["one", "two"]);
});

test("refuses files outside the site's posts", async () => {
  for (const file of ["../package.json", "/etc/hosts", "eleventy.config.js"]) {
    const { status } = await request("GET", `/api/post?file=${encodeURIComponent(file)}`);
    assert.ok(status === 403 || status === 404, `${file} gave ${status}`);
  }
});

test("saving a visual edit keeps untouched lines and front matter", async () => {
  const file = "src/blog/2026-01-01-lists.md";
  const { json: post } = await request("GET", `/api/post?file=${encodeURIComponent(file)}`);
  const { json } = await request("POST", "/api/save", {
    body: {
      file,
      hash: post.hash,
      baseline: "Intro.\n\n* a\n* b\n\nOutro.\n",
      edited: "Intro, edited.\n\n* a\n* b\n\nOutro.\n",
    },
  });
  assert.equal(json.changed, true);
  assert.equal(read("2026-01-01-lists.md"), "---\n# keep\ntitle: Lists\ntags: ['one', 'two']\n---\n\nIntro, edited.\n\n - a\n - b\n\nOutro.\n");
});

test("saving fields changes only those keys", async () => {
  const file = "src/blog/2026-01-01-lists.md";
  const { json: post } = await request("GET", `/api/post?file=${encodeURIComponent(file)}`);
  await request("POST", "/api/save", {
    body: { file, hash: post.hash, fields: { title: "Lists", tags: ["one", "two", "three"], draft: true } },
  });
  assert.match(read("2026-01-01-lists.md"), /^---\n# keep\ntitle: Lists\ntags: \['one', 'two', three\]\ndraft: true\n---\n/);
});

test("refuses to save over a file changed on disk", async () => {
  const file = "src/blog/2026-01-02-loose.md";
  const { status } = await request("POST", "/api/save", { body: { file, hash: "stale", source: "x" } });
  assert.equal(status, 409);
});

test("saves the body of a post whose front matter is not strict YAML", async () => {
  const file = "src/blog/2026-01-02-loose.md";
  const { json: post } = await request("GET", `/api/post?file=${encodeURIComponent(file)}`);
  assert.equal(post.title, "Loose");
  await request("POST", "/api/save", { body: { file, hash: post.hash, source: "Body, edited.\n" } });
  assert.equal(read("2026-01-02-loose.md"), '---\ntitle: Loose\ndescription: "line one\n"\n---\nBody, edited.\n');
});

test("refuses to edit front matter that is not strict YAML", async () => {
  const file = "src/blog/2026-01-02-loose.md";
  const { json: post } = await request("GET", `/api/post?file=${encodeURIComponent(file)}`);
  const { status, json } = await request("POST", "/api/save", { body: { file, hash: post.hash, fields: { title: "New" } } });
  assert.equal(status, 422);
  assert.match(json.error, /not strict YAML/);
});

test("the check flags Markdown the editor would change", async () => {
  const file = "src/blog/2026-01-01-lists.md";
  const same = await request("POST", "/api/check", { body: { file, baseline: "Intro, edited.\n\n* a\n* b\n\nOutro.\n" } });
  assert.equal(same.json.safe, true);
  const different = await request("POST", "/api/check", { body: { file, baseline: "Intro.\n\n1. a\n" } });
  assert.equal(different.json.safe, false);
});

test("new post and image upload", async () => {
  const { json } = await request("POST", "/api/new", { body: { title: "Fresh idea" } });
  assert.match(json.file, /src\/blog\/\d{4}-\d{2}-\d{2}-fresh-idea\.md$/);
  const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
  const up = await request("POST", "/api/upload", { body: { name: "My Photo.png", type: "image/png", data: png } });
  assert.equal(up.json.url, "/blog/images/my-photo.png");
  assert.ok(fs.existsSync(path.join(DIR, "src", "blog", "images", "my-photo.png")));
  const bad = await request("POST", "/api/upload", { body: { name: "x.html", type: "text/html", data: "" } });
  assert.equal(bad.status, 415);
});
