const fs = require('fs');
const page = fs.readFileSync('src/page.html', 'utf8');
const out = page.replace('/*SIM*/', () => fs.readFileSync('src/sim.js', 'utf8')).replace('/*UI*/', () => fs.readFileSync('src/ui.js', 'utf8'));
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', out);
console.log('built', out.length);
