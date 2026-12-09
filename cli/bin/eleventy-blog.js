#!/usr/bin/env node
const { parseArgs } = require("util");

const COMMANDS = {
  create: () => require("../lib/commands/create"),
  init: () => require("../lib/commands/init"),
  new: () => require("../lib/commands/new"),
  list: () => require("../lib/commands/list"),
  publish: () => require("../lib/commands/publish"),
  tag: () => require("../lib/commands/tag"),
  check: () => require("../lib/commands/check"),
  install: () => require("../lib/commands/install"),
  studio: () => require("../lib/commands/studio"),
  compare: () => require("../lib/commands/compare"),
  update: () => require("../lib/commands/update"),
  eject: () => require("../lib/commands/eject"),
};

const HELP = `eleventy-blog: write and maintain an Eleventy blog

Usage: eleventy-blog <command> [options]

Commands:
  create <folder>           Start a new blog (--title, --url, --host vercel|netlify)
  init                      Add eleventy-plugin-blog to this site
  new "Title" [--tags a,b]  Write a new draft post
  list [--drafts] [--json]  List posts, newest first
  publish <post>            Publish a draft (sets today's date; --keep-date keeps it)
  tag list                  List tags, and flag tags spelled more than one way
  tag rename <old> <new>    Rename a tag in every post
  check                     Find problems before you deploy
  studio [--open]           Edit posts in your browser, with a live preview
  install                   Add the studio to your computer, as the 11tystudio command
  compare [commit]          List pages that changed since a commit (default: HEAD)
  update                    Upgrade the plugin, show what changed, and fix the site
  eject [page|all]          Copy a built-in page into your site to edit it

Options:
  --cwd <folder>            Run in another folder
  --yes, -y                 Apply changes without asking
  --help, -h                Show this help

Commands that change files show the change and ask first.
Docs: https://sielay.github.io/eleventy-plugin-blog/
`;

async function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      cwd: { type: "string" },
      yes: { type: "boolean", short: "y" },
      help: { type: "boolean", short: "h" },
      tags: { type: "string" },
      dir: { type: "string" },
      drafts: { type: "boolean" },
      json: { type: "boolean" },
      "keep-date": { type: "boolean" },
      open: { type: "boolean" },
      port: { type: "string" },
      images: { type: "string" },
      "images-url": { type: "string" },
      "claude-model": { type: "string" },
      "no-preview": { type: "boolean" },
      "no-install": { type: "boolean" },
      host: { type: "string" },
      url: { type: "string" },
      title: { type: "string" },
      to: { type: "string" },
    },
  });
  const [command, ...rest] = positionals;
  if (!command || values.help) {
    console.log(HELP);
    return 0;
  }
  const load = COMMANDS[command];
  if (!load) {
    console.error(`Unknown command "${command}".\n`);
    console.log(HELP);
    return 1;
  }
  const args = { ...values, positionals: rest, cwd: require("path").resolve(values.cwd || process.cwd()) };
  return load()(args);
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code || 0;
  })
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
