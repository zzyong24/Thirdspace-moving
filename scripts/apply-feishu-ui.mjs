import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const textRoots = ['dist', 'dist-electron', 'src-recovered', 'opencode-engine'];
const extensions = new Set(['.html', '.css', '.js', '.cjs', '.mjs', '.json', '.md', '.txt']);
const skippedDirectories = new Set(['node_modules', 'release', 'artifacts']);

const lineIconMap = new Map([
  ['🎬', '▷'], ['📁', '□'], ['⚙️', '⌘'], ['⚙', '⌘'], ['💬', '◇'],
  ['🚀', '↑'], ['🛠️', '⌁'], ['🛠', '⌁'], ['❓', '?'], ['🖼️', '▣'], ['🖼', '▣'],
  ['🎞️', '▷'], ['🎞', '▷'], ['📦', '⊞'], ['📝', '≡'], ['🧩', '⧉'],
  ['📊', '∷'], ['🗄️', '▤'], ['🗄', '▤'], ['🏠', '⌂'], ['🎨', '◈'],
  ['📎', '⌕'], ['🧠', '⬡'], ['📄', '▱'], ['🎵', '∿'], ['🎧', '∿'],
  ['🛍️', '◇'], ['🛍', '◇'], ['📚', '▥'], ['📖', '▥'], ['📣', '⌁'],
  ['🎛️', '⌘'], ['🎛', '⌘'], ['🔍', '⌕'], ['🔎', '⌕'], ['🔧', '⌁'],
  ['✨', '✦'], ['⚡', 'ϟ'], ['💡', '○'], ['🔔', '○'], ['🗑️', '⌫'], ['🗑', '⌫'],
  ['✅', '✓'], ['❌', '×'], ['⚠️', '△'], ['⚠', '△'], ['⏹️', '■'], ['⏹', '■'],
  ['▶️', '▷'], ['▶', '▷'], ['⏸️', 'Ⅱ'], ['⏸', 'Ⅱ'], ['🔄', '↻'], ['📥', '⇩'],
  ['📤', '⇧'], ['💾', '□'], ['🔗', '⌁'], ['📌', '⌖'], ['🎭', '◇'], ['📷', '▣'],
  ['🐾', '◇'], ['∞', '⌘'], ['⋯', '•••'],
  ['🤖', '⬡'], ['📋', '≡'], ['🔒', '⌑'], ['⛔', '⊘'], ['🔊', '◖))'],
  ['🌐', '◎'], ['⏳', '◷'], ['⌛', '◷'], ['📸', '▣'], ['🎫', '▱'],
  ['⏱', '◷'], ['📂', '□'], ['🎯', '◎'], ['🎥', '▷'], ['📹', '▷'], ['📺', '▷'],
  ['🗂', '▤'], ['🔬', '⌕'], ['🏷', '⌖'], ['🪝', '⌁'], ['🎣', '⌁'],
  ['🌏', '◎'], ['👗', '◇'], ['🌈', '≋'], ['📐', '∠'], ['🦴', '⌁'],
  ['🔴', '○'], ['🟡', '○'], ['🟢', '○'], ['⬜', '□'], ['⭐', '☆'],
  ['⛑', '△'], ['🛑', '■'], ['🙅', '⊘'], ['🧰', '⌁'], ['🔁', '↻'],
  ['💳', '¤'], ['💰', '¤'], ['💎', '◇'], ['👤', '♙'], ['🧍', '♙'],
  ['🏞', '▣'], ['📍', '⌖'], ['🧬', '⌬'], ['🖐', '◇'], ['👇', '⌄'], ['👋', '◇'], ['✋', '◇'],
  ['🧽', '◇'], ['🎙', '◉'], ['🎤', '◉'], ['👑', '◇'], ['⏺', '●'],
  ['🛋', '□'], ['🧱', '□'], ['🩰', '◇'], ['🖋', '✎'], ['🕘', '◷'], ['🕰', '◷'], ['🕓', '◷'],
  ['🩺', '⌁'], ['➕', '+'], ['🧊', '◇'], ['🗺', '▧'], ['🧭', '◎'], ['🪄', '✦'],
  ['🤔', '?'], ['🆚', 'vs'], ['📜', '≡'], ['⏭', '≫'], ['🏁', '□'],
  ['🔢', '#'], ['🎚', '≡'], ['🤝', '◇'], ['🌙', '◐'], ['🚫', '⊘'],
  ['🪪', '▱'], ['🖥', '▣'], ['🛒', '◇'], ['🔀', '⇄'], ['🔳', '□'],
  ['🧪', '◇'], ['🌲', '△'], ['🔌', '⌁'], ['🔑', '⌘'], ['🛡', '◇'],
  ['🎉', '✦'], ['📢', '◖))'], ['☀', '◐'],
]);

