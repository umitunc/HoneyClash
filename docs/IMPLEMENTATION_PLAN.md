# BalArısı Online — Görsel Mockup'lar ve Revize Uygulama Planı (v2)

> [!NOTE]
> Bu doküman yalnızca **tasarım mockup'larını, 3B varlık (asset) değerlendirmesini ve revize mimari uygulama planını** içerir. Referans prototip: `ari-saf-webgl.html`.

---

## 1. Nano Banana Görsel Mockup'ları

1. **Lobi & Online Eşleştirme Ekranı**
   ![Lobi ve Online Eşleştirme](./mockups/01-lobby-matchmaking.jpg)
2. **Ana 3B Oyun Arenası & HUD**
   ![Ana 3B Oyun Arenası ve HUD](./mockups/02-arena-gameplay-hud.jpg)
3. **Kovan Hırsızı & El Sokma Aksiyonu**
   ![Kovan Hırsızı ve El Sokma Aksiyonu](./mockups/03-hive-raider-sting-action.jpg)
4. **Maç Sonu & Gelecek Mobil Konsepti**
   ![Maç Sonu Özet Ekranı ve Mobil Konsept](./mockups/04-match-result-mobile-preview.jpg)

---

## 2. Oyun Mekaniği & Kurallar Tasarımı

| Bileşen | Tasarım Detayı |
| :--- | :--- |
| **Arena & Kovanlar** | Sol Ağaç (`x = -24`) üzerinde **Sol Kovan (Altın Sarı)**, Sağ Ağaç (`x = +24`) üzerinde **Sağ Kovan (Turkuaz)**. Ortada simetrik 3B çiçek çayırı. |
| **Eşleştirme & Başlangıç** | WebSocket üzerinden 2 oyuncu kuyrukta veya 4 haneli özel oda koduyla eşleşir. Eşleşme olunca `3 → 2 → 1 → BAŞLA!` geri sayımı çalışır. Tek başına test için sunucu taraflı **Bot Rakip** seçeneği bulunur. |
| **Çiçek Çeşitleri (Farklı Puan & Polen)** | **Papatya** (30 polen · `1x` puan · yaygın), **Lavanta** (50 polen · `1.5x` puan), **Gelincik** (65 polen · `2x` puan), **Altın Ayçiçeği** (100 polen · `3x` puan · orta hat). Çiçek boşalınca bekleme süresi sonunda yeniden açar. |
| **Polen Toplama & Kovan Balı** | Arı çiçeğe yaklaşınca veya `F` ile konunca polen sepeti dolar (`0..100`, arka bacak sepetleri büyür). Kendi kovanına yaklaşınca toplanan polen otomatik olarak **Kovan Balı** skoruna eklenir. |
| **Kovan Hırsızları & Sokma** | Belirli aralıklarla ağaç gövdesinden kovana bir hırsız tırmanır (`climbing → reaching → stealing`). Eliyle kovanı ellediği sürece bal çalar. Oyuncu `X` / Sağ Tık ile 3B iğne fırlatıp **elini sokarsa** hırsız geri düşer ve savunan arı **+15 Bal Savunma Bonusu** kazanır. (Rakip arıya isabet eden iğne ise kısa sersemletme + az miktarda polen düşürme uygular.) |
| **Süre & Kazanma** | Varsayılan **60 saniye** (lobide `60s / 90s / 120s` seçilebilir, konfigüre edilebilir). Süre bittiğinde en yüksek Kovan Balı skoruna sahip oyuncu kazanır. |

---

## 3. 3B Varlık Stratejisi & Görsel Üretim Hattı (Asset Pipeline)

### 3.1 Canlı Doğrulanmış Ücretsiz / CC0 Kaynaklar

