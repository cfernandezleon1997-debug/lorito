import { readdirSync } from "node:fs";

const directory = new URL("./", import.meta.url);
for (const name of readdirSync(directory).filter(name => name.endsWith(".test.js")).sort()) {
  await import(new URL(name, directory));
}
