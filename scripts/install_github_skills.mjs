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
  // majidmanzarpour/threejs-game-skills (director, gameplay, qa-release)
  [
    'threejs-game-director/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-game-director/SKILL.md',
  ],
  [
    'threejs-game-director/references/asset-recovery.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-game-director/references/asset-recovery.md',
  ],
  [
    'threejs-game-director/references/evidence-manifest.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-game-director/references/evidence-manifest.md',
  ],
  [
    'threejs-game-director/references/workflow-evaluations.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-game-director/references/workflow-evaluations.md',
  ],
  [
    'threejs-game-director/scripts/check_evidence.py',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-game-director/scripts/check_evidence.py',
  ],
  [
    'threejs-gameplay-systems/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-gameplay-systems/SKILL.md',
  ],
  [
    'threejs-gameplay-systems/references/game-feel.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-gameplay-systems/references/game-feel.md',
  ],
  [
    'threejs-gameplay-systems/references/genre-design.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-gameplay-systems/references/genre-design.md',
  ],
  [
    'threejs-gameplay-systems/references/physics-engine-selection.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-gameplay-systems/references/physics-engine-selection.md',
  ],
  [
    'threejs-qa-release/SKILL.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-qa-release/SKILL.md',
  ],
  [
    'threejs-qa-release/references/playtest-bot.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-qa-release/references/playtest-bot.md',
  ],
  [
    'threejs-qa-release/references/release-checks.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-qa-release/references/release-checks.md',
  ],
  [
    'threejs-qa-release/references/visual-test-harness.md',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-qa-release/references/visual-test-harness.md',
  ],
  [
    'threejs-qa-release/scripts/inspect-threejs-canvas.mjs',
    'https://raw.githubusercontent.com/majidmanzarpour/threejs-game-skills/main/skills/threejs-qa-release/scripts/inspect-threejs-canvas.mjs',
  ],
  // gamedev-skills/awesome-gamedev-agent-skills (game-loop, web-game-playtest, level-design)
  [
    'game-loop/SKILL.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/workflows/game-loop/SKILL.md',
  ],
  [
    'game-loop/references/checkpoints.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/workflows/game-loop/references/checkpoints.md',
  ],
  [
    'game-loop/references/direction.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/workflows/game-loop/references/direction.md',
  ],
  [
    'game-loop/references/playtesting.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/workflows/game-loop/references/playtesting.md',
  ],
  [
    'game-loop/references/ultra.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/workflows/game-loop/references/ultra.md',
  ],
  [
    'game-loop/scripts/game_loop.py',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/workflows/game-loop/scripts/game_loop.py',
  ],
  [
    'web-game-playtest/SKILL.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/web-engines/web-game-playtest/SKILL.md',
  ],
  [
    'web-game-playtest/references/browser-plans.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/web-engines/web-game-playtest/references/browser-plans.md',
  ],
  [
    'web-game-playtest/scripts/playtest.mjs',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/web-engines/web-game-playtest/scripts/playtest.mjs',
  ],
  [
    'level-design/SKILL.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/level-design/SKILL.md',
  ],
  [
    'level-design/references/pacing-and-flow.md',
    'https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/level-design/references/pacing-and-flow.md',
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
        if (text.length < 25) throw new Error(`Too short (${text.length} B)`);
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
