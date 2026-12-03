const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { colour, confirm } = require("../ui");
const { newPostText } = require("../frontmatter");

const shell = process.platform === "win32";
const OWN_VERSION = require("../../package.json").version;

/** Latest version of a package within a range, or the fallback when offline. */
function versionOf(spec, fallback) {
  const result = spawnSync("npm", ["view", spec, "version", "--json"], { encoding: "utf8", shell });
  if (result.status !== 0) return fallback;
  try {
    const value = JSON.parse(result.stdout);
    return Array.isArray(value) ? value[value.length - 1] : value;
  } catch {
    return fallback;
  }
}

const slugify = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "my-blog";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Every file of a new site, as { path: text }.
 * @param {Object} options { name, title, url, host, versions }
 */
function siteFiles({ name, title, url, host, versions }) {
  const feed = url
    ? `    feed: { url: ${JSON.stringify(url.replace(/\/+$/, ""))}, title: ${JSON.stringify(title)} },\n`
    : `    // Add an Atom feed by setting your site's address:\n    // feed: { url: "https://example.com", title: ${JSON.stringify(title)} },\n`;
  const files = {
    "package.json": `${JSON.stringify(
      {
        name,
        private: true,
        type: "module",
        scripts: {
          start: "eleventy --serve",
          build: "eleventy",
          studio: "eleventy-blog studio --open",
        },
        devDependencies: {
          "@11ty/eleventy": `^${versions.eleventy}`,
          "eleventy-blog": `^${versions.cli}`,
          "eleventy-plugin-blog": `^${versions.plugin}`,
        },
      },
      null,
      2
    )}\n`,
    "eleventy.config.js": `import blog from "eleventy-plugin-blog";

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(blog, {
    layout: "base.njk",
    blogPostTemplate: "post.njk",
${feed}  });

  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/blog/images");
  eleventyConfig.addGlobalData("site", { title: ${JSON.stringify(title)} });
}

export const config = {
  dir: { input: "src" },
};
`,
    "src/_includes/base.njk": `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{% if title %}{{ title }} · {% endif %}{{ site.title }}</title>
  <link rel="stylesheet" href="/assets/style.css">
${url ? '  <link rel="alternate" type="application/atom+xml" href="/blog/feed.xml" title="{{ site.title }}">\n' : ""}</head>
<body>
  <header class="top">
    <a class="brand" href="/">{{ site.title }}</a>
    <nav>
      <a href="/blog/">Posts</a>
      <a href="/blog/tag/">Tags</a>
${url ? '      <a href="/blog/feed.xml">Feed</a>\n' : ""}    </nav>
  </header>
  <main>
    {{ content | safe }}
  </main>
</body>
</html>
`,
    "src/_includes/post.njk": `---
layout: base.njk
---
<article class="post">
  <h1>{{ title }}</h1>
  <p class="meta">
    <time datetime="{{ page.date | blog_dateformat('YYYY-MM-DD') }}">{{ page.date | blog_dateformat('D MMMM YYYY') }}</time>
    {%- for tag in tags %} · <a href="/blog/tag/{{ tag | blog_slug }}/">{{ tag }}</a>{% endfor %}
  </p>
  {{ content | safe }}
</article>
`,
    "src/index.njk": `---
layout: base.njk
---
<h1>{{ site.title }}</h1>
<p>Welcome. The newest posts are below; all of them are on the <a href="/blog/">posts page</a>.</p>
<ul class="blog-post-list">
{%- for post in collections.blog_flat | blog_top_n(5) %}
  <li>
    <time datetime="{{ post.date | blog_dateformat('YYYY-MM-DD') }}">{{ post.date | blog_dateformat('D MMMM YYYY') }}</time>
    <a href="{{ post.url }}">{{ post.data.title }}</a>
  </li>
{%- endfor %}
</ul>
`,
    "src/assets/style.css": `:root {
  --bg: #fbfaf7;
  --fg: #1d1c1a;
  --muted: #5f5b54;
  --accent: #b4412f;
  --line: #e2ddd3;
  --code-bg: #f0ede6;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #161514; --fg: #ecebe8; --muted: #a8a39a; --accent: #f08a6e; --line: #34312c; --code-bg: #24221f; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 18px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; }
a { color: var(--accent); }
main, .top { max-width: 42rem; margin: 0 auto; padding: 0 1rem; }
.top { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; justify-content: space-between; align-items: baseline; padding-top: 1.25rem; padding-bottom: 1.25rem; border-bottom: 1px solid var(--line); }
.brand { font-weight: 700; color: var(--fg); text-decoration: none; }
.top nav { display: flex; gap: 1rem; }
.top nav a { color: var(--muted); text-decoration: none; }
h1 { line-height: 1.2; }
img { max-width: 100%; height: auto; }
code { background: var(--code-bg); padding: 0.1em 0.3em; border-radius: 4px; }
pre { background: var(--code-bg); padding: 1rem; border-radius: 8px; overflow-x: auto; }
pre code { padding: 0; background: none; }
blockquote { margin-left: 0; padding-left: 1rem; border-left: 3px solid var(--line); color: var(--muted); }
.post .meta, .blog-post-list time { color: var(--muted); font-size: 0.9rem; }
.blog-post-list, .blog-tag-list { list-style: none; padding: 0; }
.blog-post-list li, .blog-tag-list li { padding: 0.5rem 0; border-bottom: 1px solid var(--line); }
.blog-post-list time { display: block; }
.blog-pager { display: flex; justify-content: space-between; gap: 1rem; margin: 1.5rem 0; color: var(--muted); }
`,
    [`src/blog/${today()}-hello.md`]: newPostText({
      title: "Hello",
      date: today(),
      tags: ["welcome"],
      draft: false,
      body: `
This is the first post. Edit it in the studio:

\`\`\`bash
npm run studio
\`\`\`

Or write a new one with \`npx eleventy-blog new "Title"\`.
`,
    }),
    ".gitignore": "node_modules/\n_site/\n.DS_Store\n",
    "README.md": `# ${title}

A blog built with [Eleventy](https://www.11ty.dev/) and [eleventy-plugin-blog](https://sielay.github.io/eleventy-plugin-blog/).

| Command | What it does |
| --- | --- |
| \`npm start\` | Serves the site at http://localhost:8080 and rebuilds on save |
| \`npm run studio\` | Opens the visual editor for posts |
| \`npm run build\` | Builds the site into \`_site/\` |
| \`npx eleventy-blog new "Title"\` | Writes a new draft post |
| \`npx eleventy-blog check\` | Finds broken links and other problems before you deploy |
| \`npx eleventy-blog update\` | Upgrades the plugin |

Posts live in \`src/blog/\`. The plugin adds the post list, tag pages, archive${url ? ", and feed" : ""}.
`,
  };
  if (host === "vercel") {
    files["vercel.json"] = `${JSON.stringify({ buildCommand: "npm run build", outputDirectory: "_site" }, null, 2)}\n`;
  } else if (host === "netlify") {
    files["netlify.toml"] = `[build]\n  command = "npm run build"\n  publish = "_site"\n`;
  }
  return files;
}

