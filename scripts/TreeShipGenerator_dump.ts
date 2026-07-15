import { TreeShipGenerator } from "./src/engine/generators/TreeShipGenerator";
import { MapFactory as MapGenerator } from "./src/engine/map/MapFactory";
import * as fs from "fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.resolve(TEST_DIR, "../tests/data/map_16x16.txt");

const generator = new TreeShipGenerator(42, 16, 16);
const map = generator.generate();
const ascii = MapGenerator.toAscii(map);
fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, ascii);
console.log(`Dumped 16x16 map to ${OUTPUT_PATH}`);
