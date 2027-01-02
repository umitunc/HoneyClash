# HoneyClash Online — Multi-Platform Store Publishing Kit

All builds, icons, manifests, privacy policies, and HTML5 portal bundles are prepared and ready for submission.

## Live URLs
- **Landing Page:** https://honeyclush.truncgil.com/
- **Playable Web / PWA:** https://honeyclush.truncgil.com/play
- **Embed URL (HTML5 Portals):** https://honeyclush.truncgil.com/play?embed=1
- **Privacy Policy (COPPA / GDPR-K):** https://honeyclush.truncgil.com/privacy
- **Terms of Service:** https://honeyclush.truncgil.com/terms
- **Live Server Health Check:** https://honeyclush.truncgil.com/health

## Store Listing Metadata (English)
- **Title:** HoneyClash Online
- **Subtitle:** Cute 3D Low-Poly 1v1 Bee Duel
- **Category:** Games → Arcade / Family / Kids
- **Age Rating:** Everyone (ESRB E) / PEGI 3 / Apple 4+
- **Short Description:** Gather nectar from 8 magical low-poly flowers, soar through golden breeze rings, defend your hive from honey raiders, and duel friends online or offline!
- **Keywords:** bee game, honey clash, low poly 3d, kids arcade, family game, 1v1 multiplayer, flowers, cute bees, offline game

## Store Listing Metadata (Türkçe)
- **Başlık:** HoneyClash Online
- **Alt Başlık:** Sevimli 3B Low-Poly 1v1 Arı Düellosu
- **Kısa Açıklama:** 8 büyülü low-poly çiçekten nektar topla, altın rüzgar halkalarından geç, kovanını bal porsuklarından koru ve arkadaşlarınla çevrimiçi veya çevrimdışı yarış!

## Privacy & Safety Answers (All Stores)
- **Collects personal data?** No (0 PII, no email/login/camera/location).
- **Third-party ad trackers?** No.
- **In-app purchases?** No.
- **Offline playable?** Yes (Single Player vs Bot runs locally in-browser/app).

## Ready-Made Promotional Graphics (`store-assets/`)
- `feature-graphic-1024x500.png` — Google Play Feature Graphic
- `ms-store-hero-1920x1080.png` — Microsoft Store Hero Banner
- `ms-store-poster-720x1080.png` — Microsoft Store Poster Art
- `portal-cover-630x500.png` — itch.io / HTML5 Portal Cover
- `portal-banner-1280x720.png` — Portal Wide Banner
- `portal-thumb-512x512.png` — Square Portal Thumbnail
- `portal-thumb-512x384.png` — 4:3 Portal Thumbnail
- `public/icons/icon-1024.png` — Apple App Store 1024x1024 opaque icon

## 1-Command Release Build Steps

### 1. HTML5 Game Portals (itch.io, CrazyGames, Poki, GameMonetize, GamePix, GameJolt)
```bash
npm run build:portal
# Upload: release/honeyclash-html5-portal.zip
```

### 2. Google Play Store (Android `.aab`)
```bash
npm run build:app
npx cap sync android
# Copy android/keystore.properties.example -> android/keystore.properties with your upload keystore
cd android && ./gradlew bundleRelease
# Output: android/app/build/outputs/bundle/release/app-release.aab
```

### 3. Apple App Store (iOS `.ipa`, requires macOS + Xcode)
```bash
npm run build:app
npx cap sync ios
npx cap open ios
# In Xcode: Select Signing Team, Product -> Archive -> Distribute to App Store Connect
# PrivacyInfo.xcprivacy & opaque 1024x1024 AppIcon are already included!
```

### 4. Microsoft Store (Windows `.exe` / `.msix`)
```bash
# Option A (Tauri v2 native desktop app):
npm install -g @tauri-apps/cli # or npx @tauri-apps/cli build
npx @tauri-apps/cli build
# Option B (Instant MSIX via PWABuilder):
# Open https://www.pwabuilder.com -> Enter https://honeyclush.truncgil.com/play -> Download Windows MSIX package
```

### 5. Mac App Store (macOS `.app` / `.pkg`, requires macOS)
```bash
npx @tauri-apps/cli build --target universal-apple-darwin
# Entitlements.plist (app-sandbox + network.client) is already configured in src-tauri/
```
