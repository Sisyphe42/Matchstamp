import { defineConfig } from "vite";
import { player, short } from "./src/filmSource";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync } from "node:fs";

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

export default defineConfig({
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: "offline-delivery",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler(html) {
          const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src blob: ${short}; frame-src ${player}; font-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'`;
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
  build: { target: "es2022" },
});
