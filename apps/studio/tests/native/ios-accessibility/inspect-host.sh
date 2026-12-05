#!/usr/bin/env bash
set -euo pipefail
udid="$1"
bundle=wang.jiaxiang.wondershine-studio
dest=apps/studio/test-results/ios-simulator
data=$(xcrun simctl get_app_container "$udid" "$bundle" data)
for size in large accessibility-extra-large; do
  xcrun simctl ui "$udid" content_size "$size"
  pid=$(xcrun simctl launch "$udid" "$bundle" | awk '{print $NF}')
  sleep 5
  xcrun lldb --batch -p "$pid"     -o 'expr -l objc++ -- @import UIKit;'     -o 'expr -l objc++ -- @import WebKit;'     -o 'expr -l objc++ -- id $view = [[[UIApplication sharedApplication] windows] firstObject]'     -o 'expr -l objc++ -- while ($view && ![$view isKindOfClass:[WKWebView class]]) { $view = [[$view subviews] firstObject]; }'     -o 'expr -l objc++ -O -- $view'     -o 'expr -l objc++ -- (void)[(WKWebView *)$view evaluateJavaScript:@"JSON.stringify({url:location.pathname,meta:document.querySelector(\"meta[name=viewport]\").content,screen:screen.height,innerHeight,visual:visualViewport.height,client:document.documentElement.clientHeight,main:document.querySelector(\".native-shell-connecting\")?.offsetHeight,scale:getComputedStyle(document.documentElement).webkitTextSizeAdjust,probe:document.querySelector(\".native-system-font\") && getComputedStyle(document.querySelector(\".native-system-font\")).fontSize,heading:getComputedStyle(document.querySelector(\"h1\")).fontSize})" completionHandler:^(id v,NSError *e){[(NSString *)(v ?: [e description]) writeToFile:[NSTemporaryDirectory() stringByAppendingPathComponent:@"studio-layout.json"] atomically:YES encoding:NSUTF8StringEncoding error:nil];}]'     -o detach > "$dest/inspector-$size.txt" 2>&1 || true
  sleep 2
  if [[ -f "$data/tmp/studio-layout.json" ]]; then mv "$data/tmp/studio-layout.json" "$dest/layout-$size.json"; fi
  xcrun simctl terminate "$udid" "$bundle"
done
