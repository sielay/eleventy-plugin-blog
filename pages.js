const fs = require("fs");
const path = require("path");

/**
 * Default blog pages, added as Eleventy 3 virtual templates.
 *
 * Each page has a fixed input path under `blog-pages/`. A site overrides a
 * page by creating a file at the same path in its input folder.
 */

const PAGE_FOLDER = "blog-pages";
const BASE_LAYOUT = "eleventy-plugin-blog/base.njk";

// Index pages carry their full URL, such as `/blog/` or `/blog/page-2`.
const permalinkFor = (alias) =>
  `{{ ${alias}.url }}{% if not ${alias}.url.endsWith('/') %}/{% endif %}index.html`;

const postList = (itemsExpr) => `<ul class="blog-post-list">
{%- for post in ${itemsExpr} %}
  <li>
    <time datetime="{{ post.date | blog_dateformat('YYYY-MM-DD') }}">{{ post.date | blog_dateformat('D MMMM YYYY') }}</time>
    <a href="{{ post.url }}">{{ post.data.title | escape }}</a>
  </li>
{%- endfor %}
</ul>`;

const pager = (alias) => `{%- if ${alias}.total > 1 %}
<nav class="blog-pager" aria-label="Pages">
  {%- if ${alias}.slugs.previous %}<a rel="prev" href="{{ ${alias}.slugs.previous }}">Newer</a>{% endif %}
  <span>Page {{ ${alias}.pagenumber + 1 }} of {{ ${alias}.total }}</span>
  {%- if ${alias}.slugs.next %}<a rel="next" href="{{ ${alias}.slugs.next }}">Older</a>{% endif %}
</nav>
{%- endif %}`;

const PAGES = {
  index: {
    collection: "blog",
    title: "{{ blogPage.title | escape }}",
    body: `<h1>{{ blogPage.title | escape }}</h1>
${postList("blogPage.items")}
${pager("blogPage")}`,
  },
  tags: {
    collection: "tag_list",
    title: "Tags",
    body: `<h1>Tags</h1>
<ul class="blog-tag-list">
{%- for tag in blogPage.items %}
  <li><a href="{{ blogSlugPrefix }}/tag/{{ tag.slug }}/">{{ tag.title | escape }}</a> <span class="count">{{ tag.pages.length }}</span></li>
{%- endfor %}
</ul>
${pager("blogPage")}`,
  },
  tag: {
    collection: "tag",
    title: "Tagged {{ blogPage.title | escape }}",
    body: `<h1>Tagged <em>{{ blogPage.title | escape }}</em></h1>
<p>{{ blogPage.count }} post{% if blogPage.count != 1 %}s{% endif %}</p>
${postList("blogPage.items")}
${pager("blogPage")}`,
  },
  category: {
    collection: "category",
    title: "{{ blogPage.title | escape }}",
    body: `<h1>{{ blogPage.title | escape }}</h1>
${postList("blogPage.items")}
${pager("blogPage")}`,
  },
  calendar: {
    collection: "calendar",
    title: "{{ blogPage.title | escape }}",
    body: `<h1>{{ blogPage.title | escape }}</h1>
${postList("blogPage.items")}
${pager("blogPage")}`,
  },
};

const FEED = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>{{ blogFeed.title | escape }}</title>
  {%- if blogFeed.subtitle %}
  <subtitle>{{ blogFeed.subtitle | escape }}</subtitle>
  {%- endif %}
  <link href="{{ blogFeed.url }}{{ blogFeed.path }}" rel="self"/>
  <link href="{{ blogFeed.url }}/"/>
  <id>{{ blogFeed.url }}/</id>
  {%- set newest = collections.blog_flat | first %}
  <updated>{% if newest %}{{ newest.date.toISOString() }}{% endif %}</updated>
  {%- if blogFeed.author %}
  <author><name>{{ blogFeed.author | escape }}</name></author>
  {%- endif %}
  {%- for post in collections.blog_flat | blog_top_n(blogFeed.limit) %}
  <entry xml:base="{{ blogFeed.url }}{{ post.url }}">
    <title>{{ post.data.title | escape }}</title>
    <link href="{{ blogFeed.url }}{{ post.url }}"/>
    <id>{{ blogFeed.url }}{{ post.url }}</id>
    <updated>{{ post.date.toISOString() }}</updated>
    <content type="html">{{ post.content | escape }}</content>
  </entry>
  {%- endfor %}
