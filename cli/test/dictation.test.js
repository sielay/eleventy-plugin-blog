const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The studio page's modules are bundled, so load this one as text.
const source = fs.readFileSync(path.join(__dirname, "..", "studio-ui", "dictation-text.js"), "utf8");
const load = () => import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

test("speech fits the text before the cursor", async () => {
  const { fitted } = await load();
  assert.equal(fitted("", " hello there"), "Hello there");
  assert.equal(fitted("I said", "hello"), " hello");
  assert.equal(fitted("I said ", "hello"), "hello");
  assert.equal(fitted("Done.", "next"), " Next");
  assert.equal(fitted("I said", ", well"), ", well");
  assert.equal(fitted("", "łódź"), "Łódź");
  assert.equal(fitted("x", "  "), "");
});

test("a spoken new paragraph splits the text", async () => {
  const { spokenParts } = await load();
  assert.deepEqual(spokenParts("one new paragraph two"), ["one", "two"]);
  assert.deepEqual(spokenParts("jeden. Nowy akapit dwa"), ["jeden", "dwa"]);
  assert.deepEqual(spokenParts("new paragraph"), ["", ""]);
  assert.deepEqual(spokenParts("a new paragraphs rule"), ["a new paragraphs rule"]);
});
