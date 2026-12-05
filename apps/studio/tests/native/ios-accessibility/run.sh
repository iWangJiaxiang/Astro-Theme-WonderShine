#!/usr/bin/env bash
set -euo pipefail
results="$PWD/apps/studio/test-results/ios-simulator"
fixture="$PWD/apps/studio/tests/native/ios-accessibility"
udid=$(jq -er .udid "$results/result.json")
xcodegen generate --spec "$fixture/project.yml" --project "$fixture"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl bootstatus "$udid" -b
trap 'xcrun simctl ui "$udid" content_size large; xcrun simctl shutdown "$udid"' EXIT
heights=()
for size in large accessibility-extra-large; do
  xcrun simctl ui "$udid" content_size "$size"
  bundle="$RUNNER_TEMP/connection-$size.xcresult"
  result=0
  xcodebuild test -project "$fixture/StudioAccessibility.xcodeproj" -scheme StudioAccessibility \
    -destination "platform=iOS Simulator,id=$udid" -parallel-testing-enabled NO \
    -derivedDataPath "$RUNNER_TEMP/studio-ui-build" -resultBundlePath "$bundle" || result=$?
  if [[ -d "$bundle" ]]; then
    xcrun xcresulttool export attachments --path "$bundle" --output-path "$results/connection-$size"
  fi
  [[ "$result" == 0 ]] || exit "$result"
  path=$(jq -er '.[].attachments[] | select(.suggestedHumanReadableName | startswith("repository-label-height_")) | .exportedFileName' "$results/connection-$size/manifest.json")
  heights+=("$(cat "$results/connection-$size/$path")")
done
awk -v normal="${heights[0]}" -v enlarged="${heights[1]}" 'BEGIN {print "Repository URL label heights:", normal, enlarged; exit !(normal > 0 && enlarged > normal)}'
