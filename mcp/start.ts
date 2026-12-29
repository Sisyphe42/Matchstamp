import { buildRuntime } from "./build";
import { launch } from "./launch";

launch(await buildRuntime(), false);
