// Rebuild the four GitHub-friendly source chunks from the release HTML.
// Byte boundaries are adjusted so each text file remains valid UTF-8.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
let source = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const realisticGlb = path.join(root, 'assets', 'building', 'three_bed_two_living_realistic.glb');
if (fs.existsSync(realisticGlb)) {
  const embedded = fs.readFileSync(realisticGlb).toString('base64');
  source = source.replace(/const REALISTIC_THREE_TWO_GLB='[^']*';/,
    `const REALISTIC_THREE_TWO_GLB='${embedded}';`);
  fs.writeFileSync(path.join(root, 'src', 'index.html'), source, 'utf8');
}
source = Buffer.from(source, 'utf8');
const outDir = path.join(root, 'src', 'parts');
let start = 0;

for (let i = 1; i <= 4; i++) {
  let end = i === 4 ? source.length : Math.floor(source.length * i / 4);
  while (end < source.length && (source[end] & 0xc0) === 0x80) end++;
  const part = source.subarray(start, end);
  fs.writeFileSync(path.join(outDir, `index.part${i}.txt`), part);
  console.log(`part${i}: ${part.length} bytes`);
  start = end;
}

const crypto = require('node:crypto');
console.log(`source: ${source.length} bytes`);
console.log(`sha256: ${crypto.createHash('sha256').update(source).digest('hex')}`);
