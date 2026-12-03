# Changelog

## 0.6.0

 * BREAKING CHANGE a live build no longer writes pages for posts with
   `draft: true`, so a draft cannot be read by guessing its address.
   `eleventy --serve` and the studio's preview still build them. Pass
   `drafts: "always"` to build draft pages in every build, as before

## 0.5.0

 * The plugin exports its built-in pages' templates, so
   `npx eleventy-blog eject <page>` can copy one into your site
 * Built-in pages end with a newline

## 0.4.0

 * The plugin adds the blog pages itself: post list, tag list, tag and
   category pages, a year and month archive, and an Atom feed. No
   templates to copy.
 * A file at `blog-pages/<page>.njk` in your input folder replaces that
   page. `pages: false` turns them all off.
 * New options: `pages`, `layout`, `feed`, `lang`
 * New filter: `blog_top_n`
 * Works with the Eleventy 4 alpha, tested in CI. On Eleventy 4,
   `keys: { tags: false }` stops Eleventy making a collection per tag

 * BREAKING CHANGE if your site already has pages at `/blog/`,
   `/blog/tag/`, or the other default URLs, Eleventy reports duplicate
   permalinks. Pass `pages: false` to keep your own.

## 0.3.0

 * BREAKING CHANGE needs Eleventy 3 (a peer dependency) and Node.js 18
 * Reads the Eleventy input directory, so posts under `src/blog/` work
   without the `input` option
 * `sortBlog` now works as a plugin option, and also orders `blog_flat`
 * Quiet by default; `verbose: true` brings the logs back
 * Fix a crash in `collections_flat` when it logs an error
 * Drop `lodash`, `chalk`, and `please-upgrade-node`
 * Remove the `bin` entry, which pointed at a file that did not exist
 * Fix the example permalinks, which wrote calendar and tag list pages
   under `/blog/blog/`
 * Add tests (`npm test`)
 * Add a `funding` field and a "made by" section

## 0.2.0

 * `draft` field in front matter to ignore drafts in indexes
 * `defaultValue` available in taxonomies
 * BREAKING CHANGE fixed/changed structures for calendar
 * BREAKING CHANGE convention of placing blog posts in `/blog/`
 * BREAKING CHAGNE change field for pages to `staticPage` to avoid clashes
 * BREAKING CHANGE go back to use native `all` collection

## 0.1.3

 * Fix broken path

## 0.1.2

 * Added collection `blog_flat` for RSS feeds
 * Added collection `all`
 * Added collection `pages`

## 0.1.1

 * Added `generateBooleanCollection`
 * Added filter `blog_top`
 * Added filter `blog_slug`
 * Added filter `blog_dateformat`
 * Added filter `blog_first`
 * Added customisable options
   * `input`
   * `itemsPerPage`
   * `extensions`
   * `blogPaths`
   * `blogPostTemplate`
