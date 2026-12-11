// Built by server/build-match.js from prototype/phase0/src/sprites.js. Do not edit.
// Pixel-art sprites (32x32), drawn in code. No DOM needed to build the pixel grids; canvases are made lazily in the browser.
const SPR = (() => {
const OL='#120c1e';
function mk(fn,n=32){
  const g=[...Array(n)].map(()=>Array(n).fill(null));
  const p=(x,y,c)=>{x=Math.round(x);y=Math.round(y);if(x>=0&&x<n&&y>=0&&y<n)g[y][x]=c};
  const r=(x,y,w,h,c)=>{for(let j=0;j<h;j++)for(let i=0;i<w;i++)p(x+i,y+j,c)};
  const e=(cx,cy,rx,ry,c)=>{for(let y=Math.floor(cy-ry-1);y<=cy+ry+1;y++)for(let x=Math.floor(cx-rx-1);x<=cx+rx+1;x++){const dx=(x-cx)/(rx+.5),dy=(y-cy)/(ry+.5);if(dx*dx+dy*dy<=1)p(x,y,c)}};
  const o=(cx,cy,rx,ry,c)=>{for(let a=0;a<360;a+=4)p(cx+rx*Math.cos(a*Math.PI/180),cy+ry*Math.sin(a*Math.PI/180),c)};
  const l=(x0,y0,x1,y1,c)=>{const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0))||1;for(let i=0;i<=n;i++)p(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n,c)};
  const m=(x,y,w,h,c)=>{r(x,y,w,h,c);r(n-x-w,y,w,h,c)};
  const mp=(x,y,c)=>{p(x,y,c);p(31-x,y,c)};
  fn({p,r,e,o,l,m,mp});
  const out=g.map(row=>row.slice());
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!g[y][x]){
    if((g[y-1]&&g[y-1][x])||(g[y+1]&&g[y+1][x])||g[y][x-1]||g[y][x+1])out[y][x]=OL;
  }
  return out;
}


