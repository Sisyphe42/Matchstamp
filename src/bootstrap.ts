import "./host/registry/sharedModules";
import { splatoon3Plugin } from "../plugins/splatoon3";
import { registerBuiltinPlugin } from "./host/registry/builtins";

registerBuiltinPlugin(splatoon3Plugin);
