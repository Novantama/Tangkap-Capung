import fs from 'node:fs';
import path from 'node:path';

const TARGET_DIRS = ['public', 'dist'];
const WARN_BYTES = 1024 * 1024; // 1 MB
const CRIT_BYTES = 3 * 1024 * 1024; // 3 MB

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push({ path: full, bytes: fs.statSync(full).size });
  }
  return files;
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

console.log('=== Tangkap Capung — Audit Ukuran Aset ===');
for (const dir of TARGET_DIRS) {
  const files = walk(dir).sort((a, b) => b.bytes - a.bytes);
  if (files.length === 0) {
    console.log(`\n[${dir}/] tidak ditemukan atau kosong.`);
    continue;
  }
  const total = files.reduce((acc, f) => acc + f.bytes, 0);
  console.log(`\n[${dir}/] ${files.length} file — Total: ${fmtMB(total)}`);
  const large = files.filter((f) => f.bytes >= WARN_BYTES);
  if (large.length === 0) {
    console.log('  OK: Tidak ada file >= 1 MB.');
  } else {
    for (const f of large) {
      const level = f.bytes >= CRIT_BYTES ? 'KRITIS' : 'PERINGATAN';
      console.log(`  [${level}] ${fmtMB(f.bytes).padStart(8)}  ${f.path}`);
    }
  }
}