const preservedLineSymbols = new Set(['★', '↗', '☰', '♪', '⛶', '↘', '✏', '✍', '✂', '↔', 'ℹ', '↩', '✎', '✖', '⚑', '↪', '⚖']);

function visit(directory, output = []) {
  if (!fs.existsSync(directory)) return output;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && skippedDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) visit(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) output.push(absolute);
  }
  return output;
}

let changed = 0;
for (const relativeRoot of textRoots) {
  for (const file of visit(path.join(root, relativeRoot))) {
    let text = fs.readFileSync(file, 'utf8');
    const original = text;
    text = text.split('梵子').join('啊机').split('小梵').join('啊机');
    text = text.split('🇹🇭').join('TH').split('🇨🇳').join('CN').split('🇺🇸').join('US');
    for (const [emoji, icon] of lineIconMap) text = text.split(emoji).join(icon);
    text = text.replace(/\p{Extended_Pictographic}\uFE0F?/gu, (symbol) => {
      const plain = symbol.replace('\uFE0F', '');
      return preservedLineSymbols.has(plain) ? plain : '◇';
    });
    if (text !== original) {
      fs.writeFileSync(file, text, 'utf8');
      changed += 1;
    }
  }
}

const themeFiles = [
  path.join(root, 'dist', 'index.html'),
  path.join(root, 'src-recovered', 'renderer', 'index.html'),
];
const feishuCss = `
    <style id="infinite-feishu-theme">
      :root, :root[data-theme="dark"], [data-theme="dark"] {
        --bg-app: #f5f6f7 !important;
        --bg-base: #ffffff !important;
        --bg-subtle: #f7f8fa !important;
        --bg-canvas: #f3f5f8 !important;
        --bg-hover: #f2f3f5 !important;
        --t1: #1f2329 !important;
        --t2: #646a73 !important;
        --t3: #8f959e !important;
        --border: #dee0e3 !important;
        --border-strong: #c9cdd4 !important;
        --brand: #3370ff !important;
        --brand-d: #245bdb !important;
        --brand-soft: #e8f0ff !important;
        --blue-border: #adc6ff !important;
        --panel: #ffffff !important;
        --canvas-dot: #c9cdd4 !important;
        --shadow-sm: 0 1px 2px rgba(31,35,41,.06) !important;
        --shadow-md: 0 4px 12px rgba(31,35,41,.08) !important;
        --shadow-lg: 0 8px 24px rgba(31,35,41,.10) !important;
      }
      html, body, #root {
        background: #f5f6f7 !important;
        color: #1f2329 !important;
        font-family: Inter, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif !important;
      }
      button, input, textarea, select { font-family: inherit !important; }
      button { box-shadow: none !important; }
      input, textarea, select {
        border-color: #dee0e3 !important;
        background-color: #ffffff !important;
      }
      input:focus, textarea:focus, select:focus {
        border-color: #3370ff !important;
        outline: 2px solid rgba(51,112,255,.12) !important;
        outline-offset: 0 !important;
      }
      ::selection { background: #d9e5ff; color: #1f2329; }
      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-thumb { background: #c9cdd4; border-radius: 8px; }
      ::-webkit-scrollbar-track { background: transparent; }
      .aiji-ui-icon {
        width: 1.12em;
        height: 1.12em;
        display: inline-flex;
        flex: 0 0 auto;
        vertical-align: -0.16em;
        margin-right: .28em;
        color: #4e5969;
      }
      .aiji-ui-icon svg { width: 100%; height: 100%; overflow: visible; }
      button:hover .aiji-ui-icon, [role="button"]:hover .aiji-ui-icon { color: #3370ff; }
    </style>`;

