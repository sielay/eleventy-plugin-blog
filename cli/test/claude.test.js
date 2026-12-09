const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { createClaude, usable, newTags } = require("../lib/studio/claude");
const { createStudioServer } = require("../lib/studio/server");

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "studio-claude-"));
test.after(() => fs.rmSync(DIR, { recursive: true, force: true }));

/** A stand-in for the claude program. */
function fake(name, code) {
  const file = path.join(DIR, name);
  fs.writeFileSync(file, `#!${process.execPath}\n${code}`, { mode: 0o755 });
  return createClaude({ bin: file });
}

const skip = process.platform === "win32";

test("keeps only corrections that apply cleanly", () => {
  const post = { title: "Teh", description: "", body: "one two one abcdef" };
  const item = (field, find, replace) => ({ field, find, replace, reason: "" });
  const good = [item("title", "Teh", "The"), item("body", "two", "three"), item("body", "abcd", "x")];
  const bad = [
    item("body", "one", "1"), // twice
    item("body", "missing", "x"),
    item("body", "two", "two"),
    item("body", "cdef", "y"), // overlaps
    item("tags", "two", "x"),
    item("body", "", "x"),
    null,
  ];
  assert.deepEqual(usable([...good, ...bad], post), good);
  assert.deepEqual(usable(undefined, post), []);
});

test("says when Claude Code is missing", async () => {
  const claude = createClaude({ bin: path.join(DIR, "nowhere") });
  assert.deepEqual(await claude.status(), { installed: false, signedIn: false, plan: null });
  await assert.rejects(claude.corrections({ body: "x" }), { status: 503 });
});

test("reports the sign-in, without the account's email", { skip }, async () => {
  const yes = fake("yes", 'console.log(JSON.stringify({ loggedIn: true, subscriptionType: "max", email: "a@b.c" }))');
  assert.deepEqual(await yes.status(), { installed: true, signedIn: true, plan: "max" });
  const no = fake("no", "console.log('{\"loggedIn\":false}'); process.exit(1)");
  assert.equal((await no.status()).signedIn, false);
});

test("sends the post on stdin, with no tools and no API key", { skip }, async () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "secret";
  try {
    const claude = fake(
      "ask",
      `const input = JSON.parse(require("fs").readFileSync(0, "utf8"));
       const args = process.argv;
       const ok = !process.env.ANTHROPIC_API_KEY && args[args.indexOf("--tools") + 1] === "" && input.request;
       console.log(JSON.stringify({ type: "result", structured_output: { corrections: ok ? [
         { field: "body", find: input.body, replace: "The end.", reason: "Typo" },
         { field: "body", find: "absent", replace: "x", reason: "" } ] : [] } }));`
    );
    const answer = await claude.corrections({ title: "T", body: "Teh end." });
    assert.deepEqual(answer, { corrections: [{ field: "body", find: "Teh end.", replace: "The end.", reason: "Typo" }], skipped: 1 });
  } finally {
    if (saved === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved;
  }
});

test("suggests tags in the blog's spelling, without ones the post has", () => {
  assert.deepEqual(newTags(["family", "Travel", "travel", "FOOD", "a, b", " ", 5], ["Family"], ["Family", "food"]), [
    { tag: "Travel", isNew: true },
    { tag: "food", isNew: false },
  ]);
});

test("suggests a description and tags", { skip }, async () => {
  const claude = fake(
    "details",
    `const input = JSON.parse(require("fs").readFileSync(0, "utf8"));
     console.log(JSON.stringify({ type: "result", structured_output: { description: " About\\n " + input.title, tags: input.blogTags } }));`
  );
  assert.deepEqual(await claude.details({ title: "Tea", body: "x", tags: [], blogTags: ["food"] }), {
    description: "About Tea",
    tags: [{ tag: "food", isNew: false }],
  });
});

test("takes the answer as soon as it arrives", { skip }, async () => {
  const claude = fake(
    "early",
    `const input = { corrections: [{ field: "body", find: "Teh", replace: "The", reason: "Typo" }] };
     console.log(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "StructuredOutput", input }] } }));
     setTimeout(() => {}, 60000);`
  );
  const started = Date.now();
  const { corrections } = await claude.corrections({ body: "Teh end" });
  assert.equal(corrections.length, 1);
  assert.ok(Date.now() - started < 10000);
});

test("passes on Claude's error", { skip }, async () => {
  const claude = fake("limit", 'console.log(JSON.stringify({ type: "result", is_error: true, result: "Usage limit reached" })); process.exit(1)');
  await assert.rejects(claude.corrections({ body: "x" }), { status: 502, message: /Usage limit reached/ });
});

test("cancelling the request stops Claude; the token is required", { skip }, async () => {
  let started;
  let stopped;
  const starting = new Promise((resolve) => (started = resolve));
  const stopping = new Promise((resolve) => (stopped = resolve));
  const claude = {
    corrections: (_post, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          stopped();
          reject(new Error("Cancelled"));
        });
        started();
      }),
  };
  const server = createStudioServer({ cwd: DIR, input: DIR, blogDir: DIR }, { token: "t", claude });
  const port = await server.start(0);
  const send = (token) => {
    const req = http.request({ host: "127.0.0.1", port, method: "POST", path: "/api/claude/corrections", headers: { "X-Studio-Token": token, "Content-Type": "application/json" } });
    req.on("error", () => {});
    req.end("{}");
    return req;
  };
  try {
    const [res] = await require("node:events").once(send("wrong"), "response");
    res.resume();
    assert.equal(res.statusCode, 403);
    const req = send("t");
    await starting;
    req.destroy();
    await stopping;
  } finally {
    server.close();
    server.closeAllConnections?.();
  }
});