module.exports = async function create(args) {
  const folder = args.positionals[0];
  if (!folder) {
    console.error(colour.red('Name the folder for the new site: npx eleventy-blog create my-blog'));
    return 1;
  }
  const host = args.host || "none";
  if (!["vercel", "netlify", "none"].includes(host)) {
    console.error(colour.red("--host must be vercel, netlify, or none."));
    return 1;
  }
  if (args.url && !/^https?:\/\//.test(args.url)) {
    console.error(colour.red("--url must start with https:// or http://"));
    return 1;
  }
  const dir = path.resolve(args.cwd, folder);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) {
    console.error(colour.red(`${folder} is not empty. Choose a new folder name.`));
    return 1;
  }

  const name = slugify(path.basename(dir));
  const title = args.title || path.basename(dir).replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  const versions = {
    eleventy: versionOf("@11ty/eleventy@^3", "3.1.2"),
    plugin: versionOf("eleventy-plugin-blog", "0.5.0"),
    cli: OWN_VERSION,
  };
  const files = siteFiles({ name, title, url: args.url, host, versions });

  console.log(`A new blog in ${colour.bold(path.relative(args.cwd, dir) || ".")}:\n`);
  for (const file of Object.keys(files)) console.log(`  ${file}`);
  console.log("");
  if (!(await confirm("Create these files?", args))) return 0;
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }

  let installed = false;
  if (!args["no-install"] && (await confirm("Install the packages with npm now?", args))) {
    installed = spawnSync("npm", ["install"], { cwd: dir, stdio: "inherit", shell }).status === 0;
    if (!installed) console.log(colour.yellow("npm install failed. Run it again in the new folder."));
  }

  const cd = path.relative(args.cwd, dir) || ".";
  console.log(colour.green("\nYour blog is ready. Next:"));
  console.log(`  cd ${cd}`);
  if (!installed) console.log("  npm install");
  console.log("  npm start          # the site, at http://localhost:8080");
  console.log("  npm run studio     # the editor");
  if (!args.url) console.log(colour.dim("Add a feed later: set feed.url in eleventy.config.js."));
  if (host === "none") console.log(colour.dim("To deploy, create the site with --host vercel or --host netlify, or point any static host at _site/."));
  return 0;
};

Object.assign(module.exports, { siteFiles, slugify });
