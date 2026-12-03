const fs = require("fs");

/**
 * Changes `update` offers when a site crosses a version with a breaking
 * change. Each one looks at the site after the upgrade and returns a file
 * edit to show, or null when the site needs nothing.
 *
 * A migration gets { site, buildError } and returns
 * { file, before, after, why } or null.
 */

/** The name the config gives the plugin, such as `blog`. */
function pluginName(text) {
  const match =
    text.match(/import\s+(\w+)\s+from\s+["']eleventy-plugin-blog["']/) ||
    text.match(/(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*["']eleventy-plugin-blog["']\s*\)/);
  return match ? match[1] : null;
}

/**
 * Add `key: value` to the options of the config's addPlugin call.
 * Returns the new text, or null when the call is not found.
 */
function addPluginOption(text, key, value) {
  const name = pluginName(text);
  if (!name) return null;
  const call = new RegExp(`addPlugin\\(\\s*${name}\\s*(\\)|,\\s*\\{)`);
  const match = text.match(call);
  if (!match) return null;
  const at = match.index + match[0].length;
  if (match[1] === ")") {
    return `${text.slice(0, at - 1)}, { ${key}: ${value} })${text.slice(at)}`;
  }
  // Options object: put the new key first, matching the next line's indent.
  const rest = text.slice(at);
  const nextLine = rest.match(/^[ \t]*\n([ \t]*)/);
  if (nextLine) return `${text.slice(0, at)}\n${nextLine[1]}${key}: ${value},${rest}`;
  return `${text.slice(0, at)} ${key}: ${value},${rest}`;
}

const MIGRATIONS = [
  {
    version: "0.4.0",
    title: "The plugin adds the blog pages itself",
    run({ site, buildError }) {
      // A site with its own pages at the same URLs now fails to build.
      if (!buildError || !/DuplicatePermalink|Output conflict|multiple input files/i.test(buildError)) return null;
      if (!site.configPath) return null;
      const before = fs.readFileSync(site.configPath, "utf8");
      if (/\bpages\s*:/.test(before)) return null;
      const after = addPluginOption(before, "pages", "false");
      if (!after) return null;
      return {
        file: site.configPath,
        before,
        after,
        why: "Your site has its own blog pages at the URLs the plugin now uses. `pages: false` keeps yours.",
      };
    },
  },
];

module.exports = { MIGRATIONS, addPluginOption, pluginName };
