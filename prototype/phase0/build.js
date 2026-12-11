const fs = require('fs');
const page = fs.readFileSync('src/page.html', 'utf8');
const out = page.replace('/*SPR*/', () => fs.readFileSync('src/sprites.js', 'utf8')).replace('/*PORTRAIT*/', () => fs.readFileSync('src/portraits.js', 'utf8')).replace('/*ANIM*/', () => fs.readFileSync('src/anims.js', 'utf8')).replace('/*SIM*/', () => fs.readFileSync('src/sim.js', 'utf8')).replace('/*UI*/', () => fs.readFileSync('src/ui.js', 'utf8'));
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', out);
console.log('built', out.length);
