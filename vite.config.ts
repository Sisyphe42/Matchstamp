import { defineConfig } from "vite";
import { player, short } from "./src/filmSource";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFileSync, existsSync, readFileSync } from "node:fs";

function notices() {
  return [
    "react",
    "react-dom",
    "scheduler",
    "lucide-react",
    "immer",
    "idb-keyval",
    "@fontsource/archivo-black",
    "@hacceuee/s3-pixel-icons",
  ]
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

export default defineConfig(({ mode }) => {
  // Only the explicit local demo build may include the two known recordings.
  // Never expose the working directory or copy other footage and analysis files.
  const demo = mode === "demo";
  const outDir = demo ? "video-lab/web" : "dist";
  const films = demo
    ? ["nawabari.mp4", "nawabari-short.mp4"].filter((name) =>
        existsSync("video-lab/" + name),
      )
    : [];
  return {
    define: { "import.meta.env.DEMO_FILMS": JSON.stringify(films) },
    plugins: [
      react(),
      viteSingleFile(),
      {
        name: "offline-delivery",
        apply: "build",
        writeBundle() {
          for (const name of films)
            copyFileSync("video-lab/" + name, outDir + "/" + name);
        },
        transformIndexHtml: {
          order: "post",
          handler(html) {
            const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src blob: ${short}; frame-src ${player}; font-src data:; base-uri 'none'; form-action 'none'; connect-src ${films.length ? "'self'" : "'none'"}`;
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
                  '<template id="third-party-licenses">' +
                  notices().replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
                  "</template></body>",
              );
          },
        },
      },
    ],
    base: "./",
    build: { outDir, target: "es2022" },
  };
});
