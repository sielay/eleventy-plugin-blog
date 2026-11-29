---
title: "Coming next: the plugin adds the pages for you"
date: 2026-11-29T18:00:00Z
tags: [release, roadmap]
---
Until now you installed the plugin and then copied five templates from the example folder. When the plugin changed, your copies went stale.

The next version adds the pages itself, through Eleventy 3 virtual templates:

| Page | URL |
| --- | --- |
| Post list | `/blog/` |
| Tags | `/blog/tag/`, `/blog/tag/<slug>/` |
| Archive | `/blog/2026/`, `/blog/2026/07/` |
| Feed | `/blog/feed.xml` |

To replace one page, create `blog-pages/<page>.njk` in your input folder. To keep all your own pages, pass `pages: false`.

This site uses it: the news list, the tag pages, and the feed here come from the plugin, inside this site's layout.

After that comes a command-line tool, `npx eleventy-blog`, and a local visual editor. Read the [design](https://github.com/sielay/eleventy-plugin-blog/blob/master/docs/DESIGN.md).
