---
title: "Version 0.4.0: the plugin adds the pages for you"
date: 2026-11-29T18:00:00Z
tags: [release]
---
Until now you installed the plugin and then copied five templates from the example folder. When the plugin changed, your copies went stale.

Version 0.4.0 adds the pages itself, through Eleventy virtual templates:

| Page | URL |
| --- | --- |
| Post list | `/blog/` |
| Tags | `/blog/tag/`, `/blog/tag/<slug>/` |
| Archive | `/blog/2026/`, `/blog/2026/07/` |
| Feed | `/blog/feed.xml`, when `feed.url` is set |

- Pass `layout: "base.njk"` and the pages use your site's layout.
- To replace one page, create `blog-pages/<page>.njk` in your input folder.
- To keep all your own pages, pass `pages: false`.

## Eleventy 4

The plugin also works with the Eleventy 4 alpha, and CI tests it there. On Eleventy 4, `keys: { tags: false }` stops Eleventy making a collection for every tag; the plugin's tag pages do not need them.

## Upgrading

If your site already has pages at `/blog/` or the other URLs above, Eleventy reports duplicate permalinks. Pass `pages: false` to keep yours.

This site uses the new pages: the news list, the tag pages, and the feed here come from the plugin, inside this site's layout.
