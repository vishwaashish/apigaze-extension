import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8")).version;
const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8")).version;

if (pkg !== manifest) {
  console.error(`Version mismatch: package.json=${pkg} public/manifest.json=${manifest}`);
  process.exit(1);
}

const tag = process.env.GITHUB_REF_NAME ?? process.argv[2];
if (tag) {
  const expected = tag.startsWith("v") ? tag.slice(1) : tag;
  if (pkg !== expected) {
    console.error(`Tag/version mismatch: tag=${tag} package.json=${pkg}`);
    process.exit(1);
  }
}

console.log(`Version OK: ${pkg}`);
