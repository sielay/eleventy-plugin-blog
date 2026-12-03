const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { compareVersions, changelogBetween, installCommand } = require("../lib/commands/update");
const { addPluginOption, MIGRATIONS } = require("../lib/migrations");
const { siteFiles } = require("../lib/commands/create");
const { buildSite, diffBuilds, shortError } = require("../lib/builds");

const BIN = path.join(__dirname, "..", "bin", "eleventy-blog.js");
const PLUGIN = path.join(__dirname, "..", "..", "index.js");
const TMP = path.join(__dirname, ".tmp-step3");

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

function makeSite(name) {
  const dir = path.join(TMP, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "src", "blog"), { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), '{"name":"site","private":true}');
  fs.writeFileSync(
    path.join(dir, "eleventy.config.js"),
    `module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(require(${JSON.stringify(PLUGIN)}), { feed: { url: "https://example.com" } });
  return { dir: { input: "src" } };
};
`
  );
  fs.writeFileSync(path.join(dir, "src", "blog", "2026-01-05-first.md"), "---\ntitle: First\ndate: 2026-01-05\ntags: [one, two]\n---\nHello.\n");
  fs.writeFileSync(path.join(dir, "src", "blog", "2026-02-10-second.md"), "---\ntitle: Second\ndate: 2026-02-10\ntags: [two]\n---\nAgain.\n");
  return dir;
}

function run(cwd, ...args) {
  const result = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  return { code: result.status, out: result.stdout + result.stderr };
}

const git = (cwd, ...args) =>
  spawnSync("git", ["-c", "user.email=test@example.com", "-c", "user.name=Test", ...args], { cwd, encoding: "utf8" });

// ---- update -----------------------------------------------------------

test("compareVersions orders versions, pre-releases first", () => {
  assert.equal(compareVersions("0.4.0", "0.3.0"), 1);
  assert.equal(compareVersions("0.10.0", "0.9.9"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  assert.equal(compareVersions("1.0.0-alpha.1", "1.0.0"), -1);
});

test("changelogBetween picks the versions after the installed one", () => {
  const log = "# Changelog\n\n## 0.5.0\n\n * Five\n\n## 0.4.0\n\n * Four\n\n## 0.3.0\n\n * Three\n";
  assert.deepEqual(
    changelogBetween(log, "0.3.0", "0.5.0").map((s) => s.version),
    ["0.5.0", "0.4.0"]
  );
  assert.deepEqual(changelogBetween(log, "0.4.0", "0.4.0"), []);
  assert.equal(changelogBetween(log, "0.4.0", "0.5.0")[0].text, " * Five", "keeps the first line's indent");
});

test("installCommand keeps the dependency type and package manager", () => {
  const dir = path.join(TMP, "pm");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), '{"dependencies":{"eleventy-plugin-blog":"^0.3.0"}}');
  assert.deepEqual(installCommand(dir, "0.5.0"), ["npm", ["install", "--save", "eleventy-plugin-blog@^0.5.0"]]);
  fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "");
  fs.writeFileSync(path.join(dir, "package.json"), '{"devDependencies":{"eleventy-plugin-blog":"^0.3.0"}}');
  assert.deepEqual(installCommand(dir, "0.5.0"), ["pnpm", ["add", "-D", "eleventy-plugin-blog@^0.5.0"]]);
});