</feed>
`;

const BASE = `<!doctype html>
<html lang="{{ blogLang }}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{ title }}</title>
</head>
<body>
<main>
{{ content | safe }}
</main>
</body>
</html>
`;

/**
 * Turn the `pages` option into a set of enabled pages.
 * @param {boolean|Object} option `true`, `false`, or `{ tag: false, ... }`
 */
function enabledPages(option) {
  const names = PAGE_NAMES;
  if (option === false) return [];
  if (option === true || option === undefined) return names;
  return names.filter((name) => option[name] !== false);
}

function exists(inputDir, file) {
  return fs.existsSync(path.join(inputDir, file));
}

/** Names of every page, in the order the docs list them. */
const PAGE_NAMES = [...Object.keys(PAGES), "feed"];

/** Where a page's template lives, relative to the input folder. */
const pageFile = (name) => `${PAGE_FOLDER}/${name}.njk`;

/**
 * The template and data for one default page: what the plugin adds as a
 * virtual template, and what `eleventy-blog eject` writes to disk.
 *
 * @param {string} name one of PAGE_NAMES
 * @param {Object} options { layout, blogSlug, feed, lang }
 * @returns {{file: string, data: Object, body: string} | null} null for
 *   the feed when `feed.url` is not set
 */
function pageTemplate(name, { layout, blogSlug = "blog", feed, lang = "en" } = {}) {
  const shared = {
    eleventyExcludeFromCollections: true,
    blogSlugPrefix: `/${blogSlug}`,
    blogLang: lang,
  };
  if (name === "feed") {
    if (!feed || !feed.url) return null;
    const feedPath = feed.path || `/${blogSlug}/feed.xml`;
    const blogFeed = {
      title: feed.title || "Blog",
      url: String(feed.url).replace(/\/+$/, ""),
      path: feedPath,
      limit: feed.limit || 20,
    };
    if (feed.subtitle) blogFeed.subtitle = feed.subtitle;
    if (feed.author) blogFeed.author = feed.author;
    return { file: pageFile(name), data: { ...shared, permalink: feedPath, blogFeed }, body: FEED };
  }
  const page = PAGES[name];
  if (!page) throw new Error(`Unknown page "${name}". Pages: ${PAGE_NAMES.join(", ")}`);
  return {
    file: pageFile(name),
    data: {
      ...shared,
      layout: layout || BASE_LAYOUT,
      pagination: { data: `collections.${page.collection}`, size: 1, alias: "blogPage" },
      permalink: permalinkFor("blogPage"),
      eleventyComputed: { title: page.title },
    },
    body: `${page.body}\n`,
  };
}

/**
 * Add the default pages to an Eleventy configuration.
 *
 * @param {Object} eleventyConfig Eleventy configuration API
 * @param {Object} options
 * @param {boolean|Object} options.pages which pages to add
 * @param {string} options.layout layout for the pages; a plain one if unset
 * @param {string} options.blogSlug URL prefix, such as `blog`
 * @param {Object} options.feed `{ url, title, subtitle, author, limit }`
 * @param {string} options.lang `lang` attribute for the plain layout
 * @param {Function} options.log logger for verbose mode
 * @returns {string[]} names of the pages added
 */
function addDefaultPages(eleventyConfig, options) {
  const { pages, layout, log = () => {} } = options;
  const dirs = eleventyConfig.directories || {};
  const inputDir = dirs.input || ".";
  const includesDir = path.relative(inputDir, dirs.includes || path.join(inputDir, "_includes"));
  const added = [];

  if (!layout) {
    const basePath = path.join(includesDir, BASE_LAYOUT);
    if (!exists(inputDir, basePath)) {
      eleventyConfig.addTemplate(basePath, BASE);
    }
  }

  for (const name of enabledPages(pages)) {
    const file = pageFile(name);
    if (exists(inputDir, file)) {
      log(`Using the site's own ${file}`);
      continue;
    }
    const template = pageTemplate(name, options);
    if (!template) {
      log("Skipping the feed: set feed.url to your site address to add it");
      continue;
    }
    eleventyConfig.addTemplate(file, template.body, template.data);
    added.push(name);
  }

  log("Default pages added:", added.join(", ") || "none");
  return added;
}

module.exports = { addDefaultPages, enabledPages, pageTemplate, PAGE_NAMES, PAGE_FOLDER, BASE_LAYOUT, BASE };
