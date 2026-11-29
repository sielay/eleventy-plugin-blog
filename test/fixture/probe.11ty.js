// Renders the plugin's collections as JSON so the tests can read them.
module.exports = class {
  data() {
    return { permalink: "/probe.json", eleventyExcludeFromCollections: true };
  }
  render({ collections }) {
    const urls = (list) => list.map((entry) => entry.url);
    return JSON.stringify({
      blog: urls(collections.blog),
      blogFlat: collections.blog_flat.map((post) => post.data.title),
      tag: urls(collections.tag),
      tagList: collections.tag_list[0].items.map((entry) => entry.title),
      category: urls(collections.category),
      calendar: urls(collections.calendar),
      parent: collections.blog_flat.map((post) => post.data.blog && post.data.blog.parent),
    });
  }
};
