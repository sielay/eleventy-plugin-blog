# Editor trial for the studio

**Run**: 29 Nov 2026 · **Corpus**: 251 sielski.uk posts and 2 project
news posts (253 in all) · **Result**: Milkdown, with a merge step on save

## Question

Which visual Markdown editor can the studio use without damaging posts?
The design sets the rule: a post must load and save without changes it
did not ask for.

## How it was tested

Two scripts in [`studio/trial/`](../studio/trial). They run each editor
in a simulated browser (jsdom) in Node.js.

- `run.js` loads each post body into each editor and reads it straight
  back, with no edit.
- `merge.js` adds one word to the first paragraph inside Milkdown, then
  writes the post back in two ways and counts the lines that changed.

Run them from `studio/trial/`:

```
npm install
node run.js <posts folder> [more folders]
node merge.js <posts folder> [more folders]
```

## Result 1: load and save with no edit

| Editor | Same bytes | Same rendered HTML | Raw HTML kept | Crashes |
| --- | --- | --- | --- | --- |
| **Milkdown 7.23** | 163 / 253 | **250 / 253** | **5 / 5** | 0 |
| Toast UI Editor 3.2 | 165 / 253 | 240 / 253 | 0 / 5 | 0 |
| TipTap 3.35, official Markdown | 166 / 253 | 232 / 253 | 0 / 5 | 0 |
| TipTap 3.35, `tiptap-markdown` 0.9 | 127 / 253 | 207 / 253 | 0 / 5 | 0 |

"Same rendered HTML" renders both versions with markdown-it, the
renderer sielski.uk uses, and compares the output.

- **Raw HTML decides it.** Five posts hold HTML written by hand, such as
  `<div class="review">` in the 1999 post. Every editor except Milkdown
  deletes it.
- **Milkdown's 3 misses** are lists with unusual indentation in old
  posts, for example list items that start with a space. Milkdown reads
  them as a different list shape.
- **No editor keeps the bytes** of about one post in three. They change
  list markers (`-` to `*`), spacing, and escaping, but not meaning.

## Result 2: edit one word, then save

| Save method | Posts where only 1 line changes | Most lines changed |
| --- | --- | --- |
| Save the editor's Markdown as is | 177 / 252 | 369 |
| **Merge the edit into the original** | **236 / 252** | 15, plus one outlier |

The merge is a three-way merge of the original file, the editor's
output before the edit, and its output after the edit. Lines the person
did not touch keep their original bytes.

- It works on Markdown blocks (text between blank lines) first, then on
  lines inside a changed block.
- A safety check renders each merged region. If the merge would change
  what the region means, the studio takes the editor's version of that
  region instead.
- 15 posts change 2 to 15 lines, where the edit sits next to a
  formatting change. The one outlier (369 lines) is a post Milkdown
  misreads, which the rule below covers.

## What the studio does

1. **Use Milkdown** (`@milkdown/kit`, CommonMark and GFM presets).
2. **Merge on save**, as above. Never write the editor's output straight
   to the file.
3. **Check every post on open.** Load it, read it back, and compare the
   rendered HTML. If it differs, as for 3 of 253 posts here, open the post
   in Source view and say why.
4. **Untouched posts are never written.** Saving with no edit does
   nothing.

## Not tested yet

- Bundle size in the browser. On disk, Milkdown with its dependencies
  takes 8.6 MB of `node_modules`; the built bundle is what matters, and it
  is measured when the studio is built.
- Typing in a real browser. The trial edits through ProseMirror's API,
  not with keystrokes.
- MDXEditor, which needs React. It was left out to keep the studio free of
  a framework.
