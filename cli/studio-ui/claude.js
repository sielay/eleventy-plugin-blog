// The Claude panel: ask for corrections or for a description
// and tags, then accept or dismiss each suggestion.
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const TIDY =
  "I dictated this post. Add missing punctuation and capital letters, remove filler words, repetitions, and false starts, fix words the speech recognition misheard, and split long text into paragraphs. Keep my wording otherwise.";

const FIELD_NAMES = { title: "Title", description: "Description" };

/**
 * @param {Object} host
 *   api(method, url, body, signal)
 *   read() -> { file, title, description, body, tags, blogTags } of the open post, or null
 *   write(field, text) puts corrected text back, unsaved
 */
export function createClaudePanel(host) {
  let running = null; // AbortController of the request in progress
  let file = null;
  let items = [];
  let ready = false;

  let ticking = null;

  /** Show that Claude is working, and for how long. */
  function working(text) {
    clearInterval(ticking);
    ticking = null;
    $("claude-working").hidden = !text;
    $("toggle-claude").classList.toggle("busy", Boolean(text));
    $("claude-seconds").textContent = "";
    if (!text) return;
    $("claude-working-text").textContent = text;
    const start = Date.now();
    ticking = setInterval(() => {
      $("claude-seconds").textContent = `${Math.round((Date.now() - start) / 1000)} s`;
    }, 1000);
  }

  const say = (text) => {
    $("claude-status").textContent = text || "";
  };

  function setup(lines) {
    $("claude-setup").replaceChildren(
      ...lines.map((line) => (line.startsWith("$ ") ? el("code", "", line.slice(2)) : el("p", "", line)))
    );
    $("claude-setup").hidden = $("claude-recheck").hidden = lines.length === 0;
    $("claude-form").hidden = lines.length > 0;
  }

  async function connect() {
    say("Checking Claude…");
    try {
      const { installed, signedIn, plan } = await host.api("GET", "/api/claude/status");
      ready = installed && signedIn;
      if (!installed) {
        setup(["The studio uses Claude Code with your Claude subscription. Install it, then run this in a terminal and check again:", "$ claude auth login", "Get it from claude.com/claude-code."]);
      } else if (!signedIn) {
        setup(["Sign in with your Claude subscription. Run this in a terminal, then check again:", "$ claude auth login"]);
      } else {
        setup([]);
      }
      say(ready ? `Connected${plan ? ` (Claude ${plan})` : ""}` : "");
    } catch (error) {
      setup([error.message]);
      say("");
    }
  }

  function render() {
    $("claude-all").hidden = items.length < 2;
    $("claude-list").replaceChildren(
      ...items.map((item) => {
        const row = el("li", "correction");
        if (item.tag) row.append(el("span", "muted small", item.isNew ? "New tag" : "Tag"));
        else if (FIELD_NAMES[item.field]) row.append(el("span", "muted small", FIELD_NAMES[item.field]));
        if (item.find) row.append(el("del", "", item.find));
        row.append(el("ins", "", item.tag || item.replace || "(remove)"));
        if (item.reason) row.append(el("p", "muted small", item.reason));
        if (item.error) row.append(el("p", "notice small", item.error));
        const buttons = el("div", "row");
        const accept = el("button", "primary", "Accept");
        const dismiss = el("button", "", "Dismiss");
        accept.type = dismiss.type = "button";
        accept.addEventListener("click", () => {
          apply(item);
          done();
        });
        dismiss.addEventListener("click", () => {
          items = items.filter((other) => other !== item);
          done();
        });
        buttons.append(accept, dismiss);
        row.append(buttons);
        return row;
      })
    );
  }

  function done() {
    render();
    say(items.length ? `${items.length} left` : "All done. Save to keep your changes.");
  }

  function apply(item) {
    const post = host.read();
    if (!post || post.file !== file) return;
    const remaining = items.filter((other) => other !== item);
    if (item.tag) {
      const has = post.tags.some((tag) => tag.toLowerCase() === item.tag.toLowerCase());
      if (!has) host.write("tags", [...post.tags, item.tag].join(", "));
      items = remaining;
      return;
    }
    if (item.whole) {
      host.write(item.field, item.replace);
      items = remaining;
      return;
    }
    const text = post[item.field];
    const at = text.indexOf(item.find);
    if (at === -1 || text.indexOf(item.find, at + 1) !== -1) {
      item.error = "The text changed, so this no longer fits.";
      return;
    }
    host.write(item.field, text.slice(0, at) + item.replace + text.slice(at + item.find.length));
    items = remaining;
  }

  function busy(on) {
    $("claude-ask").textContent = on ? "Cancel" : "Ask for corrections";
    $("claude-tidy").disabled = $("claude-details").disabled = on;
  }

  /** @param {Function} question sends the post; resolves with { items, none } */
  async function ask(question) {
    const post = host.read();
    if (!post) return;
    const request = new AbortController();
    running = request;
    file = post.file;
    items = [];
    render();
    busy(true);
    say("");
    working("Claude is reading your post…");
    $("claude-working").scrollIntoView({ block: "nearest" });
    try {
      const answer = await question(post, request.signal);
      if (running !== request) return; // another post is open now
      working("");
      items = answer.items;
      render();
      say(
        items.length
          ? `${items.length} suggestion${items.length === 1 ? "" : "s"}`
          : answer.none
      );
      if (items.length) $("claude-status").scrollIntoView({ block: "start" });
    } catch (error) {
      if (running === request) say(error.name === "AbortError" ? "Cancelled" : error.message);
    } finally {
      if (running === request) {
        running = null;
        busy(false);
        working("");
      }
    }
  }

  const corrections = (wish) => async ({ title, description, body }, signal) => {
    const answer = await host.api("POST", "/api/claude/corrections", { title, description, body, request: wish }, signal);
    return {
      items: answer.corrections,
      none: answer.skipped ? "Claude's corrections did not match the text. Ask again." : "Nothing to correct.",
    };
  };

  async function details({ title, description, body, tags, blogTags }, signal) {
    const answer = await host.api("POST", "/api/claude/details", { title, description, body, tags, blogTags }, signal);
    const found = answer.tags.map(({ tag, isNew }) => ({ field: "tags", tag, isNew }));
    if (answer.description && answer.description !== description) {
      found.unshift({ field: "description", whole: true, find: description, replace: answer.description });
    }
    return { items: found, none: "The description and tags already fit." };
  }

  function open(shown) {
    $("claude").hidden = !shown;
    $("toggle-claude").setAttribute("aria-pressed", String(shown));
  }

  async function tidy() {
    open(true);
    if (!ready) await connect();
    $("claude").scrollIntoView({ block: "nearest" });
    if (ready && !running) await ask(corrections(TIDY));
  }

  $("claude-ask").addEventListener("click", () => {
    if (running) running.abort();
    else ask(corrections($("claude-request").value));
  });
  $("claude-details").addEventListener("click", () => ask(details));
  $("claude-tidy").addEventListener("click", tidy);
  $("claude-recheck").addEventListener("click", connect);
  $("claude-all").addEventListener("click", () => {
    for (const item of [...items]) apply(item);
    done();
  });
  $("toggle-claude").addEventListener("click", () => {
    const shown = $("claude").hidden;
    open(shown);
    if (shown && !ready) connect();
  });

  return {
    tidy,

    /** Another post opened: drop the old one's corrections. */
    reset() {
      const request = running;
      running = null;
      if (request) request.abort();
      working("");
      busy(false);
      items = [];
      render();
      if (ready) say("");
    },
  };
}