const CHAMP_DRAW = {
  tollgate: ({p,r,e,o,l,m,mp})=>{
  const I='#6b7380',D='#454c5a',L='#a3acb8',W='#8a5a2b',WD='#5e3b1a',Y='#ffd25a',RU='#c2622d';
  m(11,25,4,4,D);m(10,29,5,2,'#2f3440');
  r(9,14,14,11,I);r(11,15,10,4,L);r(9,22,14,2,WD);p(15,22,Y);p(16,22,Y);
  e(8.5,15,3,2,L);e(23.5,15,3,2,L);
  r(10,4,12,10,I);r(11,3,10,1,I);r(10,4,12,1,L);
  r(11,6,10,7,'#1f1b2c');p(13,8,Y);p(18,8,Y);p(13,9,'#ffb12e');p(18,9,'#ffb12e');
  for(let x=11;x<=20;x+=3)r(x,6,1,7,D);r(11,10,10,1,D);r(11,12,10,1,D);
  mp(10,4,RU);
  r(24,16,3,6,I);l(27,9,27,28,W);r(25,6,5,4,D);r(25,6,5,1,L);
  r(2,12,8,15,W);l(4,12,4,26,WD);l(7,12,7,26,WD);r(2,15,8,1,I);r(2,23,8,1,I);p(5,19,L);p(6,19,L);
  l(9,13,10,12,L);
  },
  ferra: ({p,r,e,o,l,m,mp})=>{
  const K='#2f6f73',KD='#1f4a4f',KL='#4f9a95',S='#e6b89c',H='#ece6d4',W='#b07a45',WD='#7a512b',Y='#ffcf5a';
  for(let y=14;y<28;y++){const w=4+Math.floor((y-14)/3);r(16-w,y,2*w,1,K);r(16+w-2,y,2,1,KD);}
  r(14,14,4,5,KL);r(12,19,8,1,WD);
  m(13,28,3,2,'#2a2030');
  e(15.5,8,6,5.5,K);e(15.5,7,5,3,KL);r(12,8,8,6,S);r(12,8,8,1,KD);r(12,13,8,1,'#c48f74');
  p(13,10,OL);p(18,10,OL);p(14,12,'#c48f74');p(17,12,'#c48f74');
  l(20,11,22,19,H);l(21,11,23,19,H);p(22,20,'#c2622d');
  r(8,20,3,4,Y);r(8,19,3,1,WD);p(9,18,WD);p(9,21,'#fff3b0');
  l(5,8,25,29,W);l(6,8,26,29,W);e(4,5,2,4,W);l(4,2,4,8,WD);
  r(11,13,2,2,S);r(21,24,2,2,S);
  },
  mothwick: ({p,r,e,o,l,m,mp})=>{
  const WG='#a58b6b',WD='#6e5a44',SP='#e9d8a6',B='#3a3046',BD='#251e30',WX='#efe6cf',F='#ffb347',FC='#fff2a8',BL='#cfd6df';
  e(7,14,6,7,WG);e(24,14,6,7,WG);e(9,23,4,4,WD);e(22,23,4,4,WD);
  e(6.5,13,2,2,SP);e(24.5,13,2,2,SP);p(6,13,BD);p(25,13,BD);p(7,13,BD);p(24,13,BD);
  l(3,9,9,19,WD);l(28,9,22,19,WD);
  r(13,14,6,11,B);r(13,14,2,11,'#4a3e5a');m(14,25,1,4,BD);
  e(15.5,10,4,3.5,B);r(13,9,2,2,'#ffe07a');r(17,9,2,2,'#ffe07a');p(13,9,FC);p(17,9,FC);
  l(13,7,10,3,WD);l(18,7,21,3,WD);p(9,3,WD);p(22,3,WD);
  r(15,3,2,4,WX);r(15,1,2,2,F);p(15,0,FC);p(16,2,FC);
  l(12,17,8,23,BL);l(19,17,23,23,BL);p(7,22,BL);p(24,22,BL);p(8,24,BL);p(23,24,BL);
  r(11,16,2,2,B);r(19,16,2,2,B);
  },
  burrowgast: ({p,r,e,o,l,m,mp})=>{
  const F='#6a574d',FD='#43362f',FL='#8a7466',PK='#e79aa5',HM='#e0a83a',HD='#a8761f',LP='#fff6b0',DR='#b7bec8',DD='#7b8491',OV='#3f6ea8',OD='#2b4f7d';
  e(15.5,20,7,6,F);r(10,19,12,7,OV);r(10,24,12,2,OD);l(12,15,12,19,OV);l(19,15,19,19,OV);mp(12,19,HM);
  m(10,26,5,3,FD);m(9,28,6,2,'#2e2520');
  e(15.5,10,6.5,5,F);e(15.5,11,4,3,FL);
  r(9,4,14,4,HM);r(10,3,12,1,HM);r(9,7,14,1,HD);r(14,4,4,3,'#5a4a2a');r(15,4,2,2,LP);
  p(12,10,OL);p(19,10,OL);p(12,9,FD);p(19,9,FD);
  e(15.5,13,2,1,PK);p(15,15,PK);p(16,15,PK);
  r(7,15,4,4,F);r(21,15,4,4,F);
  for(const cx of [6,25]){for(let k=0;k<11;k++){const hw=Math.round(3*(1-k/10));r(cx-hw,18+k,hw*2+1,1,k%3==2?DD:DR);if(hw)p(cx-hw+1,18+k,'#e6ebf2');}r(cx-3,17,7,1,HD);}
  },
  inkwell: ({p,r,e,o,l,m,mp})=>{
  const R='#2f3670',RD='#1c2048',RL='#4752a0',IK='#120f24',SH='#7a6cff',PA='#efe3c2',QU='#ecebf4',QS='#b9b9cc',SK='#d9a37e',CK='#b58552';
  e(15.5,29,11,2,IK);p(8,29,SH);p(20,30,SH);p(24,29,SH);
  e(15.5,21,7,7,R);e(13,18,3,4,RL);r(13,12,6,3,R);r(13,12,2,3,RL);
  r(11,19,10,4,PA);r(12,20,7,1,IK);r(12,21,4,1,IK);p(18,21,'#b8433a');
  p(9,24,IK);p(9,25,IK);p(22,25,IK);p(22,26,IK);p(22,27,IK);
  r(12,6,8,6,SK);p(13,8,OL);p(18,8,OL);o(13,8,1.3,1.3,'#9fb6e8');o(18,8,1.3,1.3,'#9fb6e8');p(15,10,'#b8826a');
  r(12,2,8,4,CK);r(13,1,6,1,CK);r(12,5,8,1,'#8c6138');
  l(25,5,23,27,QS);e(26,5,1.5,4,QU);l(27,2,25,9,QS);p(23,28,IK);
  r(21,16,2,2,SK);
  p(5,10,SH);p(6,9,IK);p(4,16,IK);p(27,14,SH);
  },
  orrery: ({p,r,e,o,l,m,mp})=>{
  const RB='#2e2157',RD='#1b1333',RL='#4a3a86',ST='#fff3b0',BR='#d8a73b',BD='#9c7424',SK='#8d5a3b',SS='#6e4429',HR='#f2efe6';
  for(let y=13;y<30;y++){const w=4+Math.floor((y-13)/2.6);r(16-w,y,2*w,1,RB);r(16-w,y,2,1,RL);}
  r(13,13,6,3,RL);r(15,16,2,10,BD);p(12,20,ST);p(19,23,ST);p(10,27,ST);p(21,18,ST);p(17,28,ST);
  r(12,5,8,8,HR);r(13,7,6,6,SK);p(14,9,OL);p(17,9,OL);r(14,11,4,1,SS);r(12,11,1,3,HR);r(19,11,1,3,HR);
  o(15.5,6,8,2.2,BR);p(8,6,BD);p(23,6,BD);
  r(21,15,3,3,SK);l(24,7,24,29,BD);o(24,4,2.5,2.5,BR);p(24,4,ST);
  e(5,10,2,2,'#e0603f');p(4,9,'#ff9a7a');
  e(6,22,2,2,'#5fb3d9');p(5,21,'#a8e1f7');
  e(28,17,1.2,1.2,'#9be36b');
  p(8,14,ST);p(4,16,ST);p(28,11,ST);p(27,25,ST);
  },
  harpa: ({p,r,e,o,l,m,mp})=>{
  const CT='#e9b72f',CD='#b5861a',CL='#f7d46a',RC='#c43d3d',SK='#f0c09a',SS='#cf9b77',GN='#d0722e',G='#6b7a86',GD='#46515b',W='#8a5a2b',RP='#d9c79a',TP='#dfe6ec';
  m(11,26,4,3,'#4a3324');m(10,29,5,2,'#33231a');
  r(10,13,12,13,CT);r(19,13,3,13,CD);r(11,13,10,1,CL);p(15,15,CD);p(15,21,CD);p(15,24,CD);
  r(12,7,8,6,SK);r(12,12,8,1,SS);p(13,9,OL);p(18,9,OL);p(13,11,'#e58f84');p(18,11,'#e58f84');
  r(12,4,8,3,RC);r(11,6,10,1,'#9a2c2c');r(15,2,2,2,'#f2efe6');
  l(11,8,10,14,GN);l(20,8,21,14,GN);p(10,15,RC);p(21,15,RC);
  l(11,14,20,25,RP);l(12,14,21,25,'#b8a676');
  r(5,17,5,3,W);r(9,17,17,2,G);r(9,19,17,1,GD);r(13,19,2,2,W);
  r(26,17,3,1,TP);p(29,16,TP);p(29,18,TP);p(30,17,TP);p(29,17,TP);
  r(11,16,2,2,SK);r(19,18,2,2,SK);
  },
  cogsley: ({p,r,e,o,l,m,mp})=>{
  const B='#c9973a',BD='#8f6720',BL='#eac36a',CU='#b8643a',S='#8a96a3',SD='#5c6772',LN='#6ee7ff',ST='#e8eef2';
  l(12,21,9,29,SD);l(13,21,10,29,S);l(19,21,22,29,SD);l(18,21,21,29,S);p(10,25,CU);p(21,25,CU);r(7,29,5,1,SD);r(20,29,5,1,SD);
  r(15,6,2,4,S);r(12,3,3,3,S);r(17,3,3,3,S);r(15,4,2,1,S);p(13,4,SD);p(18,4,SD);
  e(15.5,15,8,7,B);e(13,12,4,2,BL);e(18,19,5,2,BD);
  for(let a=0;a<360;a+=45)p(15.5+7*Math.cos(a*Math.PI/180),15+6*Math.sin(a*Math.PI/180),BD);
  e(15.5,14,3.5,3.5,SD);e(15.5,14,2.5,2.5,'#1b6b80');e(15.5,14,1.5,1.5,LN);p(14,13,'#ffffff');
  r(22,13,3,8,CU);r(24,14,7,2,S);r(24,18,7,2,S);r(24,15,7,1,SD);r(24,19,7,1,SD);
  e(8,16,2,2,CU);p(8,16,BD);p(8,13,CU);p(5,16,CU);p(8,19,CU);
  p(4,6,ST);p(5,5,ST);p(3,4,ST);p(6,8,ST);
  },
  pell: ({p,r,e,o,l,m,mp})=>{
  const SU='#f1efe6',SS='#c9c6b8',HT='#e8d9a8',HD='#b9a66e',VL='#3f3f4a',GL='#b5793f',HN='#f4b322',HK='#c47f12',BE='#ffd23f',WG='#dff3ff';
  m(12,25,3,4,SU);m(11,29,4,2,'#6b5a44');
  r(11,14,10,11,SU);r(18,14,3,11,SS);l(15,14,15,24,SS);r(11,21,10,1,HK);
  r(11,8,10,6,VL);for(let y=8;y<14;y++)for(let x=11;x<21;x++)if((x+y)%2==0)p(x,y,'#55556a');
  r(13,10,2,1,'#e7d6c5');r(17,10,2,1,'#e7d6c5');p(13,10,'#2a2030');p(18,10,'#2a2030');
  r(9,6,14,2,HT);r(12,3,8,3,HT);r(12,5,8,1,HD);
  r(8,15,3,6,SU);r(8,20,3,2,GL);r(21,15,3,4,SU);r(21,18,2,2,GL);
  r(21,19,5,5,HN);r(21,18,5,1,HK);r(22,20,2,2,'#fff2a8');r(21,23,5,1,HK);
  for(const [x,y] of [[4,5],[26,4],[4,19],[27,11],[26,27],[6,27]]){p(x,y,BE);p(x+1,y,'#2a2030');p(x,y-1,WG);}
  },
  galefinch: ({p,r,e,o,l,m,mp})=>{
  const K1='#e2463f',K2='#3fa7e2',KW='#7a512b',SC='#48c07a',SD='#2f8a55',JK='#f08a3a',JD='#b8622a',SK='#c58a5f',HR='#2a1d18',GO='#7fd4e6',GF='#6b4a2b',PN='#3b4a6b',ST='#f2efe6';
  for(let y=1;y<=13;y++)for(let x=1;x<=13;x++){if(Math.abs(x-7)+Math.abs(y-7)<=6)p(x,y,(x<7)==(y<7)?K1:K2);}
  l(7,1,7,13,KW);l(1,7,13,7,KW);
  p(7,14,ST);p(6,15,K1);p(7,16,ST);p(8,17,K2);p(7,18,ST);
  l(9,12,21,18,ST);
  m(12,24,3,4,PN);m(11,28,4,2,'#2a2030');
  r(11,14,10,10,JK);r(18,14,3,10,JD);r(11,22,10,2,JD);
  r(12,6,8,6,SK);r(12,3,8,3,HR);p(11,4,HR);p(20,4,HR);p(13,2,HR);p(18,2,HR);p(11,6,HR);p(20,6,HR);
  r(12,5,8,2,GF);r(13,5,2,2,GO);r(17,5,2,2,GO);
  p(13,9,OL);p(18,9,OL);p(15,10,'#a8704a');
  r(12,12,8,2,SC);r(20,12,4,1,SC);r(23,11,4,1,SD);r(26,10,3,1,SC);
  r(21,17,3,3,KW);p(22,18,ST);r(9,16,2,4,JK);
  },
};
const TEAM = [{ c: '#3a9cff', d: '#1f5fa8', l: '#a8d4ff' }, { c: '#ff5b3d', d: '#a8321f', l: '#ffc2b0' }];
const ST = '#8d8a9c', SD = '#5b5868', SL = '#bdbacb';
const tower = t => mk(({ p, r, e, l, m, mp }) => {
  const T = TEAM[t];
  r(8, 22, 16, 8, SD); r(9, 22, 14, 1, ST);
  r(10, 9, 12, 14, ST); r(10, 9, 3, 14, SL); r(19, 9, 3, 14, SD);
  r(9, 5, 14, 4, ST); r(9, 5, 14, 1, SL); for (const x of [9, 13, 17, 21]) r(x, 3, 2, 2, ST);
  r(14, 11, 4, 7, T.c); r(14, 11, 4, 1, T.l); p(15, 18, T.d); p(16, 19, T.d);
  r(15, 25, 2, 5, '#2a2436');
  e(15.5, 1.5, 1.5, 1.5, T.l);
});
const core = t => mk(({ p, r, e, l, m, mp }) => {
  const T = TEAM[t];
  r(6, 25, 20, 5, SD); r(8, 23, 16, 2, ST); r(6, 25, 20, 1, SL);
  for (let y = 2; y < 23; y++) { const h = y < 12 ? (y - 2) * 0.8 : (22 - y) * 0.8; r(Math.round(15.5 - h), y, Math.round(2 * h) + 1, 1, T.c); }
  for (let y = 4; y < 20; y++) { const h = y < 12 ? (y - 2) * 0.35 : (22 - y) * 0.35; r(Math.round(13 - h), y, Math.max(1, Math.round(h)), 1, T.l); }
  l(16, 3, 16, 21, T.d);
});
const warden = mk(({ p, r, e, l, m, mp }) => {
  const G = '#b9932f', GD = '#7d6219', GL = '#e3c25a';
  m(5, 24, 4, 5, GD); m(9, 25, 3, 4, GD);
  e(15.5, 18, 12, 9, G); e(13, 14, 6, 3, GL); l(15, 10, 16, 27, GD); l(16, 10, 16, 27, GD);
  e(15.5, 9, 6, 4, '#5a4a2a'); p(13, 9, '#ff6a3d'); p(18, 9, '#ff6a3d');
  l(10, 7, 6, 2, GL); l(21, 7, 25, 2, GL);
  p(9, 18, GD); p(22, 18, GD); p(10, 22, GD); p(21, 22, GD);
});
const colossus = mk(({ p, r, e, l, m, mp }) => {
  const R = '#7a6a5e', RD = '#4f433b', RL = '#a69484', GL = '#ff9a3c';
  m(8, 24, 6, 6, RD);
  e(15.5, 16, 10, 10, R); e(12, 11, 5, 4, RL);
  m(1, 12, 5, 13, R); m(1, 22, 6, 4, RD);
  r(11, 6, 10, 6, RD); r(13, 8, 2, 2, GL); r(17, 8, 2, 2, GL);
  l(12, 15, 15, 20, GL); l(15, 20, 19, 16, GL); l(19, 16, 20, 21, GL);
  p(9, 12, RD); p(22, 20, RD);
});
const minion = (t, ranged) => mk(({ p, r, e, l, m, mp }) => {
  const T = TEAM[t];
  m(12, 26, 3, 3, T.d);
  e(15.5, 20, 6, 6, T.c); e(13.5, 18, 2, 2, T.l);
  r(12, 18, 3, 3, '#ffffff'); r(17, 18, 3, 3, '#ffffff'); p(13, 19, '#120c1e'); p(18, 19, '#120c1e');
  if (ranged) { l(23, 12, 23, 27, '#8a5a2b'); e(23, 11, 1.5, 1.5, T.l); } else { l(22, 14, 26, 22, '#c9ced6'); r(21, 21, 3, 2, '#8a5a2b'); }
  p(11, 13, T.c); p(20, 13, T.c); p(10, 12, T.c); p(21, 12, T.c);
});

