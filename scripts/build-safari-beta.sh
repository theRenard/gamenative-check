#!/bin/bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
output="$root/build/safari-beta"
stage="$(mktemp -d "$root/.safari-beta.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT

if [[ -z "${DEVELOPER_DIR:-}" && -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi

app="$stage/Game Check.app"
extension="$app/Contents/PlugIns/Game Check Extension.appex"
mkdir -p "$app/Contents/MacOS" "$extension/Contents/MacOS" "$extension/Contents/Resources"
ditto "$root/extension" "$extension/Contents/Resources"

mkdir -p "$app/Contents/Resources"
sips -s format icns "$root/extension/icons/icon-128.png" \
  --out "$app/Contents/Resources/GameCheck.icns" >/dev/null

cat > "$stage/main.m" <<'OBJC'
#import <AppKit/AppKit.h>
#import <SafariServices/SafariServices.h>

int main(void) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app activateIgnoringOtherApps:YES];
        NSAlert *alert = [[NSAlert alloc] init];
        alert.messageText = @"Game Check for Safari";
        alert.informativeText = @"Enable Allow unsigned extensions in Safari’s Developer settings, then enable Game Check in Extensions. Safari resets the unsigned-extensions permission when it quits.";
        [alert addButtonWithTitle:@"Open Safari Extensions"];
        [alert addButtonWithTitle:@"Quit"];
        if ([alert runModal] == NSAlertFirstButtonReturn) {
            __block BOOL finished = NO;
            [SFSafariApplication showPreferencesForExtensionWithIdentifier:@"com.therenard.gamecheck.extension"
                completionHandler:^(NSError *error) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (error) {
                        NSAlert *failure = [[NSAlert alloc] init];
                        failure.messageText = @"Open Safari Settings → Extensions";
                        failure.informativeText = error.localizedDescription;
                        [failure runModal];
                    }
                    finished = YES;
                });
            }];
            NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:10];
            while (!finished && deadline.timeIntervalSinceNow > 0) {
                [[NSRunLoop mainRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
            }
        }
    }
    return 0;
}
OBJC

cat > "$stage/handler.m" <<'OBJC'
#import <Foundation/Foundation.h>

@interface GameCheckExtensionHandler : NSObject <NSExtensionRequestHandling>
@end

@implementation GameCheckExtensionHandler
- (void)beginRequestWithExtensionContext:(NSExtensionContext *)context {
    [context completeRequestReturningItems:@[] completionHandler:nil];
}
@end
OBJC

xcrun --sdk macosx clang -fobjc-arc -mmacosx-version-min=13.0 -framework AppKit -framework SafariServices \
  "$stage/main.m" -o "$app/Contents/MacOS/GameCheck"
xcrun --sdk macosx clang -fobjc-arc -fapplication-extension -mmacosx-version-min=13.0 \
  -framework Foundation -e _NSExtensionMain "$stage/handler.m" -o "$extension/Contents/MacOS/GameCheckExtension"

python3 - "$app" "$extension" <<'PY'
import json
import plistlib
import sys
from pathlib import Path

app, extension = map(Path, sys.argv[1:])
version = json.loads((extension / "Contents/Resources/manifest.json").read_text())["version"]
common = {
    "CFBundleInfoDictionaryVersion": "6.0",
    "CFBundleShortVersionString": version,
    "CFBundleVersion": version,
    "CFBundleDevelopmentRegion": "en",
    "CFBundleDisplayName": "Game Check",
    "CFBundleName": "Game Check",
    "LSMinimumSystemVersion": "13.0",
}
for bundle, fields in [
    (app, {"CFBundleIdentifier": "com.therenard.gamecheck", "CFBundleExecutable": "GameCheck", "CFBundlePackageType": "APPL", "CFBundleIconFile": "GameCheck.icns"}),
    (extension, {
        "CFBundleIdentifier": "com.therenard.gamecheck.extension",
        "CFBundleExecutable": "GameCheckExtension",
        "CFBundlePackageType": "XPC!",
        "NSExtension": {
            "NSExtensionPointIdentifier": "com.apple.Safari.web-extension",
            "NSExtensionPrincipalClass": "GameCheckExtensionHandler",
        },
    }),
]:
    (bundle / "Contents/Info.plist").write_bytes(plistlib.dumps(common | fields))
Path(app.parent / "sandbox.plist").write_bytes(plistlib.dumps({"com.apple.security.app-sandbox": True}))
PY
codesign --force --sign - --entitlements "$stage/sandbox.plist" "$extension"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
mkdir -p "$output"
if [[ -e "$output/Game Check.app" ]]; then
  mv "$output/Game Check.app" "$stage/previous.app"
fi
if ! mv "$app" "$output/"; then
  if [[ -e "$stage/previous.app" ]]; then mv "$stage/previous.app" "$output/Game Check.app"; fi
  exit 1
fi
printf '%s\n' "$output/Game Check.app"
