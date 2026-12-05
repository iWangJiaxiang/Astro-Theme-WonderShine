#!/usr/bin/env bash
set -euo pipefail
results="$PWD/apps/studio/test-results/ios-simulator"
fixture="$PWD/apps/studio/tests/native/ios-accessibility"
name=$(jq -er .device "$results/result.json")
udid=$(xcrun simctl list devices available -j | jq -er --arg name "$name" '[.devices | to_entries[] | select(.key | contains("iOS")) | .value[] | select(.name == $name)] | first.udid')
xcodegen generate --spec "$fixture/project.yml" --project "$RUNNER_TEMP"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl bootstatus "$udid" -b
trap 'xcrun simctl ui "$udid" content_size large; xcrun simctl shutdown "$udid"' EXIT
for size in large accessibility-extra-large; do
  xcrun simctl ui "$udid" content_size "$size"
  bundle="$RUNNER_TEMP/connection-$size.xcresult"
  result=0
  xcodebuild test -project "$RUNNER_TEMP/StudioAccessibility.xcodeproj" -scheme StudioAccessibility \
    -destination "platform=iOS Simulator,id=$udid" -parallel-testing-enabled NO \
    -derivedDataPath "$RUNNER_TEMP/studio-ui-build" -resultBundlePath "$bundle" || result=$?
  if [[ -d "$bundle" ]]; then
    xcrun xcresulttool export attachments --path "$bundle" --output-path "$results/connection-$size"
  fi
  [[ "$result" == 0 ]]
done
