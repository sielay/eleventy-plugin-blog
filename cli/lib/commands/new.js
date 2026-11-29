const fs = require("fs");
const path = require("path");
const { loadSite } = require("../site");
const { newPostText } = require("../frontmatter");
const { colour } = require("../ui");

function today() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = async function newPost(args) {
  const title = args.positionals.join(" ").trim();
  if (!title) {
    console.error(colour.red('Give the post a title: eleventy-blog new "My first post"'));
    return 1;
  }
  const site = await loadSite(args.cwd);
  const dir = args.dir ? path.resolve(args.cwd, args.dir) : site.blogDir;
  const date = today();
  const slug = site.slug(title.toLowerCase()) || "post";
  const file = path.join(dir, `${date}-${slug}.md`);
  if (fs.existsSync(file)) {
    console.error(colour.red(`${path.relative(args.cwd, file)} already exists.`));
    return 1;
  }
  const tags = args.tags ? args.tags.split(",").map((tag) => tag.trim()).filter(Boolean) : [];
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, newPostText({ title, date, tags, draft: true, body: "\n" }));
  console.log(`${colour.green("Created")} ${path.relative(args.cwd, file)} ${colour.dim("(draft)")}`);
  console.log(colour.dim(`Publish it with: eleventy-blog publish ${slug}`));
  return 0;
};
