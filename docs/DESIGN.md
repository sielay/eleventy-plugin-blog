# Design: install in one command, update in one command, edit in a browser

**Status**: all five steps built · **Drafted**: 29 Nov 2026

## Goal

A person with an Eleventy site, or none, gets a working blog in one
command. They update it in one command, and nothing they wrote breaks.
They write and edit posts in a local, visual editor, and publish only
when they choose.

Today none of this is true. You install the plugin, then copy five
templates from the example folder. When the plugin changes, your copies
go stale and you merge them by hand. You write posts as Markdown files
in a code editor.

## The idea in one table

| Need | How the design meets it |
| --- | --- |
| Install in one step | `npx eleventy-blog init` adds the plugin to a site; `npx eleventy-blog create` makes a new site |
| No templates to copy | The plugin supplies the blog pages itself, through Eleventy 3 virtual templates |
| Updates that do not break | Your own templates always win; `eleventy-blog update` upgrades and runs any needed changes, after showing them |
| Maintain content | CLI commands for new posts, drafts, tags, and checks |
| Edit before publishing | `eleventy-blog studio` opens a visual editor on `localhost`, beside a live preview of the real site |

## Two packages

| Package | What it holds | Who installs it |
| --- | --- | --- |
| `eleventy-plugin-blog` | Collections, filters, and the default pages. Two small dependencies, as today | Every site, as a dev dependency |
| `eleventy-blog` (new; the name is free on npm) | The CLI and the studio | Nobody: people run it through `npx`, or add it as a dev dependency for a fixed version |

The reason for two: the studio needs an editor bundle and a server. A
site that only builds should not download them. `npx eleventy-blog`
fetches the CLI on demand, so the plugin stays small.

## Part 1: default pages inside the plugin

Eleventy 3 has `eleventyConfig.addTemplate(path, content, data)`. It
adds a page that has no file on disk. The plugin uses it to supply every
blog page:

| Page | URL (with the default `blogSlug`) |
| --- | --- |
| Post list, paginated | `/blog/`, `/blog/page-2/` |
| Tag list and one page per tag | `/blog/tag/`, `/blog/tag/<slug>/` |
| Category pages | `/blog/category/<slug>/` |
| Year and month archive | `/blog/2026/`, `/blog/2026/07/` |
| Atom feed | `/blog/feed.xml` |

Rules that keep updates safe:

- **Your file wins.** If the site has a template at the same output URL,
  the plugin skips its own. You override one page without touching the
  rest.
- **Turn pages off.** `pages: { calendar: false, feed: false }`.
- **Use your layout.** The default pages render inside `layout` (an
  option), so they look like the rest of the site. Without one, they use
  a plain built-in layout.
- **Whole pages, not partials.** Eleventy 3 cannot include a virtual
  template from Nunjucks, so you override a whole page, not a piece of
  one. Small overridable pieces wait for Eleventy support.
- **`eleventy-blog eject <page>`** copies a default page into the site,
  for people who want full control. After that, updates do not change it.

This part is useful on its own, without the CLI. It ships first.

## Part 2: the CLI

Run with `npx eleventy-blog <command>`. Every command that changes files
prints the change first and asks before writing. `--yes` skips the
question for scripts.

| Command | What it does |
| --- | --- |
| `create <folder>` | Makes a new Eleventy 3 site with the plugin, a layout, one sample post, and a deploy file for Vercel or Netlify |
| `init` | Finds the Eleventy config and input folder, installs the plugin, and adds one `addPlugin` line |
| `new "Title"` | Writes a post with front matter: title, date, slug, `draft: true` |
| `list [--drafts]` | Lists posts with date, status, and tags |
| `publish <post>` | Sets `draft: false` and today's date, unless a date is already set |
| `tag list` | Lists tags with counts, and flags tags that differ only in spelling (`social media`, `social-media`) |
| `tag rename <old> <new>` | Renames a tag in every post, and prints a redirect for the old tag URL |
| `check` | Finds problems before a deploy: missing titles or dates, two posts on one URL, two tags on one URL, broken internal links, missing images |
| `compare [ref]` | Builds an earlier commit and the current tree, and lists pages that moved or changed. This is `scripts/compare-builds.sh` from sielski.uk, made general |
| `update` | Upgrades the plugin, lists what changed, and applies any needed edits after showing them |
| `eject <page>` | Copies a default page into the site |
| `studio` | Starts the local editor (part 3) |

`check` would have caught the sielski.uk bug where three Polish tag pages
were empty: their page URL and their post filter used different slug
rules.

### How `update` works

