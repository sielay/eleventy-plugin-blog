const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Eleventy matches collection globs against relative input paths.
const fixture = path.relative(process.cwd(), path.join(__dirname, "fixture"));

let results;
async function build() {
  if (!results) {
    const { Eleventy } = await import("@11ty/eleventy");
    const elev = new Eleventy(fixture, path.join(fixture, "_site"), {
      configPath: path.join(fixture, "eleventy.config.js"),
      quietMode: true,
    });
    results = await elev.toJSON();
  }
  return results;
}

async function probe() {
  const output = await build();
  return JSON.parse(output.find((entry) => entry.url === "/probe.json").content);
}

test("applies blogPostTemplate as the post layout", async () => {
  const output = await build();
  const first = output.find((entry) => entry.inputPath.endsWith("2026-01-05-first.md"));
  assert.match(first.content, /data-layout="post"/);
});

test("leaves drafts out of every index", async () => {
  const data = await probe();
  assert.deepEqual(data.blogFlat, ["Third", "Second", "First"]);
  assert.ok(!data.tag.some((url) => url.includes("secret")));
});

async function buildIn(runMode) {
  const { Eleventy } = await import("@11ty/eleventy");
  const elev = new Eleventy(fixture, path.join(fixture, "_site"), {
    configPath: path.join(fixture, "eleventy.config.js"),
    quietMode: true,
    runMode,
  });
  return elev.toJSON();
}

const hasDraftPage = (output) => output.some((entry) => entry.inputPath.endsWith("2026-02-11-draft.md"));

test("a live build writes no page for a draft", async () => {
  assert.equal(hasDraftPage(await build()), false);
});

test("serving builds draft pages, for preview", async () => {
  assert.equal(hasDraftPage(await buildIn("serve")), true);
});

test("paginates the blog with page-N slugs", async () => {
  const data = await probe();
  assert.deepEqual(data.blog, ["/blog/", "/blog/page-2", "/blog/page-3"]);
});

test("groups tags and categories by slug", async () => {
  const data = await probe();
  assert.deepEqual(data.tag, ["/blog/tag/eleventy/", "/blog/tag/notes/", "/blog/tag/notes/page-2"]);
  assert.deepEqual(data.tagList, ["Eleventy"]);
  assert.deepEqual(data.category, [
    "/blog/category/blog/",
    "/blog/category/blog/page-2",
    "/blog/category/essay/",
  ]);
});

test("builds a year and month calendar", async () => {
  const data = await probe();
  assert.deepEqual(data.calendar, [
    "/blog/2026/",
    "/blog/2026/page-2",
    "/blog/2026/page-3",
    "/blog/2026/01/",
    "/blog/2026/02/",
    "/blog/2026/02/page-2",
  ]);
  assert.deepEqual(data.parent, ["2026/02", "2026/02", "2026/01"]);
});

test("sortBlog orders blog and blog_flat", async () => {
  const { Eleventy } = await import("@11ty/eleventy");
  const blog = require("../index.js");
  const elev = new Eleventy(fixture, path.join(fixture, "_site"), {
    configPath: false,
    quietMode: true,
    config(eleventyConfig) {
      eleventyConfig.addPlugin(blog, {
        sortBlog: (a, b) => a.data.title.localeCompare(b.data.title),
      });
    },
  });
  const output = await elev.toJSON();
  const data = JSON.parse(output.find((entry) => entry.url === "/probe.json").content);
  assert.deepEqual(data.blogFlat, ["First", "Second", "Third"]);
});
