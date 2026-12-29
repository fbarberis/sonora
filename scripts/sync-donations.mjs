import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const configPath = path.join(root, 'docs', 'donations-config.json');
const fundingPath = path.join(root, '.github', 'FUNDING.yml');
const readmePath = path.join(root, 'README.md');

const raw = fs.readFileSync(configPath, 'utf8');
const config = JSON.parse(raw);
const channels = config.channels || {};

// 1. Regenerate .github/FUNDING.yml with only enabled channels
const fundingLines = [];
const customLinks = [];

if (channels.github_sponsors?.enabled && channels.github_sponsors?.username) {
  fundingLines.push(`github: [${channels.github_sponsors.username}]`);
}

if (channels.kofi?.enabled) {
  const kofiUser =
    (channels.kofi.username || '').trim() ||
    (channels.kofi.url || '').replace(/^https?:\/\/ko-fi\.com\//i, '').replace(/\/.*$/, '').trim();
  if (kofiUser) {
    fundingLines.push(`ko_fi: ${kofiUser}`);
  }
}

if (channels.cafecito?.enabled && channels.cafecito?.url) {
  customLinks.push(channels.cafecito.url.trim());
}
if (channels.mercadopago?.enabled && channels.mercadopago?.url) {
  customLinks.push(channels.mercadopago.url.trim());
}
if (config.fundingPageUrl) {
  customLinks.push(config.fundingPageUrl.trim());
}

if (customLinks.length > 0) {
  fundingLines.push('custom:');
  for (const link of [...new Set(customLinks)]) {
    fundingLines.push(`  - '${link}'`);
  }
}

const fundingContent =
  fundingLines.length > 0
    ? `${fundingLines.join('\n')}\n`
    : `# Habilitá los canales reales en docs/donations-config.json y ejecutá: node scripts/sync-donations.mjs\n`;

fs.mkdirSync(path.dirname(fundingPath), { recursive: true });
fs.writeFileSync(fundingPath, fundingContent, 'utf8');

// 2. Regenerate ## Donaciones section in README.md between markers
const START_MARKER = '<!-- DONATIONS:START -->';
const END_MARKER = '<!-- DONATIONS:END -->';

const order = ['kofi', 'cafecito', 'mercadopago', 'github_sponsors', 'crypto'];
const active = order
  .map((key) => [key, channels[key]])
  .filter(([, ch]) => ch && ch.enabled === true);

const blockLines = [START_MARKER];
if (active.length === 0) {
  blockLines.push(
    config.fallbackNote ||
      'Estamos terminando de habilitar las cuentas oficiales de donación. Mientras tanto, dejar una estrella en GitHub ayuda muchísimo.'
  );
  blockLines.push('');
  blockLines.push(`- **Estrella en GitHub:** ${config.projectUrl || 'https://github.com/fbarberis/sonora'}`);
  blockLines.push(`- **Página de donaciones:** ${config.fundingPageUrl || 'https://fbarberis.github.io/sonora/#donaciones'}`);
} else {
  for (const [key, ch] of active) {
    if (key === 'mercadopago') {
      const extras = [];
      if (ch.alias) extras.push(`Alias: \`${ch.alias}\``);
      if (ch.cvu) extras.push(`CVU: \`${ch.cvu}\``);
      const suffix = extras.length ? ` (${extras.join(' · ')})` : '';
      blockLines.push(`- **${ch.label}:** ${ch.url || 'Transferencia directa'}${suffix}`);
    } else if (key === 'crypto') {
      const validWallets = Array.isArray(ch.wallets)
        ? ch.wallets.filter((w) => w && w.address && w.address.trim())
        : [];
      if (validWallets.length > 0) {
        blockLines.push(`- **${ch.label}:**`);
        for (const w of validWallets) {
          blockLines.push(`  - ${w.network}: \`${w.address.trim()}\``);
        }
      }
    } else if (ch.url) {
      blockLines.push(`- **${ch.label}:** ${ch.url}`);
    }
  }
}
blockLines.push(END_MARKER);

const newBlock = blockLines.join('\n');
let readme = fs.readFileSync(readmePath, 'utf8');

if (readme.includes(START_MARKER) && readme.includes(END_MARKER)) {
  const re = new RegExp(`${START_MARKER}[\\s\\S]*?${END_MARKER}`);
  readme = readme.replace(re, newBlock);
} else {
  const sectionRe = /## Donaciones\r?\n\r?\n[\s\S]*?(?=\r?\n---)/;
  const replacement = `## Donaciones\n\nSonora no cobra suscripción ni bloquea funciones. Si te gusta y querés sostener su desarrollo, soporte de nuevos DACs y mejoras continuas:\n\n${newBlock}\n`;
  if (sectionRe.test(readme)) {
    readme = readme.replace(sectionRe, replacement);
  } else {
    readme += `\n\n${replacement}`;
  }
}

fs.writeFileSync(readmePath, readme, 'utf8');

console.log(`Synced donations (${active.length} active channel(s)):`);
console.log(`- Updated ${path.relative(root, fundingPath)}`);
console.log(`- Updated ${path.relative(root, readmePath)}`);
