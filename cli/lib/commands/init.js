const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { findConfig, resolveFromSite, loadSite } = require("../site");
const { newPostText } = require("../frontmatter");
const { colour, confirm, printChange } = require("../ui");

const PLUGIN = "eleventy-plugin-blog";

/** Is the package an ES module package? */
function isModulePackage(cwd) {
  try {
    return JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")).type === "module";
  } catch {
    return false;
  }
}

function isEsm(file, cwd) {
  if (file.endsWith(".mjs")) return true;
  if (file.endsWith(".cjs")) return false;
  return isModulePackage(cwd);
}

/**
 * Add the plugin to a config file's text. Returns the new text, or null
 * when the shape of the file is not one this command recognises.
 */
function addPluginToConfig(text, esm) {
  if (text.includes(PLUGIN)) return text;
  const fn = esm
    ? /export\s+default\s+(?:async\s+)?function\s*\w*\s*\(\s*(\w+)[^)]*\)\s*\{/
    : /module\.exports\s*=\s*(?:async\s+)?(?:function\s*\w*\s*\(\s*(\w+)[^)]*\)|\(\s*(\w+)[^)]*\)\s*=>)\s*\{/;
  const match = text.match(fn);
  if (!match) return null;
  const configName = match[1] || match[2];
  const importLine = esm
    ? `import blog from "${PLUGIN}";\n\n`
    : `const blog = require("${PLUGIN}");\n\n`;
  const at = match.index + match[0].length;
  const withCall = `${text.slice(0, at)}\n  ${configName}.addPlugin(blog);${text.slice(at)}`;
  return importLine + (withCall.startsWith("\n") ? withCall.slice(1) : withCall);
}

function newConfigText(esm) {
  return esm
    ? `import blog from "${PLUGIN}";\n\nexport default function (eleventyConfig) {\n  eleventyConfig.addPlugin(blog);\n}\n`
    : `const blog = require("${PLUGIN}");\n\nmodule.exports = function (eleventyConfig) {\n  eleventyConfig.addPlugin(blog);\n};\n`;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = async function init(args) {
  const cwd = args.cwd;
  if (!fs.existsSync(path.join(cwd, "package.json"))) {
    console.error(colour.red("No package.json here. Run this in your site's folder, or run `npm init -y` first."));
    return 1;
  }
  if (!resolveFromSite(cwd, "@11ty/eleventy")) {
    console.error(colour.red("Eleventy is not installed. Run `npm install --save-dev @11ty/eleventy` first."));
    return 1;
  }

  // 1. Install the plugin.
  if (!resolveFromSite(cwd, PLUGIN)) {
    if (await confirm(`Install ${PLUGIN} as a dev dependency?`, args)) {
      const result = spawnSync("npm", ["install", "--save-dev", PLUGIN], {
        cwd,
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      if (result.status !== 0) {
        console.error(colour.red("npm install failed. Nothing else was changed."));
        return 1;
      }
    } else {
      console.log(`Install it later with: npm install --save-dev ${PLUGIN}`);
    }
  } else {
    console.log(colour.dim(`${PLUGIN} is already installed.`));
  }

  // 2. Add it to the config.
  const configPath = findConfig(cwd);
  if (configPath) {
    const before = fs.readFileSync(configPath, "utf8");
    const after = addPluginToConfig(before, isEsm(configPath, cwd));
    if (after === null) {
      console.log(colour.yellow(`Could not find where to add the plugin in ${path.basename(configPath)}. Add these lines yourself:`));
      console.log(isEsm(configPath, cwd) ? `  import blog from "${PLUGIN}";` : `  const blog = require("${PLUGIN}");`);
      console.log("  eleventyConfig.addPlugin(blog);");
    } else if (after === before) {
      console.log(colour.dim(`${path.basename(configPath)} already uses the plugin.`));
    } else {
      printChange(path.relative(cwd, configPath), before, after);
      if (await confirm("Apply this change?", args)) fs.writeFileSync(configPath, after);
    }
  } else {
    const file = path.join(cwd, "eleventy.config.js");
    const text = newConfigText(isModulePackage(cwd));
    printChange("eleventy.config.js (new)", null, text);
    if (await confirm("Create this file?", args)) fs.writeFileSync(file, text);
  }

  // 3. Make sure there is somewhere to write.
  let blogDir = path.join(cwd, "blog");
  try {
    blogDir = (await loadSite(cwd)).blogDir;
  } catch (error) {
    // Eleventy refuses to load when the input folder does not exist yet,
    // as in a new site. Its message names the folder; use it.
    const missing = String(error.message).match(/"([^"]+)" `input` parameter/);
    if (missing) blogDir = path.join(cwd, missing[1], "blog");
  }
  const hasPosts = fs.existsSync(blogDir) && fs.readdirSync(blogDir).length > 0;
  if (!hasPosts) {
    const file = path.join(blogDir, `${today()}-hello.md`);
    const text = newPostText({
      title: "Hello",
      date: today(),
      draft: false,
      body: "\nThis is the first post. Edit it, or run `npx eleventy-blog new \"Title\"` for another.\n",
    });
    printChange(`${path.relative(cwd, file)} (new)`, null, text);
    if (await confirm("Create a first post?", args)) {
      fs.mkdirSync(blogDir, { recursive: true });
      fs.writeFileSync(file, text);
    }
  }

  console.log(colour.green("Done. Run `npx @11ty/eleventy --serve` and open /blog/."));
  return 0;
};

module.exports.addPluginToConfig = addPluginToConfig;
