# Changelog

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