| Kaynak | Lisans | İndirme Yöntemi | Doğrulanan / Önerilen Varlıklar |
| :--- | :--- | :--- | :--- |
| **Poly Haven Open API** (`api.polyhaven.com`) | **%100 CC0** | CLI üzerinden doğrudan indirilebilir (**canlı doğrulandı**) | **PBR Dokular**: `leafy_grass`, `grass_ground`, `tree_bark_03`, `bark_brown_02`, `moss_wood`<br>**3B glTF/GLB Modeller**: `jacaranda_tree`, `island_tree_01`, `grass_medium_01`, `flower_gazania`, `flower_ursinia`, `rock_moss_set_01`<br>**Altın Saat HDRI**: `bloem_field_sunrise`, `autumn_meadow`, `autumn_field_puresky` |
| **Quaternius** | **%100 CC0** | Paket indirme (`.glb` / `.fbx` / `.blend`) | *Stylized Nature MegaKit* (stilize meşe ağaçları, yaprak kümeleri, çiçekler, kayalar), *Ultimate Animated Character Pack* (iskeletli/rigged tırmanıcı hırsız karakteri) |
| **Poly Pizza & Kenney** | **CC0 / CC-BY** (tek tek kontrol edilir) | Doğrudan `.glb` indirme | Hafif web-uyumlu stilize kovan, doğa ve dekor prop'ları |

> Yerel ortamda `blender` ve `gltf-transform` şu an kurulu değildir. **Poly Haven Open API**'den tek komutluk `scripts/fetch-cc0-assets.mjs` ile 1K PBR dokular, HDRI ve glTF modeller `public/assets/` altına indirilip lisans kaydı (`docs/ASSETS_LICENSES.md`) otomatik oluşturulabilir.

### 3.2 Yaklaşım Karşılaştırması (Hazır `.glb` vs Prosedürel vs Hibrit)

| Varlık | Sadece Hazır `.glb` | Sadece Elle/Prosedürel Kod | Önerilen **Hibrit** Strateji | Kalite / Performans / Hitbox Uyumu |
| :--- | :--- | :--- | :--- | :--- |
| **Arı (`ari-saf-webgl.html`)** | Stil uyuşmaz, kontrol kaybolur | **Çok yüksek** — hazır kod mevcut | **Prosedürel Port (`BeeAssetBuilder`)** | Kitin vernik PBR, damarlı kanat dokusu (`wingTex`), büyüyen polen sepetleri ve uzayan iğne korunur; 2 arı + mobil için GPU instanced kıl/tüy katmanı kullanılır. |
| **Çayır & Çimen** | Büyük arazi `.glb` ağır, rüzgar statik | Düz yeşil zemin yapay görünür | **Hibrit**: Poly Haven `leafy_grass` PBR zemin + `THREE.InstancedMesh` rüzgar shader'lı (`onBeforeCompile`) çimen | Tek draw-call'da masaüstünde **15.000+**, mobilde **4.000** dalgalanan çimen bıçağı. |
| **Sol & Sağ Ağaçlar** | Soket ve tırmanma yüzeyi her modelde farklı | Prosedürel silindir gövde plastik durur | **Hibrit**: Poly Haven `tree_bark_03` PBR kabuk + organik spline gövde/dal + instanced yaprak kümeleri (veya `HiveSocket` hizalanmış Quaternius `.glb`) | Hırsızın tırmandığı gövde ile kovan dalı sunucu hitbox koordinatlarıyla (`x = ±24`, `y = 5.6`) milimetrik hizalanır. |
| **Asılı Kovanlar** | Dinamik bal/tehlike efekti sınırlı | `LatheGeometry` + altıgen petek bump + `MeshPhysicalMaterial` bal ile **çok iyi** | **Prosedürel Ana Model + Opsiyonel `beehive.glb` Override** | Bal seviyesi, sallanma ve saldırı uyarısı doğrudan koddan sürülür. |
| **4 Çiçek Türü** | Polen azalma/açma animasyonu ek iş ister | Siluet + renk/PBR ile **çok temiz ve okunaklı** | **Prosedürel Hero Modeller + Opsiyonel CC0 GLB** | Her tür uzaktan ayırt edilir, `pollen / maxPollen` animasyonu doğal çalışır. |
| **Kovan Hırsızı & Eli** | **En yüksek kazanım**: rigged `.glb` (Quaternius/Mixamo + `AnimationMixer`) | Elle primitive'lerle insan çizmek görsel olarak en zayıf kısım | **Öncelikli Rigged CC0 `.glb` + Prosedürel Eklemli Fallback** | El hedef noktası (`handPos`) iskelet kemiğine bağlanır; `.glb` yoksa fallback devreye girer. |
| **Gökyüzü & Işık** | Hazır HDRI en doğal yansımayı verir | Basit gradyan fakir kalır | **Poly Haven Altın Saat HDRI** (`bloem_field_sunrise` / `autumn_meadow`) | Kitin ve kanatlarda gerçekçi güneş yansıması + yumuşak ortam ışığı. |

