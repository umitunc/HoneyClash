import './styles/landing.css';
import { registerPwaServiceWorker } from './infrastructure/pwaRegister.js';
import { attachLogoParallax } from './presentation/LogoParallax.js';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const COPY: Record<'en' | 'tr', Record<string, string>> = {
  en: {
    'nav.features': 'Features',
    'nav.flowers': 'Flowers',
    'nav.gallery': 'Gallery',
    'nav.controls': 'Controls',
    'nav.play': 'PLAY NOW',
    'hero.eyebrow': 'KID-SAFE · 3D LOW-POLY · 1v1 MULTIPLAYER',
    'hero.title': 'Gather Nectar. Soar High. Protect Your Hive!',
    'hero.subtitle':
      'Jump into a cheerful, sunlit low-poly meadow with adorable Warrior & Brawler bees. Collect from 8 magical flowers, chain combos through Breeze Rings, and stop sneaky honey raiders!',
    'hero.playCta': 'PLAY IN BROWSER',
    'hero.installCta': 'INSTALL APP (PWA)',
    'feat.kicker': 'GAME HIGHLIGHTS',
    'feat.title': 'Crafted Like a Toy-Box Storybook',
    'feat.worldTitle': 'Cohesive Low-Poly 3D World',
    'feat.worldDesc':
      'Expressive chibi bees, blossom-covered hive trees, swaying grass tufts, drifting clouds, a sparkling stream with a wooden bridge, and fluttering butterflies.',
    'feat.comboTitle': 'Combos & Breeze Rings',
    'feat.comboDesc':
      'Soar through golden honeycomb wind rings for speed bursts, scoop dropped nectar orbs mid-air, stack up to 2.5x Combo multipliers, and dominate the final 15s Golden Frenzy!',
    'feat.raiderTitle': 'Honey Badger Raids',
    'feat.raiderDesc':
      'Mischievous honey badgers climb your tree to steal nectar! Aim your stinger at their hand to knock them down and earn a +15 Honey Defense Bonus.',
    'feat.safeTitle': 'Online, Friends & Offline',
    'feat.safeDesc':
      'Play instant 1v1 matchmaking, create 4-letter Private Friend Rooms, or enjoy full offline Solo AI matches (Easy, Normal, Hard). Zero ads & family safe.',
    'flw.kicker': '8 LOW-POLY FLOWERS',
    'flw.title': 'Harvest, Power Up & Outsmart!',
    'gal.kicker': 'PREVIEW',
    'gal.title': 'Inside the Meadow Arena',
    'gal.cap1': 'HoneyClash Online — Sunlit Hive Duel',
    'gal.cap2': 'Live 3D Low-Poly Meadow & Boost Rings',
    'gal.cap3': 'Close Follow Camera & Bonus Flowers',
    'ctrl.kicker': 'EASY TO LEARN',
    'ctrl.title': 'Simple Controls on Desktop & Mobile',
    'ctrl.move': 'Fly (or Virtual Joystick)',
    'ctrl.up': 'Ascend Higher',
    'ctrl.turbo': 'Turbo Flight',
    'ctrl.land': 'Land & Harvest',
    'ctrl.home': 'Turbo Return to Hive',
    'ctrl.sting': 'Fire Stinger',
    'ctrl.cam': 'Switch Camera Angle',
    'ctrl.help': 'Controls Guide',
    'cta.title': 'Ready to Fill Your Hive?',
    'cta.sub': 'No downloads, no sign-ups, 100% free & kid-safe.',
    'cta.btn': 'LAUNCH HONEYCLASH',
    'foot.privacy': 'Privacy Policy',
    'foot.terms': 'Terms of Service',
  },
  tr: {
    'nav.features': 'Özellikler',
    'nav.flowers': 'Çiçekler',
    'nav.gallery': 'Galeri',
    'nav.controls': 'Kontroller',
    'nav.play': 'HEMEN OYNA',
    'hero.eyebrow': 'ÇOCUK GÜVENLİ · 3B LOW-POLY · 1v1 ÇEVRİMİÇİ',
    'hero.title': 'Nektar Topla. Yüksekten Uç. Kovanını Koru!',
    'hero.subtitle':
      'Sevimli Savaşçı ve Dövüşçü arılarla güneşli, cıvıl cıvıl bir low-poly çayıra dal! 8 büyülü çiçekten polen topla, Rüzgar Halkalarından geçip kombo yap ve hırsız bal porsuklarını durdur!',
    'hero.playCta': 'TARAYICIDA OYNA',
    'hero.installCta': 'UYGULAMA KUR (PWA)',
    'feat.kicker': 'ÖNE ÇIKANLAR',
    'feat.title': 'Oyuncak Kutusu Gibi Hikâye Dünyası',
    'feat.worldTitle': 'Bütüncül Low-Poly 3B Dünya',
    'feat.worldDesc':
      'Sevimli chibi arılar, çiçekli kovan ağaçları, rüzgârda sallanan çimenler, süzülen bulutlar, ahşap köprülü dere ve uçuşan kelebekler.',
    'feat.comboTitle': 'Kombo ve Rüzgar Halkaları',
    'feat.comboDesc':
      'Altın petek halkalardan geçerek hızlan, havada dökülen nektar kürelerini kap, 2.5x kombo çarpanına ulaş ve son 15 sn Altın Çılgınlık ile öne geç!',
    'feat.raiderTitle': 'Bal Porsuğu Baskınları',
    'feat.raiderDesc':
      'Yaramaz bal porsukları ağacına tırmanıp balını çalmaya çalışır! İğneni eline nişan al, onları düşür ve +15 Bal Savunma Bonusu kazan!',
    'feat.safeTitle': 'Online, Arkadaşlar ve Çevrimdışı',
    'feat.safeDesc':
      'Anında 1v1 eşleşme, 4 harfli Özel Oda kodu veya tamamen çevrimdışı Tek Kişilik Bot modu (Kolay, Orta, Zor). Reklamsız ve aile dostu.',
    'flw.kicker': '8 LOW-POLY ÇİÇEK',
    'flw.title': 'Topla, Güçlen ve Kazan!',
    'gal.kicker': 'ÖNİZLEME',
    'gal.title': 'Çayır Arenasından Kareler',
    'gal.cap1': 'HoneyClash Online — Güneşli Kovan Düellosu',
    'gal.cap2': 'Canlı 3B Low-Poly Çayır ve Hız Halkaları',
    'gal.cap3': 'Yakın Takip Kamerası ve Bonus Çiçekler',
    'ctrl.kicker': 'ÖĞRENMESİ KOLAY',
    'ctrl.title': 'Bilgisayar ve Mobilde Basit Kontroller',
    'ctrl.move': 'Uçuş (veya Dokunmatik Joystick)',
    'ctrl.up': 'Yüksel',
    'ctrl.turbo': 'Turbo Uçuş',
    'ctrl.land': 'Çiçeğe Kon & Topla',
    'ctrl.home': 'Kovana Turbo Dön',
    'ctrl.sting': 'İğne Fırlat',
    'ctrl.cam': 'Kamera Açısı Değiştir',
    'ctrl.help': 'Kontrol Rehberi',
    'cta.title': 'Kovanını Doldurmaya Hazır mısın?',
    'cta.sub': 'İndirme yok, üyelik yok, tamamen ücretsiz ve güvenli.',
    'cta.btn': 'OYUNU BAŞLAT',
    'foot.privacy': 'Gizlilik Politikası',
    'foot.terms': 'Kullanım Koşulları',
  },
};

