#!/usr/bin/env bash
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted ]]
studio=apps/studio
native=$studio/src-tauri
for run in ${STUDIO_PERFORMANCE_RUNS//,/ }; do
  package="temp/packages/$run"
  source_sha=$(cat "$package/source")
  git restore --source="$source_sha" --worktree -- "$native"
  mkdir -p "$studio/dist"
  mv "$package/client" "$studio/dist/client"
  node "$studio/tests/native/performance-prepare.mjs" apple "$run"
  if [[ "$STUDIO_PLATFORM" == ios ]]; then
    npm exec -w @wondershine/studio -- tauri ios init --ci
    node "$studio/scripts/configure-ios.mjs"
    node "$studio/scripts/release/icons.mjs" ios
    npm exec -w @wondershine/studio -- tauri ios build --ci --debug --target aarch64-sim --no-sign
    app=$(find "$native/gen/apple/build" -type d -name '*.app' -print -quit)
    ditto "$app" "$package/Studio.app"
    mv "$native/gen/apple" "$package/apple"
  else
    node "$studio/scripts/release/icons.mjs" desktop
    cargo build --locked --release --manifest-path "$native/Cargo.toml" --features custom-protocol
    cp "$native/target/release/wondershine-studio" "$package/Studio"
  fi
  mv "$studio/dist/client" "$package/client"
done
