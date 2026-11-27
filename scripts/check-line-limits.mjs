import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'src');
const MAX_LINES = 500;

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      files.push(...walk(full));
    } else if (e.isFile() && full.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

if (!fs.existsSync(ROOT)) {
  console.log('No src directory yet.');
  process.exit(0);
}

const files = walk(ROOT);
let violations = 0;
for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/).length;
  const rel = path.relative(process.cwd(), file);
  if (lines >= MAX_LINES) {
    console.error(`FAIL: ${rel} has ${lines} lines (must be < ${MAX_LINES})`);
    violations++;
  } else {
    console.log(`OK: ${rel} (${lines} lines)`);
  }
}

if (violations > 0) {
  process.exit(1);
}
console.log(`All ${files.length} source files are < ${MAX_LINES} lines.`);
