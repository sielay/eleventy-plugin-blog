const test = require("node:test");
const assert = require("node:assert/strict");
const { mergeEdit } = require("../lib/merge");

test("no edit returns the original bytes", () => {
  const original = "\nIntro.\n\n - a\n - b\n";
  assert.equal(mergeEdit(original, "Intro.\n\n* a\n* b\n", "Intro.\n\n* a\n* b\n"), original);
});

test("an edit keeps untouched blocks as written", () => {
  const original = "\nIntro.\n\n - a\n - b\n\nOutro.\n";
  const baseline = "Intro.\n\n* a\n* b\n\nOutro.\n";
  const edited = "Intro, edited.\n\n* a\n* b\n\nOutro.\n";
  assert.equal(mergeEdit(original, baseline, edited), "\nIntro, edited.\n\n - a\n - b\n\nOutro.\n");
});

test("an edit inside a reformatted block wins", () => {
  const original = "Text with *emphasis*.\n";
  const baseline = "Text with _emphasis_.\n";
  const edited = "Text with _emphasis_ and more.\n";
  assert.equal(mergeEdit(original, baseline, edited), "Text with _emphasis_ and more.\n");
});

test("keeps the original's blank lines at the start and end", () => {
  const original = "\n\nOne.\n\nTwo.";
  assert.equal(mergeEdit(original, "One.\n\nTwo.\n", "One.\n\nTwo!\n"), "\n\nOne.\n\nTwo!");
});

test("a new block lands in place", () => {
  const original = "One.\n\nTwo.\n";
  assert.equal(mergeEdit(original, "One.\n\nTwo.\n", "One.\n\nNew.\n\nTwo.\n"), "One.\n\nNew.\n\nTwo.\n");
});
