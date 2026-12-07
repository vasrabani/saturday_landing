// The Paddock's files shared with the Django site (tools/shared-files.json):
// the Django repo's copies are the ones edited; this repo takes them as they are.
//
//   npm run shared          compare, exit 1 if any differ
//   npm run shared:sync     copy the Django repo's files (and the list) here
//
// The Django repo is found at $SATURDAY_DJANGO, else ../racing/saturday
// beside this repo. Line endings are ignored for text files when comparing.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DJANGO = resolve(process.env.SATURDAY_DJANGO || join(ROOT, '..', 'racing', 'saturday'));
const THERE = join(DJANGO, 'paddock', 'static', 'paddock');
const HERE = join(ROOT, 'static', 'paddock');
const TEXT = new Set(['.css', '.js', '.html', '.json', '.svg']);
const write = process.argv.includes('--write');

if (!existsSync(THERE)) {
  console.error(`No Django repo at ${DJANGO} (set SATURDAY_DJANGO).`);
  process.exit(2);
}
if (write) copyFileSync(join(DJANGO, 'scripts', 'shared_files.json'), join(ROOT, 'tools', 'shared-files.json'));
const { files } = JSON.parse(readFileSync(join(ROOT, 'tools', 'shared-files.json'), 'utf8'));

const bytes = (path) => {
  const data = readFileSync(path);
  return TEXT.has(extname(path)) ? data.toString('utf8').replace(/\r\n/g, '\n') : data.toString('base64');
};

const differ = [];
for (const name of files) {
  const from = join(THERE, name);
  const to = join(HERE, name);
  if (!existsSync(from)) { differ.push(`${name}: missing in the Django repo`); continue; }
  if (existsSync(to) && bytes(from) === bytes(to)) continue;
  if (write) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    console.log(`copied ${name}`);
  } else differ.push(`${name}: ${existsSync(to) ? 'differs' : 'missing here'}`);
}
differ.forEach((line) => console.log(line));
if (!differ.length && !write) console.log(`${files.length} shared files are the same as the Django site's.`);
process.exit(differ.length ? 1 : 0);
