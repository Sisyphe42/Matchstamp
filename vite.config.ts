import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import packageInfo from "./package.json" with { type: "json" };
import { communityServer, localStatSettings } from "./communityServer";
import { loadPlugins } from "./scripts/plugin-catalog";
import http from "node:http";

async function localRuntime({
  httpServer,
  middlewares,
}: ViteDevServer | PreviewServer) {
  if (!(httpServer instanceof http.Server)) return;
  const { attachRuntime } = await import("./mcp/endpoint");
  middlewares.use(attachRuntime(httpServer, true).middleware);
}

function packageLicenses(packages: string[]) {
  return packages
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
    .join("\n\n");
}

function notices(id: string, license: string) {
  const text = license.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  return '<template id="' + id + '">' + text + "</template>";
}

export default defineConfig(({ mode, command, isPreview }) => {
  // Only the explicit local demo build may include the two known recordings.
  // Never expose the working directory or copy other footage and analysis files.
  const demo = mode === "demo";
  const runtime = mode === "runtime";
  const web = mode === "web";
  const dev = command === "serve" && !isPreview && !web;
  const mcp = runtime || demo || mode === "plugin-preview" || dev;
  if (
    command === "serve" &&
    (dev || demo || runtime) &&
    (process.env.HTTPS_PROXY || process.env.https_proxy)
  )
    http.setGlobalProxyFromEnv?.();
  const outDir = web
    ? "dist-web"
    : runtime
      ? "test-results/runtime"
      : demo
        ? "video-lab/web"
        : "dist";
  const films =
    demo || dev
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
    envDir: web ? false : undefined,
    publicDir: web ? false : undefined,
    server: {
      watch: {
        ignored: ["**/video-lab/web/**", "**/dist-app/**"],
      },
    },
    define: {
      "import.meta.env.APP_VERSION": JSON.stringify(packageInfo.version),
      "import.meta.env.GAME_PLUGINS": JSON.stringify(web ? [] : loadPlugins()),
      "import.meta.env.RUNTIME_MCP": JSON.stringify(mcp),
      "import.meta.env.LOCAL_SYNC": JSON.stringify(
        runtime || demo || (command === "serve" && !web),
      ),
      "import.meta.env.DEMO_FILMS": JSON.stringify(films),
      "import.meta.env.DEMO_SAMPLES": JSON.stringify(samples),
    },
    plugins: [
      {
        name: "local-runtime",
        configureServer: web ? undefined : localRuntime,
        configurePreviewServer: mcp ? localRuntime : undefined,
      },
      {
        name: "local-community-reader",
        configureServer(server) {
          if (!web)
            server.middlewares.use(communityServer(fetch, localStatSettings));
        },
        configurePreviewServer(server) {
          if (demo || runtime)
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
            const connections = web
              ? "'self' stat.ink splashcat.ink/graphql sendou.ink/api/ splatoon3.ink/data/schedules.json"
              : mcp
                ? "'self'"
                : "'none'";
            const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src blob:; font-src data:; base-uri 'none'; form-action 'none'; connect-src ${connections}`;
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
                  notices(
                    "third-party-licenses",
                    packageLicenses([
                      "react",
                      "react-dom",
                      "scheduler",
                      "lucide-react",
                      "immer",
                      "pako",
                      "idb-keyval",
                      ...(mcp ? ["zod"] : []),
                      "@fontsource/archivo-black",
                    ]),
                  ) +
                  notices(
                    "splatoon-licenses",
                    readFileSync("docs/licenses/SplatoonFonts.txt", "utf8"),
                  ) +
                  "</body>",
              );
          },
        },
      },
    ],
    base: "./",
    build: {
      outDir,
      target: "es2022",
      rollupOptions: {
        onwarn(warning, defaultHandler) {
          if (
            warning.code === "INVALID_ANNOTATION" &&
            warning.id
              ?.replaceAll("\\", "/")
              .includes("/node_modules/zod/v4/core/")
          )
            return;
          defaultHandler(warning);
        },
      },
    },
  };
});
