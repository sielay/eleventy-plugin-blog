const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { linkTo } = require("../lib/commands/install");

test("the home link is replaced when ours, and other files are left alone", { skip: process.platform === "win32" }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-install-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const link = path.join(dir, "11tystudio");
  assert.equal(linkTo("/old/bin/11tystudio.js", link), true);
  assert.equal(linkTo("/new/bin/11tystudio.js", link), true); // the old one dangles
  assert.equal(fs.readlinkSync(link), "/new/bin/11tystudio.js");
  fs.unlinkSync(link);
  fs.writeFileSync(link, "mine");
  assert.equal(linkTo("/new/bin/11tystudio.js", link), false);
  assert.equal(fs.readFileSync(link, "utf8"), "mine");
});
