const fs = require("fs");
const net = require("net");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { loadSite, eleventyBin } = require("../site");
const { createStudioServer } = require("../studio/server");
const { createClaude } = require("../studio/claude");
const { colour } = require("../ui");

const DIST = path.join(__dirname, "..", "..", "studio-dist", "app.js");

// The same address each time, so the browser remembers the microphone
// permission and the dictation language.
const PORT = 11780;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Map each input file to its URL, from one in-memory build. */
async function buildUrlMap(site) {
  const previous = process.cwd();
  process.chdir(site.cwd);
  try {
    // Serve mode, as for the preview, so drafts get their addresses too.
    const elev = new site.Eleventy(undefined, undefined, {
      quietMode: true,
      runMode: "serve",
      ...(site.configPath ? { configPath: site.configPath } : {}),
    });
    const results = await elev.toJSON();
    return new Map(results.map((entry) => [path.resolve(site.cwd, entry.inputPath), entry.url]));
  } finally {
    process.chdir(previous);
  }
}

module.exports = async function studio(args) {
  if (!fs.existsSync(DIST)) {
    console.error(colour.red("The studio is not built. In the repository, run: npm run build --workspace cli"));
    return 1;
  }
  const site = await loadSite(args.cwd);
  const imagesDir = path.resolve(args.cwd, args.images || path.join(site.blogDir, "images"));
  const imagesUrl = args["images-url"] || `/${path.relative(site.input, imagesDir).split(path.sep).join("/")}/`;

  let urls = new Map();
  const refreshUrls = async () => {
    try {
      urls = await buildUrlMap(site);
    } catch (error) {
      console.log(colour.yellow(`Preview addresses unavailable: ${error.message}`));
    }
  };
  await refreshUrls();

  // Eleventy's own dev server renders the preview.
  let preview = null;
  let previewUrl = null;
  if (!args["no-preview"]) {
    const bin = eleventyBin(site.cwd);
    if (bin) {
      const port = await freePort();
      preview = spawn(process.execPath, [bin, "--serve", `--port=${port}`, "--quiet"], {
        cwd: site.cwd,
        stdio: ["ignore", "ignore", "inherit"],
      });
      previewUrl = `http://localhost:${port}`;
    }
  }

  const token = crypto.randomBytes(18).toString("base64url");
  const server = createStudioServer(site, {
    token,
    imagesDir,
    imagesUrl,
    previewUrl,
    claude: createClaude({ model: args["claude-model"] }),
    urlFor: (file) => urls.get(file) || null,
    onSaved: () => setTimeout(refreshUrls, 300),
  });
  const port = args.port
    ? await server.start(Number(args.port))
    : await server.start(PORT).catch((error) => {
        if (error.code !== "EADDRINUSE" && error.code !== "EACCES") throw error;
        return server.start(0); // another studio is open
      });
  const address = `http://127.0.0.1:${port}/?token=${token}`;

  console.log(`${colour.green("Studio running:")} ${address}`);
  console.log(colour.dim(`Images go to ${path.relative(args.cwd, imagesDir)}/, served at ${imagesUrl}`));
  console.log(colour.dim("Make sure Eleventy copies that folder, for example with addPassthroughCopy."));
  console.log(colour.dim("Press Ctrl+C to stop."));

  if (args.open) {
    const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
    spawn(opener, [address], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref();
  }

  await new Promise((resolve) => {
    const stop = () => {
      if (preview) preview.kill();
      server.close(() => resolve());
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  return 0;
};
