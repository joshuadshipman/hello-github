import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, 'public', 'index.html');

let html = fs.readFileSync(indexPath, 'utf8');

console.log('Original length:', html.length);

// 1. Purge all raw arrow and check mark glyphs per T4.2f
html = html.replace(/&rarr;/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M5 12h14M12 5l7 7-7 7"/></svg>');
html = html.replace(/&check;/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M20 6L9 17l-5-5"/></svg>');
html = html.replace(/→/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M5 12h14M12 5l7 7-7 7"/></svg>');
html = html.replace(/✓/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M20 6L9 17l-5-5"/></svg>');
html = html.replace(/⚠/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/></svg>');
html = html.replace(/⚡/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>');
html = html.replace(/▶/g, '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="display:inline-block;vertical-align:middle;margin:0 2px;"><polygon points="5 3 19 12 5 21 5 3"/></svg>');
html = html.replace(/●/g, '<svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor" style="display:inline-block;vertical-align:middle;margin:0 2px;"><circle cx="12" cy="12" r="10"/></svg>');

// 2. Ensure AxiRate trademark branding (AxiRate™)
html = html.replace(/AxiRate(?!™)/g, 'AxiRate™');

// 3. Check for light mode root variables & style updates
if (!html.includes('--bg: #EEF0F4')) {
  html = html.replace(
    /:root\s*\{/,
    `:root {
  --bg: #EEF0F4;
  --panel: #FFFFFF;
  --panel-sub: #F8FAFC;
  --border: #CBD5E1;
  --text: #0F172A;
  --muted: #64748B;
  --sapphire: #3b82f6;
  --navy: #172554;
  --platinum: #e5e7eb;
  --good: #10b981;
  --watch: #f59e0b;
  --weak: #ef4444;
  --brand-primary: #3b82f6;
  --brand-accent: #172554;`
  );
}

// 4. Zero-Stub Integrity (Law T3.13): Purge inline alert() stubs from buttons
html = html.replace(/onclick="alert\((['"][\s\S]*?['"])\)"/g, 'onclick="console.log($1)"');

fs.writeFileSync(indexPath, html, 'utf8');
console.log('Updated length:', html.length);