const canvasOf = (grid, n = 32) => {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = grid[y][x]; if (v) { g.fillStyle = v; g.fillRect(x, y, 1, 1); } }
  return c;
};
// Idle bob: everything above the feet (row 27) drops one pixel.
const bob = a => [...Array(32)].map((_, y) => y >= 27 ? a[y].slice() : (y === 0 ? Array(32).fill(null) : a[y - 1].slice()));
const flip = a => a.map(row => row.slice().reverse());
const cache = {};
const once = (k, f) => cache[k] || (cache[k] = f());
return {
  // { f: [[frameA, frameB] facing right, [frameA, frameB] facing left], url }
  champ: id => once('c' + id, () => {
    const a = mk(CHAMP_DRAW[id]), b = bob(a);
    const f = [[canvasOf(a), canvasOf(b)], [canvasOf(flip(a)), canvasOf(flip(b))]];
    return { f, url: f[0][0].toDataURL() };
  }),
  tower: t => once('t' + t, () => canvasOf(tower(t))),
  core: t => once('k' + t, () => canvasOf(core(t))),
  mon: type => once('m' + type, () => canvasOf(type === 'warden' ? warden : colossus)),
  minion: (t, ranged) => once('n' + t + ranged, () => [false, true].map(fl => canvasOf(fl ? flip(minion(t, ranged)) : minion(t, ranged)))),
  has: id => !!CHAMP_DRAW[id],
  // Draw a champion's pixels into another mk() canvas (for variants such as an unloaded weapon).
  drawChamp: (id, api) => CHAMP_DRAW[id](api),
  // One-off sprite of size n: build(api) draws with the same helpers as the champions.
  custom: (n, build) => canvasOf(mk(build, n), n),
};
})();

window.SPR = SPR;
