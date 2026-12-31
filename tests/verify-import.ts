import { verifyImport } from "../plugins/splatoon3/tools/verify-import";
import { backup, restore } from "../src/core";

await verifyImport(process.argv[2], (profile) => restore(backup(profile)));
