import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_ROOT = path.resolve('public/assets/ph');

const MODELS = [
  'island_tree_01',
  'island_tree_02',
  'tree_stump_01',
  'rock_moss_set_01',
  'boulder_01',
  'modular_wooden_pier',
  'wooden_bucket_01',
  'wooden_lantern_01',
  'shrub_01',
  'shrub_02',
  'grass_medium_01',
  'flower_gazania',
];

const TERRAIN_TEXTURES = ['aerial_grass_rock', 'forrest_ground_01', 'mud_forest'];

const HDRIS = ['golden_bay', 'evening_road_01_puresky'];

async function downloadFile(url, dest, minBytes = 500) {
  try {
    const stat = await fs.stat(dest);
    if (stat.size >= minBytes) {
      return { status: 'cached', bytes: stat.size };
    }
  } catch {
    // not cached yet
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'TangkapCapung-AssetFetcher' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < minBytes) {
    throw new Error(`File too small (${buf.length} B < ${minBytes} B) for ${url}`);
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buf);
  return { status: 'downloaded', bytes: buf.length };
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'TangkapCapung-AssetFetcher' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchModel(id) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const gltfEntry = data?.gltf?.['1k']?.gltf;
  if (!gltfEntry) {
    console.warn(`SKIP model ${id}: no 1k gltf entry`);
    return { id, ok: false, files: 0, bytes: 0 };
  }
  const modelDir = path.join(OUT_ROOT, 'models', id);
  const mainName = path.basename(new URL(gltfEntry.url).pathname);
  let totalBytes = 0;
  let fileCount = 0;

  const rMain = await downloadFile(gltfEntry.url, path.join(modelDir, mainName), 500);
  totalBytes += rMain.bytes;
  fileCount++;

  const includes = gltfEntry.include ?? {};
  const entries = Object.entries(includes);
  await Promise.all(
    entries.map(async ([relPath, info]) => {
      const r = await downloadFile(info.url, path.join(modelDir, relPath), 500);
      totalBytes += r.bytes;
      fileCount++;
    }),
  );

  console.log(
    `MODEL OK  ${id.padEnd(22)} -> ${mainName} (${fileCount} files, ${(totalBytes / 1024).toFixed(0)} KB)`,
  );
  return { id, ok: true, mainName, files: fileCount, bytes: totalBytes };
}

async function fetchTerrainTexture(id) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const texDir = path.join(OUT_ROOT, 'terrain', id);
  const pick = (key) => {
    const entry = data?.[key]?.['1k'];
    if (!entry) return null;
    if (entry.jpg?.url) return { ext: 'jpg', url: entry.jpg.url };
    if (entry.png?.url) return { ext: 'png', url: entry.png.url };
    return null;
  };
  const mapEntries = [
    ['diff', pick('Diffuse') ?? pick('diff') ?? pick('col')],
    ['nor_gl', pick('nor_gl') ?? pick('Nor_gl') ?? pick('nor_dx')],
    ['rough', pick('Rough') ?? pick('rough')],
  ];
  let totalBytes = 0;
  for (const [slot, info] of mapEntries) {
    if (!info) {
      console.warn(`  WARN terrain ${id}: missing ${slot}`);
      continue;
    }
    const dest = path.join(texDir, `${id}_${slot}_1k.${info.ext}`);
    const r = await downloadFile(info.url, dest, 1000);
    totalBytes += r.bytes;
  }
  console.log(`TEX   OK  ${id.padEnd(22)} -> ${(totalBytes / 1024).toFixed(0)} KB`);
  return { id, bytes: totalBytes };
}

async function fetchHdri(id) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const entry = data?.hdri?.['1k']?.hdr;
  if (!entry?.url) {
    console.warn(`SKIP hdri ${id}: no 1k hdr`);
    return { id, ok: false };
  }
  const dest = path.join(OUT_ROOT, 'hdri', `${id}_1k.hdr`);
  const r = await downloadFile(entry.url, dest, 10000);
  console.log(`HDRI  OK  ${id.padEnd(22)} -> ${(r.bytes / 1024).toFixed(0)} KB`);
  return { id, ok: true, bytes: r.bytes };
}

async function main() {
  console.log('=== Fetching Poly Haven CC0 Models ===');
  const modelResults = [];
  for (const id of MODELS) {
    try {
      modelResults.push(await fetchModel(id));
    } catch (e) {
      console.error(`MODEL ERR ${id}: ${e.message}`);
    }
  }

  console.log('\n=== Fetching Poly Haven CC0 Terrain PBR Textures ===');
  for (const id of TERRAIN_TEXTURES) {
    try {
      await fetchTerrainTexture(id);
    } catch (e) {
      console.error(`TEX   ERR ${id}: ${e.message}`);
    }
  }

  console.log('\n=== Fetching Poly Haven CC0 Multi-Phase HDRIs ===');
  for (const id of HDRIS) {
    try {
      await fetchHdri(id);
    } catch (e) {
      console.error(`HDRI  ERR ${id}: ${e.message}`);
    }
  }

  const totalMB =
    modelResults.reduce((s, r) => s + (r.bytes ?? 0), 0) / (1024 * 1024);
  console.log(`\nSummary: ${modelResults.filter((r) => r.ok).length}/${MODELS.length} models (${totalMB.toFixed(2)} MB)`);
}

main();
