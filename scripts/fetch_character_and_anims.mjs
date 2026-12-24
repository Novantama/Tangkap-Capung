import fs from 'node:fs/promises';
import path from 'node:path';

const RAW_DIR = path.resolve('raw_assets/character');
const ANIMS_DIR = path.resolve('public/models/animations');

const CHARACTER_FILES = [
  {
    name: 'Aj.fbx',
    url: 'https://media.githubusercontent.com/media/karlosdev/ParkourGame/master/Assets/Character/Aj.fbx',
    minBytes: 1_000_000,
  },
  {
    name: 'Boy01_diffuse.jpg',
    url: 'https://media.githubusercontent.com/media/karlosdev/ParkourGame/master/Assets/Character/Textures/Boy01_diffuse.jpg',
    minBytes: 50_000,
  },
  {
    name: 'Boy01_normal.jpg',
    url: 'https://media.githubusercontent.com/media/karlosdev/ParkourGame/master/Assets/Character/Textures/Boy01_normal.jpg',
    minBytes: 50_000,
  },
  {
    name: 'Boy01_spec.jpg',
    url: 'https://media.githubusercontent.com/media/karlosdev/ParkourGame/master/Assets/Character/Textures/Boy01_spec.jpg',
    minBytes: 20_000,
  },
  {
    name: 'Boy01_FacialAnimMap.png',
    url: 'https://media.githubusercontent.com/media/karlosdev/ParkourGame/master/Assets/Character/Textures/Boy01_FacialAnimMap.png',
    minBytes: 20_000,
  },
];

const ANIM_BASE =
  'https://raw.githubusercontent.com/Wali-00/The-Peoples-Leader/main/frontend/public/models/animations';

const ANIM_FILES = [
  'idle.json',
  'idle2.json',
  'walk.json',
  'run.json',
  'sneak.json',
  'crouchWalk.json',
  'open.json',
  'punch.json',
  'victory.json',
];

async function downloadFile(url, dest, minBytes) {
  try {
    const st = await fs.stat(dest);
    if (st.size >= minBytes) {
      console.log(`CACHED ${path.basename(dest).padEnd(26)} ${(st.size / 1024).toFixed(0)} KB`);
      return;
    }
  } catch {
    // download
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'TangkapCapung-AssetFetcher' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < minBytes) {
    throw new Error(`Invalid size (${buf.length} B < ${minBytes} B) for ${url} (possible LFS pointer!)`);
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buf);
  console.log(`OK     ${path.basename(dest).padEnd(26)} ${(buf.length / 1024).toFixed(0)} KB`);
}

async function main() {
  console.log('=== Fetching Mixamo Boy (Aj / Boy01) FBX & PBR Textures ===');
  for (const f of CHARACTER_FILES) {
    await downloadFile(f.url, path.join(RAW_DIR, f.name), f.minBytes);
  }
  console.log('\n=== Fetching Mixamo Skeletal Animation Clips ===');
  await Promise.all(
    ANIM_FILES.map((name) =>
      downloadFile(`${ANIM_BASE}/${name}`, path.join(ANIMS_DIR, name), 5_000),
    ),
  );
  console.log('\nDone!');
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
