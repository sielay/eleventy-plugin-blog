---
title: "Start, upgrade, and customise a blog in one command each"
date: 2026-12-04T09:00:00Z
description: eleventy-blog 0.2.0 adds create, update, compare, and eject.
tags: [release]
---
[`eleventy-blog`](/cli/) 0.2.0 adds four commands. With them, the whole life of a blog runs through one tool.

| Command | What it does |
| --- | --- |
| `create my-blog` | Makes a new blog that builds as it is: layout, styles, home page, first post, and optional Vercel or Netlify file |
| `update` | Upgrades the plugin, shows the changelog, offers any fix your site needs, and lists the pages that changed |
| `compare [commit]` | Lists pages that are gone, new, or changed since a commit, so you know which redirects to add |
| `eject <page>` | Copies a built-in page into your site, to edit as you like |

## Upgrades that tell you what they did

`update` builds your site before and after the upgrade, then lists every page that changed. If a breaking change needs a fix, it shows the edit first. Upgrading a site from 0.3.0, which had its own `/blog/` page, looks like this (shortened):

```text
eleventy-plugin-blog 0.3.0 → 0.4.0

0.4.0: The plugin adds the blog pages itself
Your site has its own blog pages at the URLs the plugin now uses. `pages: false` keeps yours.

eleventy.config.js
+     pages: false,
Apply this change? [y/N] y

Updated to 0.4.0. The site builds.
No pages changed since 0.3.0.
```

## Ejected pages build the same site

`eject all` copies every built-in page into `blog-pages/`, with the plugin's settings written out as front matter. Before and after, the site builds byte for byte the same. From then on, the pages are yours, and updates leave them alone.

`eject` needs eleventy-plugin-blog 0.5.0, out today. Run `npx eleventy-blog update` to get it.
