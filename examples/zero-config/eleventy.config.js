// The plugin supplies the blog pages. Add posts under blog/ and build.
module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(require("../../index"), {
    feed: { url: "https://example.com", title: "Example blog" },
  });
};
