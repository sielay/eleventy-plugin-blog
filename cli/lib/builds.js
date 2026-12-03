const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { glob } = require("tinyglobby");
const { findConfig, eleventyBin } = require("./site");
const { colour, plural } = require("./ui");

const TEXT = /\.(html?|xml|json|txt|css|js|mjs|svg|md|webmanifest)$/i;

/** Eleventy's error without stack traces or repeats. */
function shortError(text) {
  const lines = String(text)
    .split("\n")
    .map((line) => line.replace(/^\[11ty\]\s?/, ""))
    .filter((line) => line.trim() && !/^\s+at /.test(line) && !/Original error stack trace/.test(line));
  return [...new Set(lines)].slice(0, 8).join("\n");
}

/**
 * Build a site folder into `output` with the site's own Eleventy.
 * @param {string} siteDir folder to build in
 * @param {string} output folder to write to
 * @param {string} [configName] config file name, relative to siteDir
 * @param {string} [bin] Eleventy's command to use; by default the site's own
 * @returns {string|null} null, or a short error
 */
function buildSite(siteDir, output, configName, bin = eleventyBin(siteDir)) {
  if (!bin) return "Eleventy is not installed in this site.";
  const config = configName || (findConfig(siteDir) && path.basename(findConfig(siteDir)));
  const result = spawnSync(process.execPath, [bin, "--quiet", `--output=${output}`, ...(config ? [`--config=${config}`] : [])], {
    cwd: siteDir,
    encoding: "utf8",
  });
  return result.status === 0 ? null : shortError(result.stderr || result.stdout || "The build failed.");
}

/** Text with runs of whitespace collapsed, so reformatting is not a change. */
const squash = (buffer) => buffer.toString("utf8").replace(/\s+/g, " ").trim();

function sameFile(a, b) {
  const left = fs.readFileSync(a);
  const right = fs.readFileSync(b);
  if (left.equals(right)) return true;
  return TEXT.test(a) && squash(left) === squash(right);
}

/** Page addresses, such as /blog/tag/x/ for blog/tag/x/index.html. */
const urlOf = (file) => `/${file.replace(/index\.html$/, "").split(path.sep).join("/")}`;

/** Compare two builds. Returns { removed, added, changed } as output paths. */
async function diffBuilds(before, after) {
  const list = async (dir) => (await glob("**/*", { cwd: dir })).sort();
  const old = await list(before);
  const next = await list(after);
  const nextSet = new Set(next);
  const oldSet = new Set(old);
  return {
    removed: old.filter((file) => !nextSet.has(file)),
    added: next.filter((file) => !oldSet.has(file)),
    changed: old.filter((file) => nextSet.has(file) && !sameFile(path.join(before, file), path.join(after, file))),
  };
}

/** Print a diff from diffBuilds. `since` names the earlier build. */
function printDiff(result, since) {
  if (!result.removed.length && !result.added.length && !result.changed.length) {
    console.log(colour.green(`No pages changed since ${since}.`));
    return;
  }
  const section = (title, files, hint) => {
    if (!files.length) return;
    console.log(`\n${colour.bold(title)}${hint ? colour.dim(` ${hint}`) : ""}`);
    for (const file of files) console.log(`  ${urlOf(file)}`);
  };
  section("Gone", result.removed, "(links to these break; add a redirect if they moved)");
  section("New", result.added);
  section("Changed", result.changed);
  console.log(
    `\n${plural(result.removed.length, "page")} gone, ${result.added.length} new, ${result.changed.length} changed since ${since}. Whitespace-only changes are ignored.`
  );
}

module.exports = { buildSite, shortError, diffBuilds, printDiff, urlOf };
