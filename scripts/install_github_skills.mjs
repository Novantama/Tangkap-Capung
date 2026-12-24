import fs from 'node:fs/promises';
import path from 'node:path';

const SKILLS_DIR = path.resolve('.agents/skills');

const FILES = [
  // majidmanzarpour/threejs-game-skills
  [
    'threejs-aaa-graphics-builder/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-aaa-graphics-builder/SKILL.md',
  ],
  [
    'threejs-aaa-graphics-builder/references/authoring-recipes.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-aaa-graphics-builder/references/authoring-recipes.md',
  ],
  [
    'threejs-aaa-graphics-builder/references/technical-art.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-aaa-graphics-builder/references/technical-art.md',
  ],
  [
    'threejs-aaa-graphics-builder/references/shader-cookbook.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-aaa-graphics-builder/references/shader-cookbook.md',
  ],
  [
    'threejs-aaa-graphics-builder/references/visual-scorecard.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-aaa-graphics-builder/references/visual-scorecard.md',
  ],
  [
    'threejs-aaa-vfx-builder/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-aaa-vfx-builder/SKILL.md',
  ],
  [
    'threejs-game-ui-designer/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-game-ui-designer/SKILL.md',
  ],
  [
    'threejs-debug-profiler/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-debug-profiler/SKILL.md',
  ],
  // CloudAI-X/threejs-skills
  [
    'threejs-lighting/SKILL.md',
    'https://raw.githubusercontent.com/CloudAI-X/threejs-skills/main/skills/threejs-lighting/SKILL.md',
  ],
  [
    'threejs-materials/SKILL.md',
    'https://raw.githubusercontent.com/CloudAI-X/threejs-skills/main/skills/threejs-materials/SKILL.md',
  ],
  [
    'threejs-postprocessing/SKILL.md',
    'https://raw.githubusercontent.com/CloudAI-X/threejs-skills/main/skills/threejs-postprocessing/SKILL.md',
  ],
  [
    'threejs-shaders/SKILL.md',
    'https://raw.githubusercontent.com/CloudAI-X/threejs-skills/main/skills/threejs-shaders/SKILL.md',
  ],
  [
    'threejs-animation/SKILL.md',
    'https://raw.githubusercontent.com/CloudAI-X/threejs-skills/main/skills/threejs-animation/SKILL.md',
  ],
  [
    'threejs-asset-pipeline/SKILL.md',
    'https://raw.githubusercontent.com/CloudAI-X/threejs-skills/main/skills/threejs-asset-pipeline/SKILL.md',
  ],
  // EL4CTEO/blender-skills
  [
    'blender-pbr-materials/SKILL.md',
    'https://raw.githubusercontent.com/EL4CTEO/blender-skills/main/skills/blender-pbr-materials/SKILL.md',
  ],
  [
    'blender-export-pipelines/SKILL.md',
    'https://raw.githubusercontent.com/EL4CTEO/blender-skills/main/skills/blender-export-pipelines/SKILL.md',
  ],
  [
    'blender-game-optimization/SKILL.md',
    'https://raw.githubusercontent.com/EL4CTEO/blender-skills/main/skills/blender-game-optimization/SKILL.md',
  ],
  // gamedev-skills/awesome-gamedev-agent-skills
  [
    'shader-programming/SKILL.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/shader-programming/SKILL.md',
  ],
  [
    'game-visuals/SKILL.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/game-visuals/SKILL.md',
  ],
  [
    'game-feel/SKILL.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/game-feel/SKILL.md',
  ],
];

async function run() {
  let ok = 0;
  let fail = 0;
  await Promise.all(
    FILES.map(async ([rel, url]) => {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'TangkapCapung-Setup' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (text.length < 100) throw new Error(`Too short (${text.length} B)`);
        const dest = path.join(SKILLS_DIR, rel);
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.writeFile(dest, text, 'utf8');
        ok++;
        console.log(`OK   ${rel} (${text.length} B)`);
      } catch (err) {
        fail++;
        console.error(`FAIL ${rel}: ${err.message}`);
      }
    }),
  );
  console.log(`\nDone: ${ok} installed, ${fail} failed.`);
  if (fail > 0) process.exitCode = 1;
}

run();
