const path = require("path");
const { loadSite, readPosts, dateValue } = require("../site");
const { colour, printTable, plural } = require("../ui");

const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

module.exports = async function list(args) {
  const site = await loadSite(args.cwd);
  let posts = await readPosts(site);
  if (args.drafts) posts = posts.filter((post) => post.data.draft);

  if (args.json) {
    const rows = posts.map((post) => ({
      file: path.relative(args.cwd, post.file),
      title: post.data.title || null,
      date: dateValue(post) ? new Date(dateValue(post)).toISOString().slice(0, 10) : null,
      draft: Boolean(post.data.draft),
      tags: [].concat(post.data.tags || []),
    }));
    console.log(JSON.stringify(rows, null, 2));
    return 0;
  }

  if (!posts.length) {
    console.log(args.drafts ? "No drafts." : `No posts in ${path.relative(args.cwd, site.blogDir) || "."}.`);
    return 0;
  }
  printTable(
    posts.map((post) => [
      dateValue(post) ? new Date(dateValue(post)).toISOString().slice(0, 10) : "no date   ",
      post.data.draft ? colour.yellow("draft") : colour.green("live "),
      post.data.title ? shorten(String(post.data.title), 60) : colour.red("(no title)"),
      colour.dim(path.relative(args.cwd, post.file)),
    ])
  );
  const drafts = posts.filter((post) => post.data.draft).length;
  console.log(colour.dim(`\n${plural(posts.length, "post")}, ${plural(drafts, "draft")}`));
  return 0;
};
