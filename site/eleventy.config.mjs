// The project site, built with this plugin. Run `npm run site` from the
// repository root, or `npm run site:serve` to preview it.
import { HtmlBasePlugin } from "@11ty/eleventy";
import markdownIt from "markdown-it";
import blog from "../index.js";

const SITE_URL = "https://sielay.github.io/eleventy-plugin-blog";
const REPO = "https://github.com/sielay/eleventy-plugin-blog";

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(blog, {
    layout: "base.njk",
    blogPostTemplate: "post.njk",
    // Posts here have no categories, so a category page adds nothing.
    pages: { category: false },
    feed: {
      url: SITE_URL,
      title: "eleventy-plugin-blog news",
      author: "Lukasz Sielski",
    },
  });

  // GitHub Pages serves the site under /eleventy-plugin-blog/. This
  // rewrites every root link, including the plugin's own pages.
  eleventyConfig.addPlugin(HtmlBasePlugin);

  eleventyConfig.addPassthroughCopy({ "site/assets": "assets" });

  const md = markdownIt({ html: true, linkify: true });

  // Render the README as the docs page, so the two never drift apart.
  // Links into the repository go to GitHub; the title is the page's own.
  eleventyConfig.addFilter("readme", (source) =>
    md
      .render(source.replace(/^# .*\n/, ""))
      .replace(/href="\.\/([^"]+)"/g, (_, file) => `href="${REPO}/tree/master/${file}"`)
  );

  eleventyConfig.addGlobalData("site", { url: SITE_URL, repo: REPO });

  return {
    dir: { input: "site", output: "site/_site" },
    pathPrefix: "/eleventy-plugin-blog/",
    markdownTemplateEngine: "njk",
  };
}
