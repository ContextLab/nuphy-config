# Releasing

Releases are built only by GitHub Actions, from a tagged commit. Nothing is built or uploaded from a laptop.

1. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`. Run `cargo check` in `src-tauri` so `Cargo.lock` picks it up, then commit.
2. Make sure CI is green on that commit.
3. Tag and push:

   ```sh
   git tag v0.5.0
   git push origin main v0.5.0
   ```

The [Release workflow](.github/workflows/release.yml) builds a universal `nuphy-config.app`, ad-hoc signed (not notarized), and publishes `nuphy-config-<version>-universal.zip` on the release. The workflow fails if the tag doesn't match the version in `tauri.conf.json`. The run summary lists the zip's sha256.

There is no updater. Installed copies only learn about a release when someone clicks Device → Updates → Check for updates, which opens the release page.

## Testing the workflow

Run it from the Actions tab. It builds into a draft release named after the run. Delete the draft afterwards.
