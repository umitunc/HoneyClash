"""Populate native Android, iOS, and Tauri (Windows/macOS) icons & Apple PrivacyInfo.xcprivacy."""

import json
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON_1024 = os.path.join(ROOT, "public", "icons", "icon-1024.png")
MASK_512 = os.path.join(ROOT, "public", "icons", "maskable-icon-512.png")


def main():
    base = Image.open(ICON_1024).convert("RGB")
    mask = Image.open(MASK_512).convert("RGB")

    # 1. Android mipmap launcher icons
    android_res = os.path.join(ROOT, "android", "app", "src", "main", "res")
    if os.path.isdir(android_res):
        densities = {
            "mipmap-mdpi": 48,
            "mipmap-hdpi": 72,
            "mipmap-xhdpi": 96,
            "mipmap-xxhdpi": 144,
            "mipmap-xxxhdpi": 192,
        }
        for folder, px in densities.items():
            d = os.path.join(android_res, folder)
            os.makedirs(d, exist_ok=True)
            base.resize((px, px), Image.Resampling.LANCZOS).save(os.path.join(d, "ic_launcher.png"))
            mask.resize((px, px), Image.Resampling.LANCZOS).save(os.path.join(d, "ic_launcher_round.png"))
            fg_px = int(px * 2.25)
            mask.resize((fg_px, fg_px), Image.Resampling.LANCZOS).save(os.path.join(d, "ic_launcher_foreground.png"))
        print("Android icons populated.")

    # 2. iOS AppIcon.appiconset + PrivacyInfo.xcprivacy
    ios_app = os.path.join(ROOT, "ios", "App", "App")
    if os.path.isdir(ios_app):
        iconset = os.path.join(ios_app, "Assets.xcassets", "AppIcon.appiconset")
        os.makedirs(iconset, exist_ok=True)
        base.save(os.path.join(iconset, "AppIcon-512@2x.png"))
        contents = {
            "images": [
                {
                    "filename": "AppIcon-512@2x.png",
                    "idiom": "universal",
                    "platform": "ios",
                    "size": "1024x1024",
                }
            ],
            "info": {"author": "xcode", "version": 1},
        }
        with open(os.path.join(iconset, "Contents.json"), "w", encoding="utf-8") as f:
            json.dump(contents, f, indent=2)

        privacy_xml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key>
  <false/>
  <key>NSPrivacyTrackingDomains</key>
  <array/>
  <key>NSPrivacyCollectedDataTypes</key>
  <array/>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key>
      <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array>
        <string>CA92.1</string>
      </array>
    </dict>
  </array>
</dict>
</plist>
"""
        with open(os.path.join(ios_app, "PrivacyInfo.xcprivacy"), "w", encoding="utf-8") as f:
            f.write(privacy_xml)
        print("iOS iconset & PrivacyInfo.xcprivacy populated.")

    # 3. Tauri v2 (Windows Microsoft Store + macOS Mac App Store) icons
    tauri_icons = os.path.join(ROOT, "src-tauri", "icons")
    os.makedirs(tauri_icons, exist_ok=True)
    for name, px in [
        ("32x32.png", 32),
        ("128x128.png", 128),
        ("128x128@2x.png", 256),
        ("icon.png", 512),
        ("Square30x30Logo.png", 30),
        ("Square44x44Logo.png", 44),
        ("Square71x71Logo.png", 71),
        ("Square89x89Logo.png", 89),
        ("Square107x107Logo.png", 107),
        ("Square142x142Logo.png", 142),
        ("Square150x150Logo.png", 150),
        ("Square284x284Logo.png", 284),
        ("Square310x310Logo.png", 310),
        ("StoreLogo.png", 50),
    ]:
        base.resize((px, px), Image.Resampling.LANCZOS).save(os.path.join(tauri_icons, name))
    base.resize((256, 256), Image.Resampling.LANCZOS).save(
        os.path.join(tauri_icons, "icon.ico"),
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("Tauri Windows/macOS icons populated.")


if __name__ == "__main__":
    main()
