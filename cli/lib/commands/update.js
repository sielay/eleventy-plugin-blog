const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { resolveFromSite, loadSite, findConfig } = require("../site");
const { buildSite, diffBuilds, printDiff } = require("../builds");
const { MIGRATIONS } = require("../migrations");
const { colour, confirm, printChange } = require("../ui");

const PLUGIN = "eleventy-plugin-blog";
const shell = process.platform === "win32";

/** Compare two versions such as 0.4.0 and 0.10.1. Pre-release tags sort first. */
function compareVersions(a, b) {
  const parse = (v) => {
    const [main, pre] = String(v).replace(/^v/, "").split("-");
    return { parts: main.split(".").map(Number), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = (x.parts[i] || 0) - (y.parts[i] || 0);
    if (diff) return Math.sign(diff);
  }
  if (x.pre && !y.pre) return -1;
  if (!x.pre && y.pre) return 1;
  return 0;
}

/**
 * Changelog sections after `from`, up to and including `to`, newest first.
 * @returns {{version: string, text: string}[]}
 */
function changelogBetween(changelog, from, to) {
  const sections = [];
  const parts = String(changelog).split(/^## +/m).slice(1);
  for (const part of parts) {
    const version = part.split("\n")[0].trim().split(/\s/)[0];
    if (!/^\d+\.\d+\.\d+/.test(version)) continue;
    if (compareVersions(version, from) > 0 && compareVersions(version, to) <= 0) {
      sections.push({ version, text: part.slice(part.indexOf("\n") + 1).replace(/^\s*\n/, "").trimEnd() });
    }
  }
  return sections;
}

/** The plugin version installed in the site, or null. */
function installedVersion(cwd) {
  const resolved = resolveFromSite(cwd, PLUGIN);
  if (!resolved) return null;
  let dir = path.dirname(resolved);
  while (dir !== path.dirname(dir)) {
    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest)) {
      const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
      if (pkg.name === PLUGIN) return pkg.version;
    }
    dir = path.dirname(dir);
  }
  return null;
}

function npm(cwd, args) {
  return spawnSync("npm", args, { cwd, encoding: "utf8", shell });
}

function latestVersion(cwd) {
  const result = npm(cwd, ["view", PLUGIN, "version"]);
  return result.status === 0 ? result.stdout.trim() : null;
}

/** Download a version's package and read its changelog, without installing it. */
function fetchChangelog(version) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "eleventy-blog-update-"));
  try {
    const packed = npm(work, ["pack", `${PLUGIN}@${version}`, "--silent"]);
    if (packed.status !== 0) return null;
    const tarball = packed.stdout.trim().split("\n").pop();
    const unpacked = spawnSync("tar", ["-xzf", tarball, "package/CHANGELOG.md"], { cwd: work });
    if (unpacked.status !== 0) return null;
    return fs.readFileSync(path.join(work, "package", "CHANGELOG.md"), "utf8");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** The install command for the site's package manager, keeping the dependency type. */
function installCommand(cwd, version) {
  let pkg = {};
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
  } catch {
    // No package.json: npm creates one.
  }
  const dev = !(pkg.dependencies && pkg.dependencies[PLUGIN]);
  const spec = `${PLUGIN}@^${version}`;
  if (fs.existsSync(path.join(cwd, "pnpm-lock.yaml"))) return ["pnpm", ["add", ...(dev ? ["-D"] : []), spec]];
  if (fs.existsSync(path.join(cwd, "yarn.lock"))) return ["yarn", ["add", ...(dev ? ["-D"] : []), spec]];
  return ["npm", ["install", dev ? "--save-dev" : "--save", spec]];
}

module.exports = async function update(args) {
  const cwd = args.cwd;
  const current = installedVersion(cwd);
  if (!current) {
    console.error(colour.red(`${PLUGIN} is not installed here. Run \`npx eleventy-blog init\` to add it.`));
    return 1;
  }
  const latest = args.to || latestVersion(cwd);
  if (!latest) {
    console.error(colour.red("Could not reach the npm registry to find the latest version."));
    return 1;
  }
  if (compareVersions(latest, current) <= 0) {
    console.log(colour.green(`${PLUGIN} ${current} is up to date.`));
    return 0;
  }

  // 1. What changes.
  console.log(`${colour.bold(PLUGIN)} ${current} → ${colour.green(latest)}\n`);
  const changelog = fetchChangelog(latest);
  const sections = changelog ? changelogBetween(changelog, current, latest) : [];
  if (sections.length) {
    for (const { version, text } of sections) {
      console.log(colour.bold(version));
      for (const line of text.split("\n")) {
        console.log(/BREAKING/.test(line) ? colour.yellow(line) : line);
      }
      console.log("");
    }
  } else {
    console.log(colour.dim(`See what changed: https://github.com/sielay/eleventy-plugin-blog/blob/master/CHANGELOG.md\n`));
  }

  // 2. Upgrade, with a build from before it to compare against.
  const [tool, toolArgs] = installCommand(cwd, latest);
  if (!(await confirm(`Run \`${tool} ${toolArgs.join(" ")}\`?`, args))) return 0;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "eleventy-blog-update-"));
  try {
    return await upgrade({ args, cwd, current, latest, tool, toolArgs, work });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
};

async function upgrade({ args, cwd, current, latest, tool, toolArgs, work }) {
  const before = path.join(work, "before");
  const after = path.join(work, "after");
  const beforeError = buildSite(cwd, before);
  const installed = spawnSync(tool, toolArgs, { cwd, stdio: "inherit", shell });
  if (installed.status !== 0) {
    console.error(colour.red("The install failed. Nothing else was changed."));
    return 1;
  }

  // 3. Changes the site needs, for each breaking version crossed.
  let buildError = buildSite(cwd, after);
  const due = MIGRATIONS.filter(
    (m) => compareVersions(m.version, current) > 0 && compareVersions(m.version, latest) <= 0
  );
  if (due.length) {
    const site = await loadSite(cwd).catch(() => ({ cwd, configPath: findConfig(cwd) }));
    for (const migration of due) {
      const change = migration.run({ site, buildError });
      if (!change) continue;
      console.log(`\n${colour.bold(`${migration.version}: ${migration.title}`)}\n${change.why}\n`);
      printChange(path.relative(cwd, change.file), change.before, change.after);
      if (await confirm("Apply this change?", args)) {
        fs.writeFileSync(change.file, change.after);
        fs.rmSync(after, { recursive: true, force: true });
        buildError = buildSite(cwd, after);
      }
    }
  }

  // 4. Does it still build?
  if (buildError) {
    console.error(colour.red(`\nThe site does not build with ${latest}:\n${buildError}`));
    console.error(`Go back with: ${tool} ${installCommand(cwd, current)[1].join(" ")}`);
    return 1;
  }
  console.log(colour.green(`\nUpdated to ${latest}. The site builds.`));

  // 5. Which pages changed?
  if (beforeError) {
    console.log(colour.dim(`The site did not build with ${current}, so there is nothing to compare with.`));
  } else {
    printDiff(await diffBuilds(before, after), current);
  }
  return 0;
}

Object.assign(module.exports, { compareVersions, changelogBetween, installCommand, installedVersion });
