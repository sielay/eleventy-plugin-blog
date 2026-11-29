const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { addPluginToConfig } = require("../lib/commands/init");

const BIN = path.join(__dirname, "..", "bin", "eleventy-blog.js");
const PLUGIN = path.join(__dirname, "..", "..", "index.js");
const TMP = path.join(__dirname, ".tmp");

/** Make a small site inside the repository, so Eleventy resolves. */
function makeSite(name, posts) {
  const dir = path.join(TMP, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "src", "blog"), { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), '{"name":"site","private":true}');
  fs.writeFileSync(
    path.join(dir, "eleventy.config.js"),
    `module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(require(${JSON.stringify(PLUGIN)}));
  return { dir: { input: "src" } };
};
`
  );
  for (const [file, text] of Object.entries(posts)) {
    fs.writeFileSync(path.join(dir, "src", "blog", file), text);
  }
  return dir;
}

function run(cwd, ...args) {
  const result = spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  });
  return { code: result.status, out: result.stdout + result.stderr };
}

const read = (dir, file) => fs.readFileSync(path.join(dir, "src", "blog", file), "utf8");

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test("init adds the plugin to a CommonJS config", () => {
  const before = "module.exports = function (eleventyConfig) {\n  return {};\n};\n";
  const after = addPluginToConfig(before, false);
  assert.match(after, /^const blog = require\("eleventy-plugin-blog"\);\n\n/);
  assert.match(after, /\{\n  eleventyConfig\.addPlugin\(blog\);\n  return \{\};/);
});

test("init adds the plugin to an ES module config", () => {
  const before = "export default function (config) {\n}\n";
  const after = addPluginToConfig(before, true);
  assert.match(after, /^import blog from "eleventy-plugin-blog";/);
  assert.match(after, /config\.addPlugin\(blog\);/);
});

test("init leaves an unknown config shape alone", () => {
  assert.equal(addPluginToConfig("export const config = {};\n", true), null);
});

test("new writes a draft named after the title", () => {
  const dir = makeSite("new", {});
  const { code, out } = run(dir, "new", "Café & croissants", "--tags", "Food, morning");
  assert.equal(code, 0, out);
  const file = fs.readdirSync(path.join(dir, "src", "blog"))[0];
  assert.match(file, /^\d{4}-\d{2}-\d{2}-cafe-and-croissants\.md$/);
  const text = read(dir, file);
  assert.match(text, /title: Café & croissants/);
  assert.match(text, /draft: true/);
  assert.match(text, /- Food\n {2}- morning/);
});

test("publish clears the draft flag and keeps comments", () => {
  const dir = makeSite("publish", {
    "2026-01-01-a.md": "---\n# keep me\ntitle: A\ndate: 2026-01-01\ndraft: true\n---\nBody\n",
  });
  const { code, out } = run(dir, "publish", "a.md", "--yes", "--keep-date");
  assert.equal(code, 0, out);
  assert.equal(read(dir, "2026-01-01-a.md"), "---\n# keep me\ntitle: A\ndate: 2026-01-01\n---\nBody\n");
});

test("publish refuses an ambiguous name", () => {
  const dir = makeSite("ambiguous", {
    "2026-01-01-walk.md": "---\ntitle: Walk\ndraft: true\n---\n",
    "2026-01-02-walk-again.md": "---\ntitle: Walk again\ndraft: true\n---\n",
  });
  const { code, out } = run(dir, "publish", "walk", "--yes");
  assert.equal(code, 1);
  assert.match(out, /matches 2 posts/);
});

test("changes need --yes without a terminal", () => {
  const dir = makeSite("noyes", {
    "2026-01-01-a.md": "---\ntitle: A\ndraft: true\n---\n",
  });
  run(dir, "publish", "a.md");
  assert.match(read(dir, "2026-01-01-a.md"), /draft: true/);
});

test("tag rename keeps the list style and skips posts that need nothing", () => {
  const dir = makeSite("tags", {
    "2026-01-01-a.md": "---\ntitle: A\ntags: [social-media, Food]\n---\n",
    "2026-01-02-b.md": "---\ntitle: B\ntags:\n  - social media\n---\n",
  });
  const { code, out } = run(dir, "tag", "rename", "social-media", "social media", "--yes");
  assert.equal(code, 0, out);
  assert.match(out, /Renamed in 1 post\./);
  assert.equal(read(dir, "2026-01-01-a.md"), "---\ntitle: A\ntags: [social media, Food]\n---\n");
  assert.equal(read(dir, "2026-01-02-b.md"), "---\ntitle: B\ntags:\n  - social media\n---\n");
});

test("tag rename changes only the renamed tag and keeps quotes", () => {
  const dir = makeSite("quotes", {
    "2026-01-01-a.md": "---\ntitle: A\ntags:\n  - 'belarus'\n  - 'UK'\n  - \"Daily Mail\"\n---\n",
    "2026-01-02-b.md": "---\ntitle: B\ntags: [Belarus, belarus, news]\n---\n",
  });
  const { code, out } = run(dir, "tag", "rename", "belarus", "Belarus", "--yes");
  assert.equal(code, 0, out);
  assert.equal(
    read(dir, "2026-01-01-a.md"),
    "---\ntitle: A\ntags:\n  - 'Belarus'\n  - 'UK'\n  - \"Daily Mail\"\n---\n"
  );
  assert.equal(read(dir, "2026-01-02-b.md"), "---\ntitle: B\ntags: [Belarus, news]\n---\n");
});

test("tag list flags one tag spelled two ways", () => {
  const dir = makeSite("taglist", {
    "2026-01-01-a.md": "---\ntitle: A\ntags: [Belarus]\n---\n",
    "2026-01-02-b.md": "---\ntitle: B\ntags: [belarus]\n---\n",
  });
  assert.match(run(dir, "tag", "list").out, /belarus\s+spelled 2 ways: (Belarus, belarus|belarus, Belarus)/);
});

test("list --json reports drafts and dates", () => {
  const dir = makeSite("list", {
    "2026-01-01-a.md": "---\ntitle: A\ndraft: true\n---\n",
    "2026-02-01-b.md": "---\ntitle: B\n---\n",
  });
  const rows = JSON.parse(run(dir, "list", "--json").out);
  assert.deepEqual(
    rows.map((row) => [row.title, row.date, row.draft]),
    [
      ["B", "2026-02-01", false],
      ["A", "2026-01-01", true],
    ]
  );
});

test("check passes a clean site", () => {
  const dir = makeSite("clean", {
    "2026-01-01-a.md": "---\ntitle: A\n---\n[All posts](/blog/)\n",
  });
  const { code, out } = run(dir, "check");
  assert.equal(code, 0, out);
  assert.match(out, /no errors/);
});

test("check finds a missing title, a broken link, and a missing image", () => {
  const dir = makeSite("broken", {
    "2026-01-01-a.md": "---\ntitle: A\n---\n[gone](/blog/nowhere/) ![pic](/img/none.png)\n",
    "2026-01-02-b.md": "---\ntags: [x]\n---\nNo title\n",
  });
  const { code, out } = run(dir, "check");
  assert.equal(code, 1);
  assert.match(out, /2026-01-02-b\.md: no title/);
  assert.match(out, /broken link \/blog\/nowhere\//);
  assert.match(out, /missing file \/img\/none\.png/);
});
