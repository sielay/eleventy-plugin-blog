const fs = require("fs");
const os = require("os");
const path = require("path");
const { loadSite, readPosts, dateValue, fileDate } = require("../site");
const { groupTags } = require("./tag");
const { yamlError } = require("../frontmatter");
const { colour, plural } = require("../ui");

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

/** Does a site path exist in the build output? */
function existsInOutput(outDir, urlPath) {
  const clean = decodeURIComponent(urlPath.split(/[?#]/)[0]);
  const target = path.join(outDir, clean);
  if (!target.startsWith(outDir)) return true; // outside the site; not ours to judge
  return [target, path.join(target, "index.html"), `${target}.html`].some(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()
  );
}

/** Find internal links and images that point at nothing. */
function findBrokenLinks(outDir, pathPrefix) {
  const prefix = pathPrefix.replace(/\/+$/, "");
  const problems = [];
  for (const file of walk(outDir).filter((f) => f.endsWith(".html"))) {
    const html = fs.readFileSync(file, "utf8");
    const pageUrl = `/${path.relative(outDir, file).split(path.sep).join("/")}`;
    for (const match of html.matchAll(/\s(href|src)=["']([^"']+)["']/g)) {
      const [, attr, raw] = match;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw)) continue; // external, mailto, data, anchors
      let resolved = new URL(raw, `http://site${pageUrl}`).pathname;
      if (prefix && resolved.startsWith(prefix)) resolved = resolved.slice(prefix.length) || "/";
      if (!existsInOutput(outDir, resolved)) {
        problems.push({
          page: pageUrl.replace(/index\.html$/, ""),
          kind: attr === "src" ? "missing file" : "broken link",
          target: raw,
        });
      }
    }
  }
  return problems;
}

module.exports = async function check(args) {
  const site = await loadSite(args.cwd);
  const posts = await readPosts(site);
  const errors = [];
  const warnings = [];

  // Front matter.
  for (const post of posts) {
    const where = path.relative(args.cwd, post.file);
    if (!post.data.title) errors.push(`${where}: no title`);
    const yaml = yamlError(post);
    if (yaml) warnings.push(`${where}: front matter is not strict YAML, so eleventy-blog cannot edit it: ${yaml}`);
    if (!post.data.date && !post.data.created && !fileDate(post.file)) {
      warnings.push(`${where}: no date in front matter or file name, so Eleventy uses the file's modified time`);
    } else if (!dateValue(post)) {
      errors.push(`${where}: the date cannot be read`);
    }
  }

  // Tags that land on the same page under different spellings.
  for (const group of groupTags(site, posts)) {
    if (!group.slug) {
      errors.push(`A tag has no usable letters, so it has no page: ${[...group.spellings.keys()].join(", ")}`);
    } else if (group.spellings.size > 1) {
      warnings.push(
        `Tag "${group.slug}" is spelled ${group.spellings.size} ways: ${[...group.spellings.keys()].join(", ")}. ` +
          `Run: eleventy-blog tag rename "<spelling>" "<one spelling>"`
      );
    }
  }

  // Build into a temporary folder, then look for broken links.
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "eleventy-blog-check-"));
  const previous = process.cwd();
  process.chdir(args.cwd);
  try {
    const elev = new site.Eleventy(undefined, outDir, {
      quietMode: true,
      ...(site.configPath ? { configPath: site.configPath } : {}),
    });
    elev.disableLogger?.();
    await elev.write();
    for (const problem of findBrokenLinks(outDir, site.pathPrefix)) {
      errors.push(`${problem.page}: ${problem.kind} ${problem.target}`);
    }
  } catch (error) {
    let cause = error;
    while (cause.originalError || cause.cause) cause = cause.originalError || cause.cause;
    errors.push(`The build failed: ${cause.message}`);
  } finally {
    process.chdir(previous);
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  const drafts = posts.filter((post) => post.data.draft).length;
  warnings.forEach((line) => console.log(`${colour.yellow("warning")} ${line}`));
  errors.forEach((line) => console.log(`${colour.red("error")}   ${line}`));
  console.log(
    `\n${plural(posts.length, "post")} (${plural(drafts, "draft")}): ` +
      (errors.length ? colour.red(plural(errors.length, "error")) : colour.green("no errors")) +
      `, ${plural(warnings.length, "warning")}`
  );
  return errors.length ? 1 : 0;
};

module.exports.findBrokenLinks = findBrokenLinks;
