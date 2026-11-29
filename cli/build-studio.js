// Bundle the studio page with Milkdown: studio-ui/app.js -> studio-dist/app.js
const esbuild = require("esbuild");
const path = require("path");

esbuild
  .build({
    entryPoints: [path.join(__dirname, "studio-ui", "app.js")],
    outfile: path.join(__dirname, "studio-dist", "app.js"),
    bundle: true,
    format: "esm",
    target: "es2022",
    minify: true,
    sourcemap: false,
    legalComments: "none",
    logLevel: "info",
  })
  .catch(() => process.exit(1));
