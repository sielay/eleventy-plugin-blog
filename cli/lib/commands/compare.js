const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { findConfig, eleventyBin } = require("../site");
const { buildSite, diffBuilds, printDiff } = require("../builds");
const { colour } = require("../ui");

const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8" });

module.exports = async function compare(args) {
  const cwd = args.cwd;
  const ref = args.positionals[0] || "HEAD";
  const top = git(cwd, "rev-parse", "--show-toplevel");
  if (top.status !== 0) {
    console.error(colour.red("compare needs a Git repository: it builds an earlier commit next to your files."));
    return 1;
  }
  if (git(cwd, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`).status !== 0) {
    console.error(colour.red(`No commit called "${ref}".`));
    return 1;
  }
  const root = fs.realpathSync(top.stdout.trim());
  const relative = path.relative(root, fs.realpathSync(cwd));
  const configPath = findConfig(cwd);
  const configName = configPath ? path.basename(configPath) : null;

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "eleventy-blog-compare-"));
  const baseRoot = path.join(work, "base-src");
  try {
    const added = git(root, "worktree", "add", "--quiet", "--detach", baseRoot, ref);
    if (added.status !== 0) {
      console.error(colour.red(`Could not check out ${ref}: ${added.stderr.trim()}`));
      return 1;
    }
    const baseSite = path.join(baseRoot, relative);
    // The old commit builds with today's installed packages.
    const manifest = (dir) => {
      try {
        return fs.readFileSync(path.join(dir, "package.json"), "utf8");
      } catch {
        return "";
      }
    };
    const packagesChanged = manifest(baseSite) !== manifest(cwd);
    // Use the site's installed packages for the old commit too.
    for (const dir of new Set([path.join(cwd, "node_modules"), path.join(root, "node_modules")])) {
      const target = path.join(baseRoot, path.relative(root, dir));
      if (fs.existsSync(dir) && !fs.existsSync(target)) fs.symlinkSync(dir, target, "dir");
    }

    console.log(colour.dim(`Building ${ref}…`));
    // Build the old commit with the Eleventy installed today.
    const beforeError = buildSite(baseSite, path.join(work, "before"), configName, eleventyBin(cwd));
    if (beforeError) {
      console.error(colour.red(`The build of ${ref} failed:\n${beforeError}`));
      if (packagesChanged) {
        console.error("Your packages changed since then, and the old commit builds with today's packages. After an upgrade, `eleventy-blog update` compares the pages for you.");
      }
      return 1;
    }
    console.log(colour.dim("Building your files…"));
    const afterError = buildSite(cwd, path.join(work, "after"), configName);
    if (afterError) {
      console.error(colour.red(`The build of your files failed:\n${afterError}`));
      return 1;
    }

    const result = await diffBuilds(path.join(work, "before"), path.join(work, "after"));
    if (args.json) console.log(JSON.stringify(result, null, 2));
    else printDiff(result, ref);
    return 0;
  } finally {
    git(root, "worktree", "remove", "--force", baseRoot);
    fs.rmSync(work, { recursive: true, force: true });
  }
};