registerPwaServiceWorker();
attachLogoParallax(document.getElementById('hero-logo-stage'));

let lang: 'en' | 'tr' = (() => {
  try {
    return localStorage.getItem('honeyclash_locale') === 'tr' ? 'tr' : 'en';
  } catch {
    return 'en';
  }
})();

const langBtn = document.getElementById('lang-toggle');
function applyLang(next: 'en' | 'tr'): void {
  lang = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem('honeyclash_locale', next);
  } catch {
    // ignore storage errors
  }
  const dict = COPY[next];
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => {
    const key = el.dataset.t;
    if (key && dict[key]) el.textContent = dict[key];
  });
  if (langBtn) langBtn.textContent = next === 'en' ? 'TR' : 'EN';
}
applyLang(lang);
langBtn?.addEventListener('click', () => applyLang(lang === 'en' ? 'tr' : 'en'));

// Live server health status pill
const statusPill = document.getElementById('live-status');
const statusText = document.getElementById('live-status-text');
fetch('/health')
  .then((r) => (r.ok ? r.json() : null))
  .then((data: { ok?: boolean; version?: string } | null) => {
    if (!statusPill || !statusText) return;
    if (data?.ok) {
      statusPill.classList.add('is-online');
      statusText.textContent = `Online · v${data.version ?? '1.1.0'}`;
    } else {
      statusText.textContent = 'Offline Solo Ready';
    }
  })
  .catch(() => {
    if (statusText) statusText.textContent = 'Offline Solo Ready';
  });

// PWA install button
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const installBtn = document.getElementById('btn-install-pwa') as HTMLButtonElement | null;
const installHint = document.getElementById('install-hint');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e as BeforeInstallPromptEvent;
});

installBtn?.addEventListener('click', async () => {
  if (deferredPrompt) {
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    return;
  }
  if (installHint) {
    installHint.classList.remove('hidden');
    installHint.textContent =
      lang === 'tr'
        ? 'Tarayıcı menüsünden "Ana Ekrana Ekle" veya "Uygulamayı Yükle" seçeneğini kullanın.'
        : 'Use your browser menu → "Install App" or "Add to Home Screen" to install HoneyClash!';
  }
});
