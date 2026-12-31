import { resolve } from "node:path";
import { buildClient } from "./build";
import { launch } from "../../mcp/launch";

const { html, catalog } = await buildClient();
launch(html, false, { entries: catalog, directory: resolve("dist-plugins") });
