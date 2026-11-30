const path = require("path");
const YAML = require("yaml");
const { loadSite, readPosts } = require("../site");
const { serialisePost, writePost, touch } = require("../frontmatter");
const { colour, confirm, printChange, printTable, plural } = require("../ui");

const tagsOf = (post) => [].concat(post.data.tags || []).map(String);

/** Group tags by the slug the plugin gives them. */
function groupTags(site, posts) {
  const bySlug = new Map();
  for (const post of posts) {
    for (const tag of tagsOf(post)) {
      const slug = site.slug(tag.toLowerCase());
      const entry = bySlug.get(slug) || { slug, spellings: new Map(), count: 0 };
      entry.count += 1;
      entry.spellings.set(tag, (entry.spellings.get(tag) || 0) + 1);
      bySlug.set(slug, entry);
    }
  }
  return [...bySlug.values()].sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
}

async function listTags(site, posts) {
  const groups = groupTags(site, posts);
  if (!groups.length) {
    console.log("No tags.");
    return 0;
  }
  printTable(
    groups.map((group) => [
      group.count,
      group.slug,
      group.spellings.size > 1
        ? colour.yellow(`spelled ${group.spellings.size} ways: ${[...group.spellings.keys()].join(", ")}`)
        : "",
    ])
  );
  return 0;
}

async function renameTag(args, site, posts) {
  const [from, to] = args.positionals.slice(1);
  if (!from || !to) {
    console.error(colour.red('Usage: eleventy-blog tag rename "old tag" "new tag"'));
    return 1;
  }
  const fromSlug = site.slug(from.toLowerCase());
  const changed = [];
  for (const post of posts) {
    const tags = tagsOf(post);
    if (!tags.some((tag) => site.slug(tag.toLowerCase()) === fromSlug)) continue;
    const next = [];
    for (const tag of tags) {
      const value = site.slug(tag.toLowerCase()) === fromSlug ? to : tag;
      if (!next.includes(value)) next.push(value);
    }
    if (next.length === tags.length && next.every((value, i) => value === tags[i])) continue;
    try {
      touch(post);
    } catch (error) {
      console.log(colour.yellow(`Skipped: ${error.message}`));
      continue;
    }
    const node = post.doc.get("tags", true);
    if (YAML.isSeq(node)) {
      // Edit only the matching items, in place, so every other tag keeps
      // its quoting and the list keeps its style.
      const kept = [];
      for (const item of node.items) {
        const value = YAML.isScalar(item) ? String(item.value) : String(item);
        if (site.slug(value.toLowerCase()) !== fromSlug) {
          kept.push(item);
        } else if (!kept.some((other) => YAML.isScalar(other) && other.value === to)) {
          if (YAML.isScalar(item)) item.value = to;
          kept.push(YAML.isScalar(item) ? item : post.doc.createNode(to));
        }
      }
      node.items = kept;
    } else {
      post.doc.set("tags", next);
    }
    changed.push(post);
  }
  if (!changed.length) {
    console.log(`No post uses the tag "${from}".`);
    return 0;
  }
  for (const post of changed) {
    printChange(path.relative(args.cwd, post.file), post.text, serialisePost(post));
  }
  if (!(await confirm(`Rename the tag in ${plural(changed.length, "post")}?`, args))) return 1;
  changed.forEach(writePost);
  const toSlug = site.slug(to.toLowerCase());
  console.log(colour.green(`Renamed in ${plural(changed.length, "post")}.`));
  if (toSlug !== fromSlug) {
    console.log(`The tag page moves. Add a redirect from /${site.blogSlug}/tag/${fromSlug}/ to /${site.blogSlug}/tag/${toSlug}/`);
  }
  return 0;
}

module.exports = async function tag(args) {
  const action = args.positionals[0] || "list";
  const site = await loadSite(args.cwd);
  const posts = await readPosts(site);
  if (action === "list") return listTags(site, posts);
  if (action === "rename") return renameTag(args, site, posts);
  console.error(colour.red(`Unknown tag action "${action}". Use list or rename.`));
  return 1;
};

module.exports.groupTags = groupTags;
