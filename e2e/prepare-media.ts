import { mkdirSync } from "node:fs";
import { aiSamples, mcpSamples } from "./test-media";

const dir = "test-results/ci-media";
mkdirSync(dir, { recursive: true });
mcpSamples(dir, "");
aiSamples(dir, "");