test("addPluginOption adds to an options object or creates one", () => {
  const withOptions = 'const blog = require("eleventy-plugin-blog");\nmodule.exports = (c) => {\n  c.addPlugin(blog, {\n    itemsPerPage: 5,\n  });\n};\n';
  assert.match(addPluginOption(withOptions, "pages", "false"), /c\.addPlugin\(blog, \{\n    pages: false,\n    itemsPerPage: 5,/);
  const bare = 'import blogPlugin from "eleventy-plugin-blog";\nexport default (c) => { c.addPlugin(blogPlugin); };\n';
  assert.match(addPluginOption(bare, "pages", "false"), /c\.addPlugin\(blogPlugin, \{ pages: false \}\);/);
  assert.equal(addPluginOption("export default () => {};\n", "pages", "false"), null);
});

test("the 0.4.0 migration offers pages: false only for duplicate pages", () => {
  const dir = path.join(TMP, "migrate");
  fs.mkdirSync(dir, { recursive: true });
  const configPath = path.join(dir, "eleventy.config.js");
  fs.writeFileSync(configPath, 'const blog = require("eleventy-plugin-blog");\nmodule.exports = (c) => { c.addPlugin(blog); };\n');
  const migration = MIGRATIONS.find((m) => m.version === "0.4.0");
  const site = { configPath };
  assert.equal(migration.run({ site, buildError: null }), null);
  assert.equal(migration.run({ site, buildError: "Some other error" }), null);
  const change = migration.run({ site, buildError: "Output conflict: multiple input files are writing to `_site/blog/index.html`" });
  assert.match(change.after, /addPlugin\(blog, \{ pages: false \}\)/);
});

test("shortError drops stack traces and repeats", () => {
  const text = "[11ty] Problem\n[11ty]     at x (y.js:1:1)\n[11ty] Problem\n[11ty] Original error stack trace: z\n[11ty] Fix it\n";
  assert.equal(shortError(text), "Problem\nFix it");
});

// ---- eject ------------------------------------------------------------

test("eject lists the pages, then copies them without changing the output", async () => {
  const dir = makeSite("eject");
  const list = run(dir, "eject");
  assert.equal(list.code, 0, list.out);
  assert.match(list.out, /tag\s+built in\s+src\/blog-pages\/tag\.njk/);
  assert.match(list.out, /layout\s+built in/);

  assert.equal(buildSite(dir, path.join(dir, "out-before")), null);
  const copied = run(dir, "eject", "all", "--yes");
  assert.equal(copied.code, 0, copied.out);
  for (const page of ["index", "tags", "tag", "category", "calendar", "feed"]) {
    assert.ok(fs.existsSync(path.join(dir, "src", "blog-pages", `${page}.njk`)), page);
  }
  assert.ok(fs.existsSync(path.join(dir, "src", "_includes", "eleventy-plugin-blog", "base.njk")));
  assert.equal(buildSite(dir, path.join(dir, "out-after")), null);
  const diff = await diffBuilds(path.join(dir, "out-before"), path.join(dir, "out-after"));
  assert.deepEqual(diff, { removed: [], added: [], changed: [] });

  const again = run(dir, "eject", "tag", "--yes");
  assert.match(again.out, /already yours/);
  assert.equal(run(dir, "eject", "nope").code, 1);
});

// ---- compare ----------------------------------------------------------

test("compare lists pages that moved and changed since a commit", () => {
  const dir = makeSite("compare");
  fs.writeFileSync(path.join(dir, ".gitignore"), "_site\nout-*\n");
  git(dir, "init", "-q");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "base");

  const same = run(dir, "compare");
  assert.equal(same.code, 0, same.out);
  assert.match(same.out, /No pages changed since HEAD/);

  // Retag a post: one tag page goes, one arrives, the tag list changes.
  const file = path.join(dir, "src", "blog", "2026-01-05-first.md");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("tags: [one, two]", "tags: [uno, two]"));
  const result = run(dir, "compare", "--json");
  assert.equal(result.code, 0, result.out);
  const diff = JSON.parse(result.out.slice(result.out.indexOf("{")));
  assert.ok(diff.removed.includes("blog/tag/one/index.html"), result.out);
  assert.ok(diff.added.includes("blog/tag/uno/index.html"), result.out);
  assert.ok(diff.changed.includes("blog/tag/index.html"), result.out);
  assert.equal(git(dir, "worktree", "list").stdout.trim().split("\n").length, 1, "the temporary worktree is removed");
});

test("compare explains when there is no Git repository", () => {
  const dir = path.join(require("node:os").tmpdir(), `eleventy-blog-nogit-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const result = run(dir, "compare");
    assert.equal(result.code, 1);
    assert.match(result.out, /needs a Git repository/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---- create -----------------------------------------------------------

test("create makes a site that builds with every blog page", () => {
  const files = siteFiles({
    name: "notes",
    title: "Notes",
    url: "https://notes.example.com",
    host: "vercel",
    versions: { eleventy: "3.1.8", plugin: "0.5.0", cli: "0.2.0" },
  });
  assert.ok(files["vercel.json"]);
  assert.equal(JSON.parse(files["package.json"]).devDependencies["eleventy-plugin-blog"], "^0.5.0");
  const dir = path.join(TMP, "create");
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    // Use this repository's plugin instead of the published one.
    const local = file === "eleventy.config.js" ? text.replace('from "eleventy-plugin-blog"', `from ${JSON.stringify(PLUGIN)}`) : text;
    fs.writeFileSync(path.join(dir, file), local);
  }
  assert.equal(buildSite(dir, path.join(dir, "_site")), null);
  for (const page of ["index.html", "blog/index.html", "blog/tag/index.html", "blog/tag/welcome/index.html", "blog/feed.xml"]) {
    assert.ok(fs.existsSync(path.join(dir, "_site", page)), page);
  }
  const post = fs.readdirSync(path.join(dir, "_site", "blog")).find((name) => /hello$/.test(name));
  assert.match(fs.readFileSync(path.join(dir, "_site", "blog", post, "index.html"), "utf8"), /href="\/blog\/tag\/welcome\/"/);
});

test("create refuses a folder that is not empty", () => {
  const dir = path.join(TMP, "busy");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "file.txt"), "x");
  const result = run(TMP, "create", "busy", "--yes", "--no-install");
  assert.equal(result.code, 1);
  assert.match(result.out, /not empty/);
});