### 3.3 SOLID `IAssetProvider` & `AssetRegistry` Mimarisi

```mermaid
flowchart TD
    Manifest["public/assets/manifest.json (Varlık Kayıt Tablosu)"]
    Registry["AssetRegistry (IAssetProvider Implementasyonu)"]
    Loaders["Singleton Loader Hattı (GLTFLoader · DRACO · Meshopt · KTX2 · RGBELoader)"]
    CC0["public/assets/ (Poly Haven 1K PBR · HDRI · CC0 GLB)"]
    Fallback["Prosedürel Üreticiler (Bee · Hive · Tree · Flower · Raider Fallback)"]
    Factories["3B Sahne Fabrikaları (SceneManager · ArenaMeshFactory · BeeMeshFactory)"]
    Fetch["scripts/fetch-cc0-assets.mjs (Tek Komutla CC0 İndirici + Lisans Raporu)"]

    Fetch -.-> CC0
    Manifest --> Registry
    Registry --> Loaders
    Loaders --> CC0
    Registry -->|"Dosya yoksa / çevrimdışıysa"| Fallback
    Registry --> Factories
```

- İleride yeni bir `hive.glb`, `oak_tree.glb` veya `raider.glb` dosyasını `public/assets/models/` içine ekleyip `manifest.json`'da tanımladığınızda **tek satır kod değiştirmeden** aktif olur.
- Eksik/çevrimdışı dosyalarda oyun çökmez; ilgili prosedürel üreticiye sessizce düşer.

---

## 4. Sistem Mimarisi (Dikey Akış)

```mermaid
flowchart TD
    subgraph Client["Web İstemcisi (TypeScript + Three.js + Vite)"]
        UI["UI Katmanı (Lobi · 3-2-1 · HUD · Sonuç)"]
        Input["IInputSource (Klavye/Fare & Mobil Dokunmatik)"]
        App["GameApp (İstemci Durumu & Enterpolasyon)"]
        Assets["AssetRegistry (GLB + Poly Haven PBR/HDRI + Fallback)"]
        Render["3B Motor (SceneManager · Bee · Arena · Raider · EffectsPool)"]
        WsC["WsGameClient (WebSocket İstemcisi)"]
    end

    subgraph Shared["Ortak Çekirdek — src/shared (DOM & Node Bağımsız)"]
        Domain["Domain Tipleri & Arayüzler (SOLID Ports)"]
        Catalog["FlowerCatalog & GameConfig"]
        Protocol["WebSocket Mesaj Şeması (C2S / S2C)"]
        Sim["Saf Simülasyon (Flight · Flower · Raider · Combat · MatchEngine)"]
    end

    subgraph Server["Yetkili Oyun Sunucusu (Node.js + ws)"]
        Gateway["WsServerGateway (/ws + Statik Sunum)"]
        MM["Matchmaker (1v1 Kuyruk · Özel Oda · Bot)"]
        Room["MatchRoom (30Hz Sabit Fizik · 20Hz Snapshot)"]
        Bot["BotPlayerController (IPlayerController)"]
    end

    UI --> App
    Input --> App
    App --> Render
    Assets --> Render
    App <--> WsC
    WsC <-->|"JSON / WebSocket (/ws)"| Gateway
    Gateway --> MM
    MM --> Room
    Room --> Sim
    Bot --> Room
    App -.-> Protocol
    Room -.-> Protocol
    Sim --> Domain
    Sim --> Catalog
```

