const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");
const { pathToFileURL } = require("url");
const { glob } = require("tinyglobby");
const { readPost } = require("./frontmatter");

const CONFIG_FILES = [
  "eleventy.config.js",
  "eleventy.config.mjs",
  "eleventy.config.cjs",
  ".eleventy.js",
];

/** Find the Eleventy config file in a folder, or null. */
function findConfig(cwd) {
  const name = CONFIG_FILES.find((file) => fs.existsSync(path.join(cwd, file)));
  return name ? path.join(cwd, name) : null;
}

/** Resolve a package the way the site would, or return null. */
function resolveFromSite(cwd, name) {
  try {
    return createRequire(path.join(cwd, "package.json")).resolve(name);
  } catch {
    return null;
  }
}

/**
 * Load the plugin the site uses. Prefer the site's own copy, so the CLI
 * sees the same options the build sees. Fall back to the copy next to
 * the CLI, then to the repository root during development.
 */
function loadPlugin(cwd) {
  const candidates = [
    resolveFromSite(cwd, "eleventy-plugin-blog"),
    (() => {
      try {
        return require.resolve("eleventy-plugin-blog");
      } catch {
        return null;
      }
    })(),
    path.join(__dirname, "..", "..", "index.js"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return require(candidate);
  }
  return null;
}

/** Import the site's Eleventy. Throws a readable error if it is missing. */
async function loadEleventy(cwd) {
  const resolved = resolveFromSite(cwd, "@11ty/eleventy");
  if (!resolved) {
    throw new Error(
      "Eleventy is not installed here. Run `npm install --save-dev @11ty/eleventy` first."
    );
  }
  return import(pathToFileURL(esmEntry(resolved)).href);
}

/**
 * `require.resolve` returns Eleventy's CommonJS entry, which only
 * exports a stub. Find the package folder and use its `import` entry.
 */
function esmEntry(resolved) {
  let dir = path.dirname(resolved);
  while (dir !== path.dirname(dir)) {
    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest)) {
      const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
      if (pkg.name === "@11ty/eleventy") {
        const root = pkg.exports && pkg.exports["."];
        const entry = (root && (root.import || root.default)) || pkg.main;
        return entry ? path.join(dir, entry) : resolved;
      }
    }
    dir = path.dirname(dir);
  }
  return resolved;
}

const slugFallback = (value) =>
  String(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Load the site's configuration without building it.
 * @returns {Promise<Object>} site with input folder, blog globs, and helpers
 */
async function loadSite(cwd, { configFile } = {}) {
  const configPath = configFile || findConfig(cwd);
  const { Eleventy } = await loadEleventy(cwd);
  const plugin = loadPlugin(cwd);

  const previous = process.cwd();
  process.chdir(cwd);
  try {
    const elev = new Eleventy(undefined, undefined, {
      quietMode: true,
      ...(configPath ? { configPath } : {}),
    });
    await elev.init();
    const input = path.resolve(cwd, elev.directories.input || ".");
    const options = (plugin && plugin.OPTIONS) || null;
    const blogGlobs = options
      ? options.blog
      : ["md", "njk", "html", "liquid"].map((ext) => `./${path.relative(cwd, input) || "."}/blog/**/*.${ext}`);
    // Where new posts go: the fixed part of the first blog glob, such as
    // ./src/posts from ./src/posts/**/*.md.
    const fixedPart = String(blogGlobs[0] || "").split(/[*{[]/)[0].replace(/\/+$/, "");
    const blogDir = fixedPart ? path.resolve(cwd, fixedPart) : path.join(input, "blog");
    const includes = path.resolve(input, elev.directories.includes ? path.relative(elev.directories.input || ".", elev.directories.includes) : "_includes");
    return {
      cwd,
      configPath,
      input,
      includes,
      blogDir,
      blogGlobs,
      blogSlug: (options && options.blogSlug) || "blog",
      pathPrefix: elev.eleventyConfig.config.pathPrefix || "/",
      pluginLoaded: Boolean(options),
      slug: (plugin && plugin.strToSlug) || slugFallback,
      Eleventy,
      plugin,
    };
  } finally {
    process.chdir(previous);
  }
}

/** Read every post file, drafts included, newest first. */
async function readPosts(site) {
  const files = await glob(
    site.blogGlobs.map((pattern) => pattern.replace(/^\.\//, "")),
    { cwd: site.cwd, absolute: true }
  );
  const posts = files.map((file) => readPost(file));
  return posts.sort((a, b) => dateValue(b) - dateValue(a) || a.file.localeCompare(b.file));
}

function dateValue(post) {
  const value = post.data.date || post.data.created || fileDate(post.file);
  const time = value ? new Date(value).getTime() : 0;
  return Number.isNaN(time) ? 0 : time;
}

function fileDate(file) {
  const match = path.basename(file).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

/** Find posts by path, file name, or part of the name. */
function matchPosts(posts, query, cwd) {
  const absolute = path.resolve(cwd, query);
  const exact = posts.filter((post) => post.file === absolute);
  if (exact.length) return exact;
  const lower = query.toLowerCase();
  return posts.filter(
    (post) =>
      path.basename(post.file).toLowerCase().includes(lower) ||
      String(post.data.title || "").toLowerCase().includes(lower)
  );
}

/** Path to the site's Eleventy command-line entry, or null. */
function eleventyBin(cwd) {
  const resolved = resolveFromSite(cwd, "@11ty/eleventy");
  if (!resolved) return null;
  const entry = esmEntry(resolved);
  let dir = path.dirname(entry);
  while (dir !== path.dirname(dir) && !fs.existsSync(path.join(dir, "package.json"))) dir = path.dirname(dir);
  const bin = path.join(dir, "cmd.cjs");
  return fs.existsSync(bin) ? bin : null;
}

module.exports = {
  eleventyBin,
  findConfig,
  loadSite,
  readPosts,
  matchPosts,
  dateValue,
  fileDate,
  resolveFromSite,
  CONFIG_FILES,
};