1. Read the installed and the latest plugin versions.
2. Show the changelog entries between them.
3. Run each version's migration in order. A migration is a small script
   in the plugin, such as "rename the option `blogPaths` to `posts`".
4. Show every file change as a diff, and ask.
5. Run `compare` against the last commit, so the person sees which pages
   changed.

The plugin follows semantic versioning. A migration exists only for a
breaking change.

As built, migrations live in the CLI (`cli/lib/migrations.js`), not in
the plugin: the CLI knows every version, so one place holds them all.
`update` builds the site before it installs, so step 5 compares the old
and new plugin's pages directly instead of building the last commit.

## Part 3: the studio

`npx eleventy-blog studio` starts two things on the person's computer:

- the Eleventy dev server, which shows the real site;
- the studio, a small web app at `http://127.0.0.1:<port>`.

### What the person sees

| Area | Content |
| --- | --- |
| Left | Posts, with drafts first, and a search box |
| Centre | The visual editor: headings, lists, links, quotes, code, and images |
| Right | A form for the front matter: title, date, description, tags (with suggestions from existing tags), draft switch |
| Preview | The post as it looks on the real site, rendered by Eleventy, refreshed on save |

Buttons: **Save** (writes the file), **Publish** (clears the draft flag,
then saves), and **Source** (shows and edits the raw Markdown).

Images: drop an image on the editor. The studio copies it next to the
post, or into the site's image folder, and adds the Markdown link.

### Keeping files clean

People will still edit posts in code editors and review them in git. A
visual editor must not rewrite a whole file when one word changes.

- **Front matter** is edited with a YAML library that keeps comments,
  order, and quoting. Only changed keys change.
- **The body** is converted back to Markdown only when it was edited.
  Untouched posts are never rewritten.
- **Raw HTML blocks**, used in older posts, stay as locked blocks. The
  person edits them in Source view.
- **One formatting style** is stated once (for example `-` for lists,
  `*` for emphasis), so repeated saves do not flip between styles.
- **A test corpus** of real posts, including all of sielski.uk, must
  load and save with no diff.

The [editor trial](EDITOR-TRIAL.md) chose Milkdown. It is the only
candidate that keeps raw HTML, and it keeps the meaning of 250 of 253
posts. On save, the studio merges the edit into the original file, so a
one-word edit changes one line in 236 of 252 posts.

### Safety

The studio writes files on the person's disk, so:

- It listens on `127.0.0.1` only, never on the network.
- It checks the `Host` header, which blocks other websites from reaching
  it through DNS rebinding.
- Each run has a random token in its URL; requests without it fail.
- It writes only inside the site's input folder.
- It never runs `git push` or deploys. Publishing means saving the
  file with `draft: false`. Optional: commit on publish, never push.

### "Made by"

The studio's footer carries one line: "Made by Lukasz Sielski,
sielay.com". npm forbids ads in terminal output, so the CLI prints
none. A local web page is not terminal output.

## Optional: Glue hook

A `publish` hook in the config runs after a post is published:

```js
eleventyConfig.addPlugin(blog, {
  onPublish: async (post) => { /* for example, queue a Glue cross-post */ },
});
```

sielski.uk can use it to queue a cross-post to X through Glue, as the
sites plan suggests. The plugin ships no Glue code; the hook is generic.

## Order of work

Each step ships on its own and is useful without the next.

| Step | Ships | Rough size |
| --- | --- | --- |
| 1 | Default pages inside the plugin (part 1), plugin 0.4 | 2 to 3 days |
| 2 | CLI: `init`, `new`, `list`, `publish`, `check`, `tag` | 3 days |
| 3 | CLI: `compare`, `update`, `eject`, `create` | 2 to 3 days |
| 4 | Editor trial against the test corpus | 1 day |
| 5 | Studio (part 3) | 5 to 7 days |

Eleventy 4 support (issue #11) fits next to step 1, once Eleventy 4
reaches beta.

sielski.uk moves onto each step as it ships. That makes it the live
showcase and the first test of every update.

## Decisions for Lukasz

1. **Two packages or one?** Recommended: two. The plugin stays small for
   sites that only build. If you choose one, every site downloads the
   editor.
2. **Commit on publish?** Recommended: off by default, on with a flag.
   Some people review drafts in git; others do not use git at all.
3. **A hosted version later?** For example, the studio on a server for
   people who never open a terminal. Recommended: not now. Decide after
   the local studio has users. It is the only part with a clear way to
   charge.

## Not in scope

- A hosted CMS, user accounts, or multi-user editing.
- Deploying. The site's existing deploy (Vercel, Netlify, GitHub Pages)
  stays as it is.
- Comments, analytics, or newsletters inside the plugin.
