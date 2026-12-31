import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const HDRI_DIR = path.join(ASSETS_DIR, 'hdri');
const TEX_DIR = path.join(ASSETS_DIR, 'textures');
const MODELS_DIR = path.join(ASSETS_DIR, 'models');
const USER_AGENT = 'BalArisiOnline/1.0 (https://polyhaven.com CC0 fetcher)';

const TEXTURE_IDS = ['leafy_grass', 'tree_bark_03'];
const HDRI_CANDIDATES = ['bloem_field_sunrise', 'autumn_meadow'];

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, outPath) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await ensureDir(path.dirname(outPath));
  await fs.writeFile(outPath, buf);
  return buf.length;
}

function pickUrl(obj, preferredExts = ['jpg', 'png']) {
  if (!obj || typeof obj !== 'object') return null;
  for (const ext of preferredExts) {
    if (obj[ext]?.url) return { url: obj[ext].url, ext };
  }
  const firstKey = Object.keys(obj)[0];
  if (firstKey && obj[firstKey]?.url) return { url: obj[firstKey].url, ext: firstKey };
  return null;
}

async function fetchTextureSet(id) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const outDir = path.join(TEX_DIR, id);
  const result = {};
  const mapEntries = [
    ['map', ['Diffuse', 'diff', 'col']],
    ['normalMap', ['nor_gl', 'Normal']],
    ['roughnessMap', ['Rough', 'rough']],
  ];

  for (const [key, candidates] of mapEntries) {
    let found = null;
    for (const c of candidates) {
      if (data[c]?.['1k']) {
        found = pickUrl(data[c]['1k'], ['jpg', 'png']);
        if (found) break;
      }
    }
    if (!found) continue;
    const filename = `${key}.${found.ext}`;
    const bytes = await downloadFile(found.url, path.join(outDir, filename));
    result[key] = `/assets/textures/${id}/${filename}`;
    console.log(`  [OK] ${id}/${filename} (${Math.round(bytes / 1024)} KB)`);
  }
  return { id, files: result, sourceUrl: `https://polyhaven.com/a/${id}` };
}

async function fetchHdri() {
  for (const id of HDRI_CANDIDATES) {
    try {
      const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
      const hdrEntry = data?.hdri?.['1k']?.hdr;
      if (!hdrEntry?.url) continue;
      const outPath = path.join(HDRI_DIR, 'meadow_sunrise_1k.hdr');
      const bytes = await downloadFile(hdrEntry.url, outPath);
      console.log(`  [OK] hdri/${id} -> meadow_sunrise_1k.hdr (${Math.round(bytes / 1024)} KB)`);
      return {
        id,
        path: '/assets/hdri/meadow_sunrise_1k.hdr',
        sourceUrl: `https://polyhaven.com/a/${id}`,
      };
    } catch (err) {
      console.warn(`  [WARN] HDRI ${id} failed: ${err.message}`);
    }
  }
  return null;
}

async function main() {
  await ensureDir(HDRI_DIR);
  await ensureDir(TEX_DIR);
  await ensureDir(MODELS_DIR);

  const licenses = [];
  const manifest = {
    version: 1,
    hdri: {
      meadow: null,
      fallback: 'procedural',
    },
    textures: {},
    models: {
      tree: { url: null, fallback: 'procedural' },
      hive: { url: null, fallback: 'procedural' },
      raider: { url: null, fallback: 'procedural' },
    },
  };

  console.log('Fetching Poly Haven CC0 HDRI...');
  const hdri = await fetchHdri();
  if (hdri) {
    manifest.hdri.meadow = hdri.path;
    licenses.push({
      asset: `hdri/${hdri.id}`,
      type: 'HDRI (1K)',
      license: 'CC0 1.0 (Public Domain)',
      source: hdri.sourceUrl,
    });
  }

  console.log('Fetching Poly Haven CC0 PBR textures...');
  for (const id of TEXTURE_IDS) {
    try {
      const tex = await fetchTextureSet(id);
      if (tex.files.map) {
        manifest.textures[id] = {
          ...tex.files,
          fallback: 'procedural',
        };
        licenses.push({
          asset: `textures/${id}`,
          type: 'PBR Texture Set (1K)',
          license: 'CC0 1.0 (Public Domain)',
          source: tex.sourceUrl,
        });
      }
    } catch (err) {
      console.warn(`  [WARN] Texture ${id} failed: ${err.message}`);
    }
  }

  await fs.writeFile(
    path.join(ASSETS_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8',
  );

  const licenseMd = [
    '# 3B Varlık Lisans Kayıtları (CC0)',
    '',
    'Bu dosyadaki tüm harici varlıklar `scripts/fetch-cc0-assets.mjs` ile **Poly Haven** üzerinden **CC0 1.0 (Public Domain)** lisansıyla indirilmiştir. Ticari ve kişisel kullanıma tamamen açıktır.',
    '',
    '| Varlık | Tür | Lisans | Kaynak |',
    '| :--- | :--- | :--- | :--- |',
    ...licenses.map((l) => `| \`${l.asset}\` | ${l.type} | ${l.license} | ${l.source} |`),
    '',
  ].join('\n');

  await ensureDir(path.join(ROOT, 'docs'));
  await fs.writeFile(path.join(ROOT, 'docs', 'ASSETS_LICENSES.md'), licenseMd, 'utf8');
  console.log('Done: public/assets/manifest.json & docs/ASSETS_LICENSES.md updated.');
}

main().catch((err) => {
  console.error('Asset fetch failed:', err);
  process.exitCode = 1;
});
