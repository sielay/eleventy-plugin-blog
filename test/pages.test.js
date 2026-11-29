const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Eleventy matches collection globs against relative input paths.
const fixture = (name) => path.relative(process.cwd(), path.join(__dirname, name));

async function build(name, options) {
  const { Eleventy } = await import("@11ty/eleventy");
  const elev = new Eleventy(fixture(name), path.join(fixture(name), "_site"), {
    configPath: false,
    quietMode: true,
    config(eleventyConfig) {
      eleventyConfig.addPlugin(require("../index.js"), options);
    },
  });
  const output = await elev.toJSON();
  const byUrl = Object.fromEntries(output.map((entry) => [entry.url, entry.content]));
  return byUrl;
}

test("adds the blog pages with no options", async () => {
  const pages = await build("pages-fixture");
  for (const url of [
    "/blog/",
    "/blog/tag/",
    "/blog/tag/food/",
    "/blog/tag/outside/",
    "/blog/category/blog/",
    "/blog/2026/",
    "/blog/2026/03/",
    "/blog/2026/04/",
  ]) {
    assert.ok(pages[url], `${url} exists`);
  }
  assert.match(pages["/blog/"], /<title>Blog<\/title>/);
  assert.match(pages["/blog/tag/food/"], /2 posts/);
});

test("escapes post titles in the pages", async () => {
  const pages = await build("pages-fixture");
  assert.match(pages["/blog/"], /Tea &amp; &lt;biscuits&gt;/);
});

test("adds no feed without a site address", async () => {
  const pages = await build("pages-fixture");
  assert.ok(!pages["/blog/feed.xml"]);
});

test("adds an Atom feed when feed.url is set", async () => {
  const pages = await build("pages-fixture", {
    feed: { url: "https://example.com/", title: "Notes", author: "Ada" },
  });
  const feed = pages["/blog/feed.xml"];
  assert.match(feed, /<title>Notes<\/title>/);
  assert.match(feed, /<link href="https:\/\/example.com\/blog\/feed.xml" rel="self"\/>/);
  assert.match(feed, /<id>https:\/\/example.com\/blog\/2026-04-02-walk\/<\/id>/);
  assert.match(feed, /<title>Tea &amp; &lt;biscuits&gt;<\/title>/);
  assert.match(feed, /<name>Ada<\/name>/);
  assert.equal((feed.match(/<entry /g) || []).length, 2);
});

test("uses the site layout when given", async () => {
  const pages = await build("pages-fixture", { layout: "site.njk" });
  assert.match(pages["/blog/"], /data-site-layout/);
});

test("pages: false adds no pages", async () => {
  const pages = await build("pages-fixture", { pages: false });
  assert.ok(!pages["/blog/"]);
  assert.ok(!pages["/blog/tag/food/"]);
});

test("turns off one page", async () => {
  const pages = await build("pages-fixture", { pages: { calendar: false } });
  assert.ok(pages["/blog/"]);
  assert.ok(!pages["/blog/2026/"]);
});

test("the site's own file replaces a default page", async () => {
  const pages = await build("override-fixture");
  assert.match(pages["/topics/food/"], /data-own-tag-page/);
  assert.ok(!pages["/blog/tag/food/"]);
  assert.ok(pages["/blog/"], "other pages stay");
});
