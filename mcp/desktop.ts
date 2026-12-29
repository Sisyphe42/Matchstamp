import { dirname } from "node:path";
import { getRawAsset } from "node:sea";
import { launch } from "./launch";

process.chdir(dirname(process.execPath));
launch(Buffer.from(getRawAsset("index.html")), true);