### WebSocket Maç Akışı

```mermaid
sequenceDiagram
    participant P1 as Oyuncu 1 (Sol)
    participant S as WebSocket Sunucusu
    participant P2 as Oyuncu 2 (Sağ)

    P1->>S: join_queue (name, durationSec: 60)
    S-->>P1: queue_status (position: 1)
    P2->>S: join_queue (name, durationSec: 60)
    S-->>P1: match_found (side: left, opponent)
    S-->>P2: match_found (side: right, opponent)
    loop 3 - 2 - 1 Geri Sayım
        S-->>P1: event (countdown_tick: 3, 2, 1)
        S-->>P2: event (countdown_tick: 3, 2, 1)
    end
    S-->>P1: event (match_start)
    S-->>P2: event (match_start)
    loop Oyun Döngüsü (Input 30Hz / Snapshot 20Hz)
        P1->>S: player_input (WASD, F, X, cameraYaw)
        P2->>S: player_input (WASD, F, X, cameraYaw)
        S-->>P1: snapshot (bees, hives, flowers, raiders, stingers, timer)
        S-->>P2: snapshot (bees, hives, flowers, raiders, stingers, timer)
    end
    S-->>P1: event (match_end, summary)
    S-->>P2: event (match_end, summary)
```

---

## 5. SOLID Prensipleri & Güncellenmiş Dizin Yapısı

Her kaynak dosya **300–350 satırın altında** tutulacak ve bağımlılık yönü daima `Domain ← Application ← Infrastructure / Presentation` olacak:

| Prensip | Projede Uygulama Karşılığı |
| :--- | :--- |
| **S — Single Responsibility** | `FlightPhysics`, `FlowerSystem`, `RaiderSystem`, `CombatSystem`, `Matchmaker`, `AssetRegistry`, `BeeMeshFactory`, `ArenaMeshFactory`, `GrassFieldFactory`, `RaiderMeshFactory`, `EffectsPool`. |
| **O — Open/Closed** | Yeni çiçek için `flowerCatalog.ts`; yeni/değiştirilmiş 3B model (`.glb`) için `public/assets/manifest.json` güncellemesi yeterlidir. |
| **L — Liskov Substitution** | `WsClientSession` ve `BotPlayerController` (`IPlayerController`); `KeyboardMouseInput` ve `TouchInputAdapter` (`IInputSource`); GLB yükleyici ve prosedürel üretici (`IAssetProvider`). |
| **I — Interface Segregation** | `IClock`, `IRandom`, `IInputSource`, `IPlayerController`, `IAssetProvider`, `IDisposable`. |
| **D — Dependency Inversion** | `src/shared` ve `src/server/application` doğrudan `ws`, `THREE` veya `DOM` import etmez; istemci fabrikaları `IAssetProvider` soyutlamasına bağlıdır. |

