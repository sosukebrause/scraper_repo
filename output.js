import fs from "fs";
import path from "path";

export function writeJson(results, name = "results") {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.resolve("./scrape_output");

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir);
  }

  const filePath = path.join(dir, `${name}_${timestamp}.json`);
  fs.writeFileSync(filePath, JSON.stringify(results, null, 2), "utf-8");

  console.log(`JSON written: ${filePath}`);
}
