import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { communityServer, statSettings } from "./communityServer";
import { loadPlugins } from "./scripts/plugin-catalog";
import http from "node:http";

// Read only for loopback requests. Never pass server credentials to Vite define.
function localStatSettings() {
  try {
    return statSettings(
      readFileSync(".env", "utf8"),
      process.env.STAT_INK_USERNAME,
    );
  } catch {
    return statSettings("");
  }
}

function notices(id: string, packages: string[]) {
  const text = packages
    .map((name) => {
      const dir = "node_modules/" + name + "/";
      const version = JSON.parse(
        readFileSync(dir + "package.json", "utf8"),
      ).version;
      const license = readFileSync(
        dir + (name === "idb-keyval" ? "LICENCE" : "LICENSE"),
        "utf8",
      );
      return name + " " + version + "\n" + license;
    })
    .join("\n\n")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");
  return '<template id="' + id + '">' + text + "</template>";
}

export default defineConfig(({ mode, command, isPreview }) => {
  // Only the explicit local demo build may include the two known recordings.
  // Never expose the working directory or copy other footage and analysis files.
  const demo = mode === "demo";
  if (
    command === "serve" &&
    (!isPreview || demo) &&
    (process.env.HTTPS_PROXY || process.env.https_proxy)
  )
    http.setGlobalProxyFromEnv?.();
  const outDir = demo ? "video-lab/web" : "dist";
  const films =
    demo || (command === "serve" && !isPreview)
      ? [
          existsSync("video-lab/nawabari.webm")
            ? "nawabari.webm"
            : "nawabari.mp4",
          "nawabari-short.mp4",
        ].filter((name) => existsSync("video-lab/" + name))
      : [];
  // Optional, local-only keyframes for the known 1080p recording.
  const sampleName =
    "1224117476b4950177a5299138763e9ab1d97cacdf0e42c0f7661945d148e49edb78e817b.scan.mp4";
  const samples =
    films.includes("nawabari.webm") && existsSync("video-lab/" + sampleName)
      ? sampleName
      : "";
  return {
    define: {
      "import.meta.env.GAME_PLUGINS": JSON.stringify(loadPlugins()),
      "import.meta.env.LOCAL_SYNC": JSON.stringify(demo || command === "serve"),
      "import.meta.env.DEMO_FILMS": JSON.stringify(films),
      "import.meta.env.DEMO_SAMPLES": JSON.stringify(samples),
    },
    plugins: [
      {
        name: "local-community-reader",
        configureServer(server) {
          server.middlewares.use(communityServer(fetch, localStatSettings));
        },
        configurePreviewServer(server) {
          if (demo)
            server.middlewares.use(communityServer(fetch, localStatSettings));
        },
      },
      react(),
      viteSingleFile(),
      {
        name: "offline-delivery",
        apply: "build",
        writeBundle() {
          for (const name of samples ? [...films, samples] : films)
            copyFileSync("video-lab/" + name, outDir + "/" + name);
        },
        transformIndexHtml: {
          order: "post",
          handler(html) {
            const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src blob:; font-src data:; base-uri 'none'; form-action 'none'; connect-src ${demo ? "'self'" : "'none'"}`;
            return html
              .replace(
                "<head>",
                '<head><meta http-equiv="Content-Security-Policy" content="' +
                  csp +
                  '">',
              )
              .replace(
                "</body>",
                () =>
                  notices("third-party-licenses", [
                    "react",
                    "react-dom",
                    "scheduler",
                    "lucide-react",
                    "immer",
                    "pako",
                    "idb-keyval",
                    "@fontsource/archivo-black",
                  ]) +
                  notices("splatoon-licenses", ["@hacceuee/s3-pixel-icons"]) +
                  "</body>",
              );
          },
        },
      },
    ],
    base: "./",
    build: { outDir, target: "es2022" },
  };
});
