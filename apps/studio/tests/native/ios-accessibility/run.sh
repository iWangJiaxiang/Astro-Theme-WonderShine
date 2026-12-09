#!/usr/bin/env bash
set -euo pipefail
results="$PWD/apps/studio/test-results/ios-simulator"
fixture="$PWD/apps/studio/tests/native/ios-accessibility"
udid=$(jq -er .udid "$results/device.json")
xcodegen generate --spec "$fixture/project.yml" --project "$fixture"
# The first-use QuickPath tips replace the software keyboard on a clean device.
xcrun simctl spawn "$udid" defaults write com.apple.keyboard.ContinuousPath DidShowContinuousPathIntroduction -bool true
build="$RUNNER_TEMP/studio-ui-build"
xcodebuild build-for-testing -project "$fixture/StudioAccessibility.xcodeproj" -scheme StudioAccessibility \
  -destination "platform=iOS Simulator,id=$udid" -derivedDataPath "$build"
shopt -s nullglob
plans=("$build"/Build/Products/*.xctestrun)
[[ ${#plans[@]} == 1 ]] || { echo "Expected one Studio UI test plan, found ${#plans[@]}" >&2; exit 1; }
heights=()
failed=0
for size in large accessibility-extra-large; do
  xcrun simctl ui "$udid" content_size "$size"
  bundle="$RUNNER_TEMP/connection-$size.xcresult"
  result=0
  xcodebuild test-without-building -xctestrun "${plans[0]}" \
    -destination "platform=iOS Simulator,id=$udid" -parallel-testing-enabled NO \
    -resultBundlePath "$bundle" || result=$?
  if [[ -d "$bundle" ]]; then
    xcrun xcresulttool export attachments --path "$bundle" --output-path "$results/connection-$size"
  fi
  if [[ "$result" != 0 ]]; then failed=$result; continue; fi
  path=$(jq -er '.[].attachments[] | select(.suggestedHumanReadableName | startswith("repository-label-height_")) | .exportedFileName' "$results/connection-$size/manifest.json")
  heights+=("$(cat "$results/connection-$size/$path")")
done
[[ $failed == 0 ]] || exit "$failed"
awk -v normal="${heights[0]}" -v enlarged="${heights[1]}" 'BEGIN {print "Repository URL label heights:", normal, enlarged; exit !(normal > 0 && enlarged > normal)}'
