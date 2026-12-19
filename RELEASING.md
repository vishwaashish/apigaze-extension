# Releasing APIGaze

`dist/` and `*.zip` are gitignored. Each release is triggered by a git tag (`vX.Y.Z`); GitHub Actions builds and attaches the zip automatically.

## Steps

1. Set the **same** version in both `package.json` and `public/manifest.json` (e.g. `0.2.0`).

2. Verify and build the zip locally (dry-run, does not publish):
   ```bash
   npm run version:check
   npm run check
   npm run release:local
   ```

3. Commit on `main` and push:
   ```bash
   git add -A
   git commit -m "Release v0.2.0"
   git push origin main
   ```

4. Create and push an annotated tag:
   ```bash
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin v0.2.0
   ```

5. The [Release](https://github.com/vishwaashish/apigaze-extension/actions) workflow runs on the tag:
   `version:check` → `npm run build` → `npm run pack` → creates a GitHub Release with `apigaze-extension-0.2.0.zip`.

## Rules

- Tag name must be `v` + version (`v0.2.0`).
- CI fails if the tag, `package.json`, and `public/manifest.json` versions disagree.
- Never reuse an existing tag (check existing tags with `git tag -l`).