const iconEnhancer = `
    <script id="aiji-svg-icon-system">
      (() => {
        const defs = {
          '▷':'<path d="M6 4l13 8-13 8z"/><path class="a" d="M9 8l6 4-6 4z"/>',
          '□':'<path d="M3.5 6.5h6l2-2h9v15h-17z"/><path class="a" d="M4 9h16"/>',
          '•••':'<rect x="4" y="4" width="5" height="5" rx="1"/><rect x="15" y="4" width="5" height="5" rx="1"/><rect x="4" y="15" width="5" height="5" rx="1"/><rect class="a" x="15" y="15" width="5" height="5" rx="1"/>',
          '◇':'<path d="M12 3l9 9-9 9-9-9z"/><path class="a" d="M12 7l5 5-5 5"/>',
          '≡':'<path d="M4 4.5c3-1 5-.5 8 1.5v14c-3-2-5-2.5-8-1.5z"/><path d="M20 4.5c-3-1-5-.5-8 1.5v14c3-2 5-2.5 8-1.5z"/><path class="a" d="M15 9h3M15 13h3"/>',
          '▥':'<path d="M4 4h16v16H4z"/><path d="M9 4v16"/><path class="a" d="M12 8h5M12 12h5"/>',
          '⌁':'<path d="M4 10v4h4l8 4V6l-8 4z"/><path d="M8 14l1 5h3"/><path class="a" d="M19 9c1 2 1 4 0 6"/>',
          '▣':'<rect x="3" y="4" width="18" height="16" rx="2"/><circle class="a" cx="16.5" cy="8.5" r="1.5"/><path d="M5 17l5-5 3 3 2-2 4 4"/>',
          '◉':'<rect x="8" y="3" width="8" height="13" rx="4"/><path d="M5 12a7 7 0 0014 0M12 19v3M9 22h6"/><path class="a" d="M16 7v4"/>',
          '⧉':'<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect class="a" x="13" y="13" width="7" height="7" rx="1"/>',
          '⊞':'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/><path class="a" d="M8 5.3l8 4.5"/>',
          '✦':'<path d="M12 2l1.7 5.3L19 9l-5.3 1.7L12 16l-1.7-5.3L5 9l5.3-1.7z"/><path class="a" d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
          '⌘':'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/><path class="a" d="M17 7l2.1-2.1"/>',
          '◎':'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path class="a" d="M12 2v4"/>',
          '⇩':'<path d="M12 3v12M7 11l5 5 5-5M4 20h16"/><path class="a" d="M12 3v6"/>',
          '◷':'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path class="a" d="M5.5 5.5L4 4"/>',
          '⇄':'<path d="M4 8h14l-3-3M20 16H6l3 3"/><path class="a" d="M18 8l-3-3"/>',
          '✎':'<path d="M4 20l4.5-1 10-10-3.5-3.5-10 10zM14 6.5l3.5 3.5"/><path class="a" d="M4 20h6"/>',
          '☆':'<path d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/><path class="a" d="M12 3v5"/>',
          'TH':'<path d="M4 5h16M8 5v14M12 9h8M16 9v10"/><path class="a" d="M4 5h8"/>'
        };
        const make = (key) => {
          const span = document.createElement('span');
          span.className = 'aiji-ui-icon';
          span.dataset.icon = key;
          span.setAttribute('aria-hidden', 'true');
          span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + defs[key] + '</svg>';
          const accent = span.querySelectorAll('.a');
          accent.forEach((node) => node.setAttribute('stroke', '#3370ff'));
          return span;
        };
        const keys = Object.keys(defs).sort((a,b) => b.length-a.length);
        const upgrade = (root) => {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const nodes = [];
          while (walker.nextNode()) nodes.push(walker.currentNode);
          for (const node of nodes) {
            if (node.parentElement?.closest('.aiji-ui-icon,script,style,textarea,input')) continue;
            const value = node.nodeValue || '';
            let found = null;
            for (const key of keys) if (value.includes(key)) { found = key; break; }
            if (!found) continue;
            const frag = document.createDocumentFragment();
            let rest = value;
            while (rest) {
              let hit = null, at = rest.length;
              for (const key of keys) { const i = rest.indexOf(key); if (i >= 0 && i < at) { at = i; hit = key; } }
              if (!hit) { frag.append(rest); break; }
              if (at) frag.append(rest.slice(0, at));
              frag.append(make(hit));
              rest = rest.slice(at + hit.length);
            }
            node.replaceWith(frag);
          }
        };
        const start = () => {
          upgrade(document.body);
          new MutationObserver((items) => items.forEach((item) => item.addedNodes.forEach((n) => {
            if (n.nodeType === 1 || n.nodeType === 11) upgrade(n);
            else if (n.nodeType === 3 && n.parentNode) upgrade(n.parentNode);
          }))).observe(document.body, {childList:true, subtree:true});
        };
        document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
      })();
    <\/script>`;

for (const file of themeFiles) {
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/\s*<style id="infinite-feishu-theme">[\s\S]*?<\/style>/, '');
  html = html.replace(/\s*<script id="aiji-svg-icon-system">[\s\S]*?<\/script>/, '');
  html = html.replace('</head>', `${feishuCss}\n  </head>`);
  html = html.replace('</body>', `${iconEnhancer}\n  </body>`);
  fs.writeFileSync(file, html, 'utf8');
}

console.log(`Applied Feishu UI, Aji branding and line icons to ${changed} text files.`);
