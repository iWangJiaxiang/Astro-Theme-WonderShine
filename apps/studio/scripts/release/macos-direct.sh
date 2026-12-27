#!/usr/bin/env bash
set -euo pipefail
scratch=$(mktemp -d "$RUNNER_TEMP/studio-signing.XXXXXX")
trap 'rm -rf "$scratch"' EXIT

case "$STUDIO_SIGNING" in
  developer-id)
    [[ "$GITHUB_REF" == refs/heads/main ]] || { echo 'Sign only on main'; exit 1; }
    : "${APPLE_CERTIFICATE:?Set DEVELOPER_ID_CERTIFICATE}"
    : "${APPLE_CERTIFICATE_PASSWORD:?Set DEVELOPER_ID_CERTIFICATE_PASSWORD}"
    : "${APPLE_DEVELOPMENT_TEAM:?Set APPLE_DEVELOPMENT_TEAM}"
    : "${APPLE_API_KEY:?Set APPLE_API_KEY}"
    : "${APPLE_API_ISSUER:?Set APPLE_API_ISSUER}"
    export APPLE_API_KEY_PATH="$scratch/AuthKey.p8"
    # The private key needs restrictive permissions. Keep the app readable for other users.
    (
      umask 077
      printf '%s' "${APPLE_API_KEY_BASE64:?Set APPLE_API_KEY_BASE64}" | base64 -D > "$APPLE_API_KEY_PATH"
    )
    unset APPLE_API_KEY_BASE64
    identity='Developer ID Application:'
    ;;
  test)
    unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_API_KEY APPLE_API_ISSUER APPLE_API_KEY_BASE64
    identity='-'
    ;;
  *) echo 'Unsupported macOS signing mode'; exit 1 ;;
esac

# Tauri signs, notarizes and staples the app before creating the updater archive.
printf '{"bundle":{"macOS":{"signingIdentity":"%s","hardenedRuntime":true}}}\n' "$identity" > "$scratch/config.json"
npm exec -w @wondershine/studio -- tauri bundle --ci --target "$STUDIO_TARGET" --bundles app,dmg --config "$scratch/config.json"
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PASSWORD

verify_identity() {
  local details
  details=$(codesign --display --verbose=4 "$1" 2>&1)
  grep -q '^Authority=Developer ID Application:' <<< "$details"
  grep -Fxq "TeamIdentifier=$APPLE_DEVELOPMENT_TEAM" <<< "$details"
  grep -q '^Timestamp=' <<< "$details"
}

verify_app() {
  codesign --verify --deep --strict --verbose=2 "$1"
  if [[ "$STUDIO_SIGNING" == developer-id ]]; then
    verify_identity "$1"
    codesign --display --verbose=4 "$1" 2>&1 | grep 'flags=.*runtime'
    xcrun stapler validate "$1"
    spctl --assess --type execute --verbose=4 "$1"
  fi
}

bundle="apps/studio/src-tauri/target/$STUDIO_TARGET/release/bundle"
verify_app "$bundle/macos/WonderShine Studio.app"
mkdir "$scratch/updater"
tar -xzf "$bundle"/macos/*.app.tar.gz -C "$scratch/updater"
verify_app "$scratch/updater/WonderShine Studio.app"

images=("$bundle"/dmg/*.dmg)
[[ "${#images[@]}" == 1 && -f "${images[0]}" ]]
image="${images[0]}"
if [[ "$STUDIO_SIGNING" == developer-id ]]; then
  # The disk image is a separate download. Tauri signs it without submitting it to Apple.
  verify_identity "$image"
  xcrun notarytool submit "$image" --key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" \
    --issuer "$APPLE_API_ISSUER" --wait --output-format json > "$scratch/submission.json"
  plutil -extract id raw "$scratch/submission.json"
  status=$(plutil -extract status raw "$scratch/submission.json")
  [[ "$status" == Accepted ]] || { echo "DMG notarization: $status"; exit 1; }
  xcrun stapler staple "$image"
  xcrun stapler validate "$image"
  codesign --verify --strict --verbose=2 "$image"
  spctl --assess --type open --context context:primary-signature --verbose=4 "$image"
fi
hdiutil verify "$image"
(
  hdiutil attach -nobrowse -readonly -mountpoint "$scratch/mounted" "$image"
  trap 'hdiutil detach "$scratch/mounted"' EXIT
  verify_app "$scratch/mounted/WonderShine Studio.app"
)
echo "Verified application, updater archive and disk image for $STUDIO_PLATFORM ($STUDIO_SIGNING)"
