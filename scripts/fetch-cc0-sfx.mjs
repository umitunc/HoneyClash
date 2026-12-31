import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const SFX_DIR = path.join(ROOT, 'public', 'assets', 'sfx');
const BASE =
  'https://raw.githubusercontent.com/Calinou/kenney-interface-sounds/master/addons/kenney_interface_sounds';

const SFX_MAP = {
  logo_whoosh: 'maximize_006.wav',
  logo_clash: 'drop_004.wav',
  logo_sparkle: 'confirmation_002.wav',
  logo_online: 'open_003.wav',
  pollen_sparkle: 'glass_004.wav',
  honey_bank: 'confirmation_004.wav',
  turbo_boost: 'maximize_008.wav',
  sting_fire: 'minimize_006.wav',
  sting_hit: 'drop_002.wav',
  bee_kill: 'glitch_003.wav',
  raider_alarm: 'error_006.wav',
  countdown: 'bong_001.wav',
  match_start: 'confirmation_001.wav',
  ui_click: 'click_003.wav',
  victory: 'pluck_002.wav',
  defeat: 'close_004.wav',
};

async function main() {
  await fs.mkdir(SFX_DIR, { recursive: true });
  let totalBytes = 0;

  for (const [key, srcFile] of Object.entries(SFX_MAP)) {
    const url = `${BASE}/${srcFile}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'HoneyClash/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    totalBytes += buf.length;
    await fs.writeFile(path.join(SFX_DIR, `${key}.wav`), buf);
    console.log(`  [OK] sfx/${key}.wav <- ${srcFile} (${Math.round(buf.length / 1024)} KB)`);
  }

  console.log(`Downloaded ${Object.keys(SFX_MAP).length} CC0 SFX files (${Math.round(totalBytes / 1024)} KB total).`);

  const licPath = path.join(ROOT, 'docs', 'ASSETS_LICENSES.md');
  try {
    const existing = await fs.readFile(licPath, 'utf8');
    if (!existing.includes('Kenney Interface Sounds')) {
      const addition =
        '\n| `sfx/*.wav` (16 SFX) | Kenney Interface Sounds (WAV) | CC0 1.0 (Public Domain) | https://kenney.nl/assets/interface-sounds (mirror: Calinou/kenney-interface-sounds) |\n';
      await fs.writeFile(licPath, existing.trimEnd() + addition, 'utf8');
    }
  } catch {
    // Ignore if license file absent
  }
}

main().catch((err) => {
  console.error('SFX fetch failed:', err);
  process.exitCode = 1;
});
