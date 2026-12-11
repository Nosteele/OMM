const fs = require('fs');
const page = fs.readFileSync('src/page.html', 'utf8');
const out = page.replace('/*SPR*/', () => fs.readFileSync('src/sprites.js', 'utf8')).replace('/*ITEMS*/', () => fs.readFileSync('src/item-icons.js', 'utf8')).replace('/*PORTRAIT*/', () => fs.readFileSync('src/portraits.js', 'utf8')).replace('/*ANIM*/', () => fs.readFileSync('src/anims.js', 'utf8')).replace('/*SIM*/', () => fs.readFileSync('src/sim.js', 'utf8')).replace('/*UI*/', () => fs.readFileSync('src/ui.js', 'utf8'));
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', out);
console.log('built', out.length);
// Animation review sheet: every champion's attack and ability, using the same sprites.js and anims.js as the match.
const review = fs.readFileSync('src/anim-review.html', 'utf8')
  .replace('/*SPR*/', () => fs.readFileSync('src/sprites.js', 'utf8'))
  .replace('/*ANIM*/', () => fs.readFileSync('src/anims.js', 'utf8'))
  .replace('OMM_IDS', JSON.stringify(['harpa', 'tollgate', 'ferra', 'mothwick', 'burrowgast', 'inkwell', 'orrery', 'cogsley', 'pell', 'galefinch', 'sam', 'krit', 'dirtydom', 'rennet', 'vell', 'clatterclaw', 'ursel', 'chime', 'fizzle', 'gloam']));
fs.writeFileSync('dist/anims.html', review);
console.log('built dist/anims.html', review.length);
