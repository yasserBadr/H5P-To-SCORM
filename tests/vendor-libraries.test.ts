import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "vendor", "h5p-libraries");

describe("bundled H5P libraries", () => {
  it("ship every JS and CSS file their library.json preloads", () => {
    const missing: string[] = [];
    for (const folder of readdirSync(root)) {
      const library = JSON.parse(readFileSync(path.join(root, folder, "library.json"), "utf8").replace(/^\uFEFF/, ""));
      for (const asset of [...(library.preloadedJs ?? []), ...(library.preloadedCss ?? [])]) {
        if (!existsSync(path.join(root, folder, asset.path))) missing.push(`${folder}/${asset.path}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
