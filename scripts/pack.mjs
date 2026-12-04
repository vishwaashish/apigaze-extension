import { execSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const zipName = `apigaze-extension-${version}.zip`;

if (!existsSync("dist/manifest.json")) {
  console.error("dist/ is missing. Run npm run build first.");
  process.exit(1);
}

rmSync(zipName, { force: true });
execSync(`zip -r ../${zipName} .`, { cwd: "dist", stdio: "inherit" });
console.log(`Created ${zipName}`);
