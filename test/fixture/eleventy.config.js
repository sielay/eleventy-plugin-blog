const blog = require("../../index.js");

module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(blog, { itemsPerPage: 1, blogPostTemplate: "post.njk" });
};