```text
d:\Works\2026\BalArısı\
├── docs/
│   ├── IMPLEMENTATION_PLAN.md          # Kalıcı mimari doküman
│   ├── ASSETS_LICENSES.md              # İndirilen CC0 varlıkların kaynak/lisans tablosu
│   └── mockups/                        # 4 Nano Banana görselinin proje kopyaları
├── public/
│   └── assets/
│       ├── manifest.json               # GLB / PBR / Prosedürel kayıt tablosu
│       ├── hdri/                       # Poly Haven altın saat HDRI (1K .hdr)
│       ├── textures/                   # Poly Haven 1K PBR (leafy_grass, tree_bark_03 vb.)
│       └── models/                     # CC0 .glb modeller (raider, oak_tree, hive)
├── scripts/
│   └── fetch-cc0-assets.mjs            # Poly Haven CC0 API indirme scripti
├── src/
│   ├── shared/
│   │   ├── config/     (gameConfig.ts, flowerCatalog.ts)
│   │   ├── domain/     (types.ts, math.ts, interfaces.ts)
│   │   ├── protocol/   (messages.ts)
│   │   └── simulation/ (FlightPhysics.ts, FlowerSystem.ts, RaiderSystem.ts, CombatSystem.ts, MatchEngine.ts)
│   ├── server/
│   │   ├── main.ts
│   │   ├── application/    (Matchmaker.ts, MatchRoom.ts, BotPlayerController.ts)
│   │   └── infrastructure/ (WsClientSession.ts, SystemClock.ts)
│   └── client/
│       ├── main.ts
│       ├── styles/         (main.css)
│       ├── application/    (GameApp.ts, AudioEngine.ts)
│       ├── infrastructure/ (WsGameClient.ts, KeyboardMouseInput.ts, TouchInputAdapter.ts, AssetRegistry.ts)
│       └── presentation/   (SceneManager.ts, BeeMeshFactory.ts, ArenaMeshFactory.ts, GrassFieldFactory.ts, RaiderMeshFactory.ts, EffectsPool.ts, UiController.ts)
└── tests/
    ├── matchEngine.test.ts
    ├── raiderAndSting.test.ts
    └── matchmaker.test.ts
```

---

## 6. Revize Uygulama Fazları & Mobil Yol Haritası

1. **Faz 0 — 3B Varlık Hazırlığı:** `scripts/fetch-cc0-assets.mjs` ile Poly Haven CC0 1K PBR dokularını, HDRI gökyüzünü ve opsiyonel doğa `.glb` dosyalarını indir, `manifest.json` ve `docs/ASSETS_LICENSES.md` oluştur.
2. **Faz 1 — Saf Çekirdek (`src/shared`) & Birim Testleri:** Domain modelleri, WebSocket protokolü, uçuş/çiçek/hırsız/sokma simülasyonu ve `vitest` testleri.
3. **Faz 2 — Yetkili WebSocket Sunucusu (`src/server`):** 30Hz fizik döngüsü, 20Hz snapshot yayını, 1v1 kuyruk + özel oda + bot denetleyici.
4. **Faz 3 — Three.js 3B Web İstemcisi (`src/client`):** `AssetRegistry` (`GLTFLoader` + `DRACO` + `Meshopt` + `KTX2` + `RGBELoader` + fallback), `BeeMeshFactory` (`ari-saf-webgl.html` port), `ArenaMeshFactory` & `GrassFieldFactory` (15K/4K rüzgar shader'lı instanced çimen), `RaiderMeshFactory`, `EffectsPool`, `UiController` ve Web Audio.
5. **Faz 4 — Doğrulama:** `tsc --noEmit`, `vitest run`, `vite build` ve canlı tarayıcı üzerinden WebSocket eşleşme + 3-2-1 + 3B sahne görsel kontrolü.
6. **Faz 5 — Mobil Genişleme (Gelecek Aşama):** `src/shared/` doğrudan paylaşılır; `TouchInputAdapter` (`IInputSource`) ile **Capacitor / TWA** veya **React Native** paketlemesi, mobilde çimen (`4.000`), gölge ve DPR adaptif ölçeklemesi.

---

## 7. Onay Bekleyen Karar

1. **Hibrit (Önerilen):** Poly Haven CC0 PBR/HDRI + `ari-saf-webgl.html` arı portu + instanced rüzgar çimeni + GLB-ready `AssetRegistry` (hırsız/ağaç/kovan için `.glb` takılabilir + prosedürel fallback).
2. **Tam Hazır CC0 GLB Paketi:** Mümkün olan tüm çevre/hırsız varlıkları için dışarıdan indirilecek Quaternius/Poly Haven `.glb` seti (arı yine `ari-saf-webgl.html` portu).
3. **%100 Saf Prosedürel:** Sıfır harici indirme; tamamen Three.js geometrileri ve CanvasTexture/Shader dokularıyla en hızlı/hafif paket.
