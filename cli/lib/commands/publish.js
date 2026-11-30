const path = require("path");
const { loadSite, readPosts, matchPosts } = require("../site");
const { serialisePost, writePost, touch } = require("../frontmatter");
const { colour, confirm, printChange } = require("../ui");

function today() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = async function publish(args) {
  const query = args.positionals.join(" ").trim();
  if (!query) {
    console.error(colour.red("Name the post: eleventy-blog publish <file or part of its name>"));
    return 1;
  }
  const site = await loadSite(args.cwd);
  const posts = await readPosts(site);
  const matches = matchPosts(posts, query, args.cwd);
  if (matches.length === 0) {
    console.error(colour.red(`No post matches "${query}". Run eleventy-blog list to see them.`));
    return 1;
  }
  if (matches.length > 1) {
    console.error(colour.red(`"${query}" matches ${matches.length} posts. Be more specific:`));
    matches.forEach((post) => console.error(`  ${path.relative(args.cwd, post.file)}`));
    return 1;
  }

  const post = matches[0];
  if (!post.data.draft) {
    console.log(`${path.relative(args.cwd, post.file)} is already published.`);
    return 0;
  }
  try {
    touch(post);
  } catch (error) {
    console.error(colour.red(error.message));
    return 1;
  }
  post.doc.delete("draft");
  if (!args["keep-date"]) post.doc.set("date", today());
  const after = serialisePost(post);
  printChange(path.relative(args.cwd, post.file), post.text, after);
  if (!(await confirm("Publish this post?", args))) return 1;
  writePost(post);
  console.log(colour.green("Published. It appears on the next build."));
  return 0;
};
