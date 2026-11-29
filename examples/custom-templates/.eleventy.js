module.exports = function (eleventyConfig) {
  // This example brings its own templates, so it turns the built-in
  // pages off.
  eleventyConfig.addPlugin(require("../../index"), { pages: false });
  eleventyConfig.addFilter("safejson_each", (data, ...fields) => {
    try {
      return Object.values(data).map((value) =>
        fields
          ? fields.map((field) =>
              typeof value[field] === "object"
                ? JSON.stringify(value[field].inputPath)
                : value[field]
            )
          : []
      );
    } catch (error) {
      return `${data}`;
    }
  });
};
