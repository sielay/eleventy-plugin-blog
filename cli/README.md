# eleventy-blog

Command-line tool for [eleventy-plugin-blog](https://sielay.github.io/eleventy-plugin-blog/).
Start a blog, write posts, publish drafts, tidy tags, check the site
before you deploy, upgrade the plugin, and edit posts in a browser.

You do not install it. Run it with `npx`. To start a new blog:

```bash
npx eleventy-blog create my-blog
```

To add the blog to an Eleventy site you have, run this in its folder:

```bash
npx eleventy-blog init
```

It needs Node.js 18.3 or later, and Eleventy 3 installed in the site.

## Commands

Command | What it does
------- | ------------
`create <folder>` | Makes a new blog: Eleventy 3, the plugin, a layout, a stylesheet, and a first post. See [Start a new blog](#start-a-new-blog)
`init` | Installs the plugin, adds it to your Eleventy config, and writes a first post if there is none
`new "Title" [--tags a,b]` | Writes a draft post under your blog folder, named after the date and title
`list [--drafts] [--json]` | Lists posts, newest first, with date, status, and title
`publish <post>` | Publishes a draft: removes `draft: true` and sets today's date. `--keep-date` keeps the date
`tag list` | Lists tags with counts, and flags a tag spelled more than one way, such as `Belarus` and `belarus`
`tag rename <old> <new>` | Renames a tag in every post, and tells you which redirect to add
`studio [--open]` | Opens a visual editor for your posts in the browser, with a live preview. See [The studio](#the-studio)
`install` | Adds the studio to your computer, as the `11tystudio` command
`check` | Builds the site into a temporary folder and reports problems: posts with no title, unreadable dates, tags spelled two ways, broken internal links, and missing images. Exits with code 1 on errors, so it can stop a deploy
`compare [commit]` | Builds a commit and your files, and lists pages that are gone, new, or changed. The default commit is `HEAD`. See [Compare builds](#compare-builds)
`update` | Upgrades the plugin, shows what changed, offers any fix your site needs, and lists the pages that changed. See [Upgrade the plugin](#upgrade-the-plugin)
`eject [page\|all]` | Copies a built-in page into your site so you can edit it. With no page, lists them

`<post>` is a path, a file name, or part of the title. If it matches more
than one post, the command lists them and changes nothing.

## The studio

```bash
npx eleventy-blog studio --open
```

To have it as one command, install it, then run `11tystudio` in your
site. Outside a site, it opens the last one you used:

```bash
npx eleventy-blog install
11tystudio
```

On macOS and Linux, the installer also adds `~/11tystudio`.

The studio runs on your computer only. It shows your posts, a visual
editor, a form for the title, date, description, tags, and draft flag,
and a preview from Eleventy's own dev server.

- **Your files stay clean.** On save, the studio merges your edit into
  the original file, so lines you did not touch keep their exact
  formatting. Front matter you did not edit keeps its bytes.
- **Format from the toolbar.** Text style (paragraph or heading), bold,
  italic, strikethrough, inline code, link, bulleted and numbered lists,
  quote, code block, divider, image, undo, and redo. Buttons show what
  applies at the cursor. Press Ctrl+K (⌘K on a Mac) to add or change a
  link; Markdown shortcuts such as `## ` and `**bold**` also work.
- **Posts the editor would change open in Source view.** Some Markdown,
  such as unusual list indentation, reads differently in a visual
  editor. The studio checks each post when it opens it, and shows those
  as plain Markdown instead.
- **Drop images into a post.** They are saved next to your posts in
  `images/`. Change this with `--images <folder>` and `--images-url
  <prefix>`, and make sure Eleventy copies that folder, for example with
  `addPassthroughCopy`.
- **Dictate.** Press **Dictate** and speak. See [Dictation](#dictation).
- **Ask Claude for corrections.** See [Corrections from Claude](#corrections-from-claude).
- **Your files stay on your computer.** The studio sends a post to Claude
  only when you ask for corrections, and your browser handles audio only
  when you dictate. It listens on `127.0.0.1`
  only, needs the private address it prints, and never commits, pushes,
  or deploys. Publish sets `draft` off and today's date, then saves.
- **It will not overwrite outside edits.** If a file changed on disk since
  you opened it, saving stops and asks you to reload it.

Studio options: `--port <number>`, `--no-preview`, `--open`,
`--claude-model <name>`.

### Dictation

Choose a language, press **Dictate**, and speak. Your words appear at
the cursor, in the visual editor or Source view. Say "new paragraph" to
start one. Press **Stop**, then **Tidy with Claude** to fix punctuation
and filler words; you accept or dismiss each change.

It uses the browser's own speech recognition, in Chrome and Safari.
The browser may send the audio to its maker's speech service; the studio
says so when it listens. The studio keeps no audio.

The studio opens on port 11780 when it is free, so the browser remembers
that you allowed the microphone.

### Corrections from Claude

Press **Claude**, say what to look for, and press **Ask for corrections**.
Each correction shows the old text, the new text, and the reason. Accept
or dismiss each one. Accepted corrections are unsaved edits until you
press **Save**.

Press **Suggest description and tags** to have Claude write the
description and choose tags from the post. It prefers tags your blog
already uses, in your spelling, and marks new ones. Accept the ones you
want.

It uses your own Claude subscription through
[Claude Code](https://claude.com/claude-code). Install it, then sign in:

```bash
claude auth login
```

The studio never sees your sign-in, and it does not use an API key, even
if `ANTHROPIC_API_KEY` is set. Claude gets the post's title,
description, tags, and text, and your list of tags, with no access to your files. Requests count
towards your plan's limits. `--claude-model sonnet` picks a model.

The editor is [Milkdown](https://milkdown.dev/). The choice and its
test results are in the
[editor trial](https://github.com/sielay/eleventy-plugin-blog/blob/master/docs/EDITOR-TRIAL.md).

## Start a new blog

```bash
npx eleventy-blog create my-blog --title "My blog" --url https://example.com --host vercel
```

You get a site that builds as it is: the plugin's post list, tag pages,
and archive inside a simple layout, a home page with the newest posts, a
first post, and a `README.md` with the commands. Then:

```bash
cd my-blog
npm start          # the site, at http://localhost:8080
npm run studio     # the editor
```

Option | What it does
------ | ------------
`--title <text>` | The site's name. The default comes from the folder name
`--url <address>` | Your site's address. Adds an Atom feed
`--host vercel\|netlify` | Adds `vercel.json` or `netlify.toml`, so the host builds the site
`--no-install` | Skips `npm install`

## Upgrade the plugin

```bash
npx eleventy-blog update
```

1. Shows the changelog between your version and the latest, with
   breaking changes highlighted.
2. Asks, then installs the new version with your package manager, as the
   same kind of dependency.
3. If a breaking change needs a fix in your site, shows the edit and
   asks. For example, a site with its own `/blog/` page gets
   `pages: false`, so the plugin keeps out of its way.
4. Builds the site, and lists every page that is gone, new, or changed
   since the old version.

`--to <version>` upgrades to a version other than the latest.

## Compare builds

```bash
npx eleventy-blog compare          # your files against the last commit
npx eleventy-blog compare main     # against another branch or commit
```

It checks out the commit in a temporary folder, builds both, and lists
the pages by URL. A page under **Gone** breaks links to it, so add a
redirect if it moved. Whitespace-only changes do not count. `--json`
prints the lists for scripts. The commit builds with the packages
installed today; after an upgrade, `update` makes this comparison for
you.

## Changes are shown first

Every command that changes files prints the change and asks before it
writes. Pass `--yes` to apply without asking, for example in a script.
Without a terminal and without `--yes`, nothing changes.

Front matter edits keep your comments, key order, and list style. Only
the keys the command touches change.

## Options

Option | What it does
------ | ------------
`--cwd <folder>` | Run in another folder
`--yes`, `-y` | Apply changes without asking
`--help`, `-h` | Show help

## Use in CI

```yaml
- run: npx eleventy-blog check
```

## Made by

Made by [Lukasz Sielski](https://sielay.com). MIT licence. If the tool
saves you time, you can [support me on Ko-fi](https://ko-fi.com/K3E32BRVZQ).
