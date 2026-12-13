import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
if (args.length !== 0 && args.length !== 3) {
  throw new Error('Usage: npm run images:optimize -- [source output longest-edge]');
}

const [sourcePath, outputPath, size = '480'] = args.length
  ? args
  : ['public/work', 'public/thumbnails'];
const source = resolve(sourcePath);
const output = resolve(outputPath);
const edge = Number(size);
const quality = edge <= 480 ? 90 : 94;

function inside(parent, child) {
  const path = relative(parent, child);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep));
}

if (!Number.isInteger(edge) || edge < 1 || edge > 4096) {
  throw new Error('Longest edge must be an integer from 1 to 4096.');
}
if (inside(source, output) || inside(output, source)) {
  throw new Error('Use separate source and output directories.');
}
if (args.length && inside(resolve('public'), output)) {
  throw new Error('Custom batches must write outside public/.');
}

let images = 0;
let originalBytes = 0;
let outputBytes = 0;

async function convertDirectory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const input = join(directory, entry.name);
    if (entry.isDirectory()) {
      await convertDirectory(input);
    } else if (entry.isFile() && /\.(jpe?g|png|webp|tiff?|avif)$/i.test(entry.name)) {
      const destination = join(output, relative(source, input) + '.webp');
      const original = await readFile(input);
      const encoded = await sharp(original)
        .rotate()
        .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
        .withIccProfile('srgb')
        .webp({ quality, effort: 5, smartSubsample: true })
        .toBuffer();
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, encoded);
      images++;
      originalBytes += original.length;
      outputBytes += encoded.length;
    }
  }
}

await convertDirectory(source);
const mb = (bytes) => (bytes / 1e6).toFixed(2) + ' MB';
console.log(images + ' images, ' + mb(originalBytes) + ' → ' + mb(outputBytes) + ' at ' + edge + ' px.');
