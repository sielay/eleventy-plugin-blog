#!/usr/bin/env node
// 11tystudio [folder] [options]: open the studio. Short for
// `eleventy-blog studio --open`, from any folder inside the site.
// Outside a site, it opens the last site used.
const fs = require("fs");
const os = require("os");
const path = require("path");

const CONFIGS = [".eleventy.js", "eleventy.config.js", "eleventy.config.mjs", "eleventy.config.cjs", "eleventy.config.ts"];

const LAST = path.join(os.homedir(), ".config", "11tystudio", "last-site");

function lastSite() {
  try {
    return siteAbove(fs.readFileSync(LAST, "utf8").trim());
  } catch {
    return null;
  }
}

function remember(site) {
  try {
    fs.mkdirSync(path.dirname(LAST), { recursive: true });
    fs.writeFileSync(LAST, `${site}\n`);
  } catch {} // only a convenience
}

/** The nearest folder, at or above `from`, with an Eleventy config. */
function siteAbove(from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (CONFIGS.some((name) => fs.existsSync(path.join(dir, name)))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("Usage: 11tystudio [folder] [--port <number>] [--no-preview] [--claude-model <name>]\n\nOpens the blog studio in your browser, for the site in this folder,\nor the last site you used.");
} else {
  const named = args.length && !args[0].startsWith("-") ? args.shift() : null;
  const folder = path.resolve(named || ".");
  const site = siteAbove(folder) || (named ? null : lastSite());
  if (!site) {
    console.error(`No Eleventy site in ${folder}. Go to your site's folder, or run: 11tystudio <folder>`);
    process.exitCode = 1;
  } else {
    remember(site);
    process.argv = [...process.argv.slice(0, 2), "studio", "--open", "--cwd", site, ...args];
    require("./eleventy-blog.js");
  }
}
