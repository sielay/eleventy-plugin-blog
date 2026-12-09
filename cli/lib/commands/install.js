const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { colour, confirm } = require("../ui");

const ROOT = path.join(__dirname, "..", "..");
const NAME = "11tystudio";
const windows = process.platform === "win32";

/**
 * Point `link` at `target`. Replaces an older link of ours, and leaves
 * any other file alone. Returns whether the link is now in place.
 */
function linkTo(target, link) {
  let existing = null;
  try {
    existing = fs.lstatSync(link);
  } catch {}
  if (existing) {
    if (!existing.isSymbolicLink() || path.basename(fs.readlinkSync(link)) !== `${NAME}.js`) return false;
    fs.unlinkSync(link);
  }
  fs.symlinkSync(target, link);
  return true;
}

/** Install the `11tystudio` command, and a `~/11tystudio` to run it by. */
module.exports = async function install(args) {
  // From a clone, install the clone; from npx, install this release.
  const clone = fs.existsSync(path.join(ROOT, "..", ".git"));
  const { version } = require("../../package.json");
  const spec = clone ? ROOT : `eleventy-blog@${version}`;
  const link = path.join(os.homedir(), NAME);

  console.log(`Runs: npm install -g ${spec}`);
  console.log(`Adds: the ${NAME} command${windows ? "" : `, and ${link}`}`);
  if (!(await confirm("Install the studio?", args))) return 1;

  if (clone) {
    const built = spawnSync(process.execPath, [path.join(ROOT, "build-studio.js")], { stdio: "inherit" });
    if (built.status !== 0) {
      console.error(colour.red("The studio did not build. Run `npm install` in the repository first."));
      return 1;
    }
  }
  // From the home folder, so a site's own .npmrc does not apply.
  const npm = (npmArgs, options) => spawnSync("npm", npmArgs, { cwd: os.homedir(), shell: windows, ...options });
  if (npm(["install", "-g", windows ? `"${spec}"` : spec], { stdio: "inherit" }).status !== 0) {
    console.error(colour.red("npm install failed."));
    return 1;
  }
  if (!windows) {
    const globalRoot = npm(["root", "-g"], { encoding: "utf8" }).stdout.trim();
    if (!linkTo(path.join(globalRoot, "eleventy-blog", "bin", `${NAME}.js`), link)) {
      console.log(colour.yellow(`${link} is something else, so it stays as it is.`));
    }
  }
  console.log(colour.green(`Done. Run ${NAME} in your site's folder.`));
  return 0;
};

module.exports.linkTo = linkTo;
