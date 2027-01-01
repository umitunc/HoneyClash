import type { TranslationKey } from './en.js';

export const tr: Record<TranslationKey, string> = {
  // Page & Brand
  'page.title': 'BalArısı Online — 3B 1v1 Kovan Düellosu',
  'brand.tag': '1v1 GERÇEK ZAMANLI KOVAN DÜELLOSU',
  'brand.titleMain': 'BALARISI',
  'brand.titleAccent': 'ONLINE',
  'brand.sub': 'Polen topla, kovanına uç ve hırsızları sokarak balını koru!',

  // Connection & FPS
  'net.connecting': 'Bağlanıyor...',
  'net.connected': 'WS Bağlı',
  'net.reconnecting': 'Yeniden Bağlanıyor...',

  // Lobby
  'lobby.nicknameLabel': 'Arı Adı',
  'lobby.nicknamePlaceholder': 'Oyuncu Adı',
  'lobby.defaultName': 'BalArısı',
  'lobby.durationLabel': 'Maç Süresi',
  'lobby.secShort': '{sec} SN',
  'lobby.quickMatch': 'ONLINE',
  'lobby.privateRoomDivider': 'Özel Oda',
  'lobby.createRoom': 'Oda Kur',
  'lobby.roomCodePlaceholder': 'KOD',
  'lobby.joinRoom': 'Katıl',
  'lobby.soloDivider': 'Tek Kişilik',
  'lobby.diffEasy': 'Kolay',
  'lobby.diffNormal': 'Orta',
  'lobby.diffHard': 'Zor',
  'lobby.playVsAi': 'HAYDİ OYNA',
  'lobby.enterCodeError': 'Lütfen 4 haneli oda kodunu girin.',

  // Waiting
  'wait.searchingTitle': 'RAKİP ARANIYOR...',
  'wait.searchingSub': 'İki oyuncu eşleştiğinde 3-2-1 ile düello başlayacak.',
  'wait.roomTitle': 'ARKADAŞIN BEKLENİYOR...',
  'wait.roomSub': 'Bu oda kodunu rakibinle paylaş:',
  'wait.roomCodeLabel': 'ODA KODU:',
  'wait.copy': 'Kopyala',
  'wait.copied': 'Kod kopyalandı: {code}',
  'wait.cancel': 'İPTAL ET',

  // Countdown & Teams
  'team.left': 'SOL KOVAN (ALTIN)',
  'team.right': 'SAĞ KOVAN (TURKUAZ)',
  'countdown.go': 'BAŞLA!',

  // HUD
  'hud.leftHive': 'SOL KOVAN',
  'hud.rightHive': 'SAĞ KOVAN',
  'hud.raiderAlert': 'KOVAN TEHLİKEDE! ELİ SOK! (+15 BAL)',
  'hud.hpLabel': 'CAN',
  'hud.respawning': 'DOĞUYOR ({sec}s)',
  'hud.pollenLabel': 'POLEN SEPETİ',
  'hud.flowerDaisy': 'Papatya 1x',
  'hud.flowerLavender': 'Lavanta 1.5x',
  'hud.flowerPoppy': 'Gelincik 2x',
  'hud.flowerSunflower': 'Ayçiçeği 3x',
  'hud.controls1': 'WASD Uçuş · Shift Turbo',
  'hud.controls2': 'Yön Tuşları / Fare Sürükle: Kamera Açısı',
  'hud.controls3': 'Space/E Yukarı · C/Q Aşağı · F Kon · G Kovana Dön',
  'hud.controls4': 'X / Sağ Tık: İğne Sok · Tekerlek: Yakınlaş',

  // Action Buttons
  'action.homeTitle': 'KOVANA DÖN',
  'action.homeReady': 'TURBO HAZIR!',
  'action.homeFlying': 'TURBO UÇUŞ!',
  'action.homeCharging': '%{pct} DOLUYOR',
  'action.landTitle': 'KON',
  'action.landSub': 'ÇİÇEK',
  'action.stingTitle': 'SOK',
  'action.stingReady': 'HAZIR',
  'action.musicTitle': 'Müzik Aç / Kapat',
  'action.muteTitle': 'Oyun Sesleri Aç / Kapat',
  'action.helpTitle': 'Kontroller (H)',
  'action.touchTitle': 'Dokunmatik Kontroller',
  'touch.home': 'KOVAN',
  'touch.land': 'KON',
  'touch.sting': 'SOK',

  // Toasts
  'toast.honeyBanked': '+{amount} Bal Kovanına Eklendi!',
  'toast.raiderSpawn': 'Kovanına Hırsız Tırmanıyor! Elini Sok!',
  'toast.raiderStung': 'El Sokuldu! +{bonus} Bal Bonusu!',
  'toast.beeStungByMe': 'Rakip Sokuldu! (-{damage} Can, Kalan: {hp})',
  'toast.beeStungMe': 'Rakip Seni Soktu! (-{damage} Can)',
  'toast.beeKilledByMe': 'Rakip Vuruldu! (-{hp} Can)',
  'toast.beeKilledMe': 'Vuruldun! Kovanında yeniden doğuyorsun...',
  'toast.homeBoost': 'KOVANA TURBO DÖNÜŞ!',

  // Results
  'result.kicker': 'DÜELLO BİTTİ',
  'result.draw': 'BERABERE!',
  'result.leftWinYou': 'SOL KOVAN KAZANDI!',
  'result.rightWinYou': 'SAĞ KOVAN KAZANDI!',
  'result.leftWin': 'SOL KOVAN KAZANDI',
  'result.rightWin': 'SAĞ KOVAN KAZANDI',
  'result.honeyUnit': '{score} BAL',
  'result.statFlowers': 'Toplanan Çiçek',
  'result.statHands': 'Sokulan Hırsız Eli',
  'result.statDuration': 'Maç Süresi',
  'result.rematch': 'TEKRAR OYNA',
  'result.backLobby': 'LOBİYE DÖN',

  // Bot display labels
  'bot.easy': 'Bilgisayar (Kolay)',
  'bot.normal': 'Bilgisayar (Orta)',
  'bot.hard': 'Bilgisayar (Zor)',
};
