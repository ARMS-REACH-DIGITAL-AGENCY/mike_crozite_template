// Index committed sponsor logos at build time. No runtime filesystem calls.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, parse } from 'node:path';

const root = join(process.cwd(), 'public', 'img', 'splash-sponsors');
const output = join(process.cwd(), 'src', 'generated', 'splash-sponsors.json');
const allowed = new Set(['.png', '.webp', '.jpg', '.jpeg', '.svg', '.avif']);
const pools = {};

if (existsSync(root)) {
  for (const folder of readdirSync(root, { withFileTypes: true })) {
    if (!folder.isDirectory() || !/^(global|[1-9]\d*)$/.test(folder.name)) continue;
    // Optional links.json in the folder: { "<file>": { "name": "...", "websiteUrl": "https://..." } }.
    const linksFile = join(root, folder.name, 'links.json');
    const links = existsSync(linksFile) ? JSON.parse(readFileSync(linksFile, 'utf8')) : {};
    const images = readdirSync(join(root, folder.name), { withFileTypes: true })
      .filter((file) => file.isFile() && allowed.has(extname(file.name).toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ name }) => {
        const link = links[name] || {};
        const websiteUrl = typeof link.websiteUrl === 'string' && /^https:\/\//.test(link.websiteUrl) ? link.websiteUrl : undefined;
        return {
          name: typeof link.name === 'string' && link.name.trim() ? link.name.trim()
            : parse(name).name.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()).trim(),
          logoUrl: '/img/splash-sponsors/' + encodeURIComponent(folder.name) + '/' + encodeURIComponent(name),
          ...(websiteUrl ? { websiteUrl } : {}),
        };
      });
    if (images.length) pools[folder.name] = images;
  }
}
mkdirSync(join(process.cwd(), 'src', 'generated'), { recursive: true });
writeFileSync(output, JSON.stringify(pools, null, 2) + '\n');
console.log('[splash sponsors] ' + Object.values(pools).reduce((n, arr) => n + arr.length, 0) + ' logo(s) indexed');
