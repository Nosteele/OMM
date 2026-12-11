// Item reference sheet: every item icon (4x), its stats and price, and each class build order. node test/item-sheet.js -> dist/items.html
const OMM = require('../src/sim.js');
const IC = require('../src/item-icons.js');
const fs = require('fs');
const lab = { hp: v => `+${v} HP`, dmg: v => `+${v} attack`, ap: v => `+${Math.round(v * 100)}% ability`, as: v => `+${Math.round(v * 100)}% attack speed`, armor: v => `+${v} armor`, ms: v => `+${v} speed`, ls: v => `${Math.round(v * 100)}% lifesteal` };
const tiers = { 1: 'Components', 2: 'Core items and boots', 3: 'Legendary' };
let html = `<!doctype html><html><head><style>body{background:#12101c;color:#e9e4f5;font:14px Inter,system-ui,sans-serif;margin:0;padding:24px;width:1100px}
h1{font:600 26px "Chakra Petch",system-ui;margin:0 0 4px}h2{font:600 17px system-ui;color:#f2c14e;margin:22px 0 10px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.it{display:flex;gap:12px;background:#1d1a2b;border:1px solid #2e2942;border-radius:10px;padding:10px}
canvas{width:64px;height:64px;image-rendering:pixelated;background:#262238;border-radius:8px;flex:none}b{font-size:15px}.c{color:#f2c14e}.m{color:#9a93b3;font-size:12.5px}.s{font-size:13px;margin-top:2px}</style></head><body>
<h1>OMM item set</h1><div class="m">18 original items, 16x16 pixel art shown at 4x. Bought at the fountain with gold from last hits, kills and objectives.</div>`;
for (const t of [1, 2, 3]) {
  html += `<h2>${tiers[t]}</h2><div class="g">`;
  for (const it of OMM.ITEMS.filter(i => i.tier === t)) {
    const from = it.from ? ` · from ${it.from.map(f => OMM.ITEM[f].name).join(' + ')}` : '';
    html += `<div class="it"><canvas data-g='${JSON.stringify(IC.grid(it.id))}' width=16 height=16></canvas><div><b>${it.name}</b> <span class="c">${it.cost}g</span><div class="s">${Object.entries(it.s).map(([k, v]) => lab[k](v)).join(', ')}</div><div class="m">${it.desc}${from}</div></div></div>`;
  }
  html += '</div>';
}
html += `<h2>Build orders</h2><div class="m" style="font-size:13.5px;line-height:1.7">${Object.entries(OMM.BUILDS).map(([c, b]) => `<b style="color:#e9e4f5">${c}</b>: ${b.map(i => OMM.ITEM[i].name).join(' → ')}`).join('<br>')}</div>`;
html += `<script>for(const c of document.querySelectorAll('canvas')){const g=JSON.parse(c.dataset.g),x=c.getContext('2d');g.forEach((row,y)=>row.forEach((col,i)=>{if(col){x.fillStyle=col;x.fillRect(i,y,1,1)}}))}</script></body></html>`;
fs.writeFileSync(process.argv[2] || 'dist/items.html', html);
