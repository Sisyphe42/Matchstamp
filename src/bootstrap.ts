import "./host/registry/sharedModules";
import preinstalled from "virtual:matchstamp-preinstalled";
import { registerBuiltinPlugin } from "./host/registry/builtins";

for (const plugin of preinstalled) registerBuiltinPlugin(plugin);
