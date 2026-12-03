const fs = require("fs");
const path = require("path");
const YAML = require("yaml");
const { loadSite } = require("../site");
const { colour, confirm, printChange, printTable } = require("../ui");

/**
 * The text of an ejected page: the plugin's data as front matter, then
 * the template body.
 */
function pageText(template) {
  const data = YAML.stringify(template.data, { lineWidth: 0 });
  return `---\n# Ejected from eleventy-plugin-blog. The plugin no longer changes this page.\n${data}---\n${template.body}`;
}

/** What `eject` can copy, with where each one goes. */
function ejectables(site) {
  const pages = site.plugin.pages;
  const options = (site.plugin.OPTIONS && site.plugin.OPTIONS.pageOptions) || {};
  const list = pages.PAGE_NAMES.map((name) => {
    const template = pages.pageTemplate(name, options);
    return {
      name,
      file: path.join(site.input, pages.PAGE_FOLDER, `${name}.njk`),
      text: template ? pageText(template) : null,
      why: template ? null : "set feed.url in the plugin options first",
    };
  });
  list.push({
    name: "layout",
    file: path.join(site.includes, pages.BASE_LAYOUT),
    text: options.layout ? null : pages.BASE,
    why: options.layout ? `the pages already use your layout, ${options.layout}` : null,
  });
  return list;
}

module.exports = async function eject(args) {
  const site = await loadSite(args.cwd);
  if (!site.plugin || !site.plugin.pages || !site.plugin.pages.pageTemplate) {
    console.error(colour.red("This needs eleventy-plugin-blog 0.5.0 or later. Run `npx eleventy-blog update` first."));
    return 1;
  }
  const list = ejectables(site);
  const names = args.positionals;

  if (!names.length) {
    console.log("Pages you can copy into your site:\n");
    printTable([
      ["Page", "Status", "File"],
      ...list.map((item) => [
        item.name,
        fs.existsSync(item.file) ? "yours" : item.text ? "built in" : item.name === "layout" ? "uses your layout" : "needs feed.url",
        path.relative(args.cwd, item.file),
      ]),
    ]);
    console.log(`\nRun ${colour.bold("npx eleventy-blog eject <page>")}, or ${colour.bold("eject all")}. After that, updates do not change the page.`);
    return 0;
  }

  const wanted = names.includes("all") ? list.filter((item) => item.text && !fs.existsSync(item.file)) : [];
  for (const name of names.filter((n) => n !== "all")) {
    const item = list.find((entry) => entry.name === name);
    if (!item) {
      console.error(colour.red(`No page called "${name}". Pages: ${list.map((entry) => entry.name).join(", ")}`));
      return 1;
    }
    if (fs.existsSync(item.file)) {
      console.log(colour.dim(`${path.relative(args.cwd, item.file)} is already yours.`));
      continue;
    }
    if (!item.text) {
      console.log(colour.yellow(`Cannot copy ${name}: ${item.why}.`));
      continue;
    }
    if (!wanted.includes(item)) wanted.push(item);
  }
  if (!wanted.length) {
    console.log("Nothing to copy.");
    return 0;
  }

  for (const item of wanted) printChange(`${path.relative(args.cwd, item.file)} (new)`, null, item.text);
  if (!(await confirm(`Copy ${wanted.length === 1 ? "this page" : `these ${wanted.length} pages`} into your site?`, args))) return 0;
  for (const item of wanted) {
    fs.mkdirSync(path.dirname(item.file), { recursive: true });
    fs.writeFileSync(item.file, item.text);
  }
  console.log(colour.green(`Copied ${wanted.map((item) => item.name).join(", ")}. Edit them as you like; the plugin now uses your files.`));
  return 0;
};

module.exports.pageText = pageText;
