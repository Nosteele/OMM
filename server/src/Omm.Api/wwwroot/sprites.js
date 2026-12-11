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
  sam: ({p,r,e,o,l,m,mp})=>{
  const O='#f08a2c',OD='#c0601a',OL='#ffb35c',ST='#a9481a',WH='#fff3e0',PK='#ff8fa3',GR='#7ed957',DK='#1a1420';
  l(22,25,26,23,O);l(22,26,26,24,O);l(26,23,27,18,O);l(27,23,28,18,O);l(27,18,26,14,O);l(28,18,27,14,O);p(26,13,OD);p(27,13,OD);p(26,22,ST);p(27,19,ST);p(28,17,ST);
  m(11,25,4,3,O);m(10,28,5,2,WH);
  e(15.5,21,6,5.5,O);e(15.5,20,3,4,WH);p(10,19,ST);p(10,22,ST);p(21,19,ST);p(21,22,ST);p(11,24,ST);p(20,24,ST);
  r(7,17,3,4,O);r(22,17,3,4,O);r(7,20,3,1,WH);r(22,20,3,1,WH);p(6,17,'#ffffff');p(6,19,'#ffffff');p(25,17,'#ffffff');p(25,19,'#ffffff');
  for(let k=0;k<5;k++){r(9,2+k,k+1,1,O);r(23-k,2+k,k+1,1,O);}p(10,4,PK);p(10,5,PK);p(11,5,PK);p(21,4,PK);p(21,5,PK);p(20,5,PK);
  e(15.5,10,7,5,O);e(13,8,3,2,OL);
  p(13,6,ST);p(13,7,ST);p(15,5,ST);p(16,5,ST);p(15,6,ST);p(16,6,ST);p(18,6,ST);p(18,7,ST);p(9,10,ST);p(22,10,ST);
  e(15.5,12.5,3,1.6,WH);p(15,11,PK);p(16,11,PK);p(14,13,OD);p(17,13,OD);p(15,13,OD);p(16,13,OD);
  r(12,9,2,2,GR);r(18,9,2,2,GR);p(13,9,DK);p(13,10,DK);p(18,9,DK);p(18,10,DK);p(12,9,'#eaffd0');p(19,9,'#eaffd0');
  l(5,11,9,12,WH);l(5,14,9,13,WH);l(26,11,22,12,WH);l(26,14,22,13,WH);
  r(11,15,10,1,'#d23b3b');r(15,16,2,2,'#ffd23f');p(15,17,'#c47f12');
  },
  krit: ({p,r,e,o,l,m,mp})=>{
  const B='#e8e0c8',BD='#b8ad8c',I='#4a4f5c',IL='#7b8291',RU='#9c5a3a',C='#8b1e2b',CD='#5c1019',T='#5ff5d0',TL='#c8fff2',SW='#a9b0bb',SD='#6b7280',H='#5e3b1a',DK='#1a1420';
  for(let y=13;y<29;y++){const w=6+Math.floor((y-13)/3);r(16-w,y,2*w,1,C);r(16-w,y,2,1,CD);}
  for(let x=9;x<23;x+=3)p(x,28,null);for(let x=10;x<23;x+=4)p(x,27,null);
  r(12,24,2,5,B);r(18,24,2,5,B);p(12,26,BD);p(19,26,BD);r(11,29,4,2,I);r(17,29,4,2,I);
  r(11,22,10,2,I);p(13,22,RU);p(18,23,RU);
  r(12,14,8,8,'#2a2030');for(const y of [15,17,19])r(12,y,8,1,B);r(15,14,2,8,BD);
  e(10,14,3,2,I);p(9,13,IL);p(11,14,RU);e(21.5,14.5,2,1.5,B);
  l(10,16,9,21,B);l(9,16,8,21,BD);r(8,21,2,2,B);
  l(21,16,23,19,B);
  r(23,4,2,15,SW);r(24,4,1,15,SD);p(23,3,SW);p(23,11,SD);p(24,7,'#8a8f9a');r(21,19,5,1,H);r(23,20,1,4,H);p(23,24,IL);r(22,18,2,2,B);
  e(15.5,8,5,4.5,B);r(13,12,6,2,B);p(14,13,DK);p(16,13,DK);p(18,13,DK);p(13,12,BD);
  r(12,7,3,3,DK);r(17,7,3,3,DK);p(13,8,T);p(18,8,T);p(13,7,TL);p(18,7,TL);p(15,10,DK);p(16,10,DK);
  r(10,3,8,3,I);r(10,3,8,1,IL);p(12,5,RU);l(10,3,8,0,BD);l(11,3,9,0,B);p(19,5,BD);p(20,6,BD);
  p(11,6,T);p(20,6,T);
  },
  dirtydom: ({p,r,e,o,l,m,mp})=>{
  const R='#4b2a6b',RD='#2e1845',RL='#6c3f99',G='#c9a23f',B='#e3dcc4',BD='#a99e80',F='#7dff6a',FL='#d7ffb8',FD='#2fbf4a',BK='#6b4a2b',PG='#efe3c2',DK='#160d22';
  for(let y=13;y<30;y++){const w=4+Math.floor((y-13)/2.6);r(16-w,y,2*w,1,R);r(16-w,y,2,1,RL);r(16+w-2,y,2,1,RD);}
  for(let x=10;x<23;x+=3)p(x,29,null);r(15,14,2,15,G);r(10,28,12,1,G);
  r(8,17,4,3,R);r(7,18,2,2,B);p(6,18,B);e(4,16,2,2,F);p(3,15,FL);p(4,13,FD);p(2,18,FD);
  r(21,16,8,5,BK);r(22,16,6,3,PG);p(25,16,BK);p(25,17,BK);p(23,17,F);p(27,17,F);p(23,16,FD);p(26,16,FD);p(22,21,FD);p(26,22,F);
  e(15.5,8,6.5,6,R);e(13.5,6,3,2,RL);r(11,7,9,7,DK);
  e(15.5,10,3.5,3.5,B);r(14,13,4,1,BD);p(14,14,BD);p(16,14,BD);p(13,10,BD);
  r(13,9,2,2,F);r(17,9,2,2,F);p(13,9,FL);p(17,9,FL);p(15,11,DK);p(16,11,DK);
  p(13,1,F);p(13,2,F);p(15,0,FL);p(15,1,F);p(16,1,F);p(18,1,F);p(18,2,F);p(11,3,FD);p(20,3,FD);
  p(9,8,F);p(22,6,FD);p(6,24,F);p(25,26,FD);
  },
  rennet: ({p,r,e,o,l,m,mp})=>{
  const F='#ddd2bd',FD='#b0a48c',HN='#8a7a66',V='#5a7a3a',VD='#3f5a28',SH='#efe6d6',BR='#5e3b1a',SL='#8a5a2b',STN='#9a9aa8',DK='#2a2030';
  m(12,24,3,4,F);m(11,28,4,2,'#4a4038');
  r(11,15,10,9,V);r(18,15,3,9,VD);r(14,15,4,9,SH);r(11,21,10,1,BR);r(18,21,3,3,SL);p(19,22,STN);
  r(8,16,3,5,F);r(8,20,3,1,FD);
  l(21,16,24,10,F);l(22,16,25,10,F);o(25,6,3,2,SL);p(28,5,STN);p(28,6,STN);p(29,5,'#c9c9d4');
  e(15.5,9,5,4.5,F);r(8,9,3,1,F);r(21,9,3,1,F);p(8,10,FD);p(23,10,FD);
  l(12,6,10,3,HN);l(10,3,9,5,HN);l(11,6,9,3,HN);l(19,6,21,3,HN);l(21,3,22,5,HN);l(20,6,22,3,HN);
  r(12,9,2,1,'#f2c14e');r(18,9,2,1,'#f2c14e');p(12,9,DK);p(19,9,DK);
  e(15.5,12,2.5,1.5,SH);p(15,12,DK);p(16,12,DK);r(15,14,2,2,FD);
  },
  vell: ({p,r,e,o,l,m,mp})=>{
  const H='#3f6a4a',HD='#2a4a33',HL='#5a8a62',LT='#8a5a2b',LD='#5e3b1a',SK='#b07a55',FA='#8a6a4a',FL='#e9dcc2',BW='#6b4a2b',STR='#efe3c2',DK='#1a1420';
  for(let y=13;y<29;y++){const w=5+Math.floor((y-13)/4);r(16-w,y,2*w,1,H);r(16+w-2,y,2,1,HD);}
  r(13,15,6,8,LT);r(13,20,6,1,LD);m(12,28,3,2,LD);
  e(15.5,8,5.5,5.5,H);e(14,6,3,2,HL);r(12,8,8,6,'#1f3324');r(13,9,6,4,SK);p(14,10,DK);p(17,10,DK);p(13,12,'#94603f');
  r(20,9,5,4,FA);r(21,10,3,3,FL);p(24,8,FA);p(25,9,'#e0a83a');p(23,10,DK);l(19,13,22,13,'#e0a83a');p(20,8,FA);p(19,9,FA);
  l(7,9,5,16,BW);l(5,16,7,23,BW);l(7,9,7,23,STR);r(8,15,2,2,SK);
  r(21,17,2,2,SK);l(22,17,25,14,LD);
  },
  clatterclaw: ({p,r,e,o,l,m,mp})=>{
  const W='#e8eef6',WD='#c3cfdf',BL='#3f6fb5',C='#d9543a',CD='#9a2f1f',DK='#2a2030';
  l(10,24,7,29,C);l(12,25,11,29,C);l(19,25,20,29,C);l(21,24,24,29,C);
  e(15.5,14,10,8,W);e(19,18,6,4,WD);
  for(let a=0;a<360;a+=40)p(15.5+6*Math.cos(a*Math.PI/180),14+4*Math.sin(a*Math.PI/180),BL);e(11,11,1.5,1.5,BL);e(20,10,1.5,1.5,BL);
  r(10,5,12,2,W);r(10,6,12,1,WD);r(15,3,2,2,BL);
  l(5,13,2,8,W);l(5,14,2,9,W);l(6,14,3,9,WD);p(2,7,W);
  o(26.5,13.5,2,4,W);
  e(15.5,20,5,3,DK);l(13,20,13,17,CD);l(18,20,18,17,CD);p(13,16,'#ffffff');p(18,16,'#ffffff');p(13,15,DK);p(18,15,DK);
  e(7,22,4,3,C);p(4,21,DK);p(3,22,DK);e(24,22,4,3,C);p(27,21,DK);p(28,22,DK);p(6,20,'#ff8a6a');p(23,20,'#ff8a6a');
  },
  ursel: ({p,r,e,o,l,m,mp})=>{
  const F='#7a4f2e',FD='#54341c',FL='#9a6a42',MZ='#d9b48a',PL='#c0392b',PD='#7a1f17',AX='#b7bec8',AL='#e6ebf2',HA='#8a5a2b',J='#3b4a6b',DK='#1a1420';
  m(11,26,4,3,J);m(10,29,5,2,'#4a3324');
  e(15.5,20,7,7,PL);for(let x=10;x<22;x+=3)r(x,14,1,13,PD);for(let y=16;y<27;y+=3)r(9,y,14,1,PD);r(12,14,1,10,DK);r(19,14,1,10,DK);
  r(6,16,3,7,F);r(23,16,3,7,F);r(6,22,3,2,FD);r(23,22,3,2,FD);
  l(25,25,28,7,HA);l(26,25,29,7,HA);r(27,5,4,5,AX);r(30,4,1,7,AL);p(26,6,AX);
  e(10,4,2,2,F);e(21,4,2,2,F);p(10,4,FD);p(21,4,FD);
  e(15.5,9,6,5,F);e(13,7,3,2,FL);e(15.5,11.5,2.5,2,MZ);r(15,10,2,1,DK);p(15,13,FD);p(16,13,FD);p(13,8,DK);p(18,8,DK);
  },
  chime: ({p,r,e,o,l,m,mp})=>{
  const BZ='#c98a3a',BD='#8f5a1f',BL='#eab36a',PA='#5fb3a0',W='#8a5a2b',DK='#2a2030';
  o(15.5,3,2,2,BD);
  for(let y=6;y<26;y++){const w=3+Math.floor((y-6)*0.32)+(y>22?2:0);r(16-w,y,2*w,1,BZ);r(16-w,y,1,1,BL);r(16+w-2,y,2,1,BD);}
  r(8,24,16,2,BD);r(9,26,14,1,BD);
  p(12,9,PA);p(19,12,PA);p(11,20,PA);p(20,22,PA);
  l(13,15,14,14,DK);l(15,15,14,14,DK);l(17,15,18,14,DK);l(19,15,18,14,DK);p(15,18,DK);p(16,18,DK);p(12,17,'#e58f84');p(19,17,'#e58f84');
  r(15,27,2,2,BD);e(15.5,29.5,1.5,1,BZ);
  l(7,18,5,15,BZ);l(24,18,26,16,BZ);l(26,16,26,9,W);r(25,7,3,3,'#c9a26b');
  l(3,8,3,14,'#cfd6df');l(5,9,5,15,'#cfd6df');l(3,7,5,7,BD);
  },
  fizzle: ({p,r,e,o,l,m,mp})=>{
  const C='#efeff5',CD='#c3c3d1',HR='#8be34a',HD='#5aa82a',SK='#e7b48f',GO='#ffb347',LN='#7fd4e6',GL='#cfeef7',LQ='#e04fd0',LQL='#ff9ef2',DK='#1a1420';
  m(12,25,3,3,'#3b4a6b');m(11,28,4,2,DK);
  r(10,14,12,12,C);r(18,14,4,12,CD);r(14,14,4,4,'#4a5a8a');l(15,14,15,25,CD);p(12,20,LQ);p(19,23,GO);
  r(7,15,3,6,C);r(22,15,3,5,C);r(7,20,3,2,SK);
  r(12,6,8,7,SK);p(13,10,DK);p(18,10,DK);p(15,12,'#c48a6a');p(16,12,'#c48a6a');
  e(15.5,4,6,3,HR);p(9,3,HR);p(22,4,HR);p(11,1,HR);p(17,1,HR);p(20,2,HR);p(13,2,HD);p(18,3,HD);
  r(11,7,10,2,'#6b4a2b');r(12,7,3,2,GO);r(17,7,3,2,GO);p(13,7,LN);p(18,7,LN);
  e(25,22,3,3,GL);r(24,16,2,4,GL);r(23,15,4,1,'#8a5a2b');e(25,23,2.5,2,LQ);p(24,22,LQL);p(26,18,LQL);p(27,13,LQL);p(24,11,LQ);
  r(22,19,2,2,SK);
  },
  gloam: ({p,r,e,o,l,m,mp})=>{
  const N='#2f4a6b',ND='#1f3350',NL='#46699a',BE='#ecebe6',BD='#c9c7bd',SK='#e0a982',G='#c9a23f',LF='#3b3a46',LY='#ffd25a',LW='#fff6c4',DK='#1a1420';
  m(11,26,4,3,ND);m(10,29,5,2,DK);
  r(10,14,12,12,N);r(19,14,3,12,ND);r(10,14,2,12,NL);p(15,16,G);p(15,19,G);p(15,22,G);
  r(12,7,8,6,SK);p(13,9,DK);p(18,9,DK);r(12,8,8,1,BE);p(12,8,BE);
  e(15.5,13,4.5,4,BE);e(16.5,14,3,3,BD);p(14,11,'#b07a60');p(15,11,'#b07a60');p(16,11,'#b07a60');p(17,11,'#b07a60');
  r(11,4,10,3,ND);r(10,6,12,1,ND);r(15,4,2,2,G);
  r(7,15,3,6,N);r(22,15,3,4,N);
  r(21,17,8,9,LF);r(22,18,6,7,LY);r(23,19,2,3,LW);r(22,16,6,1,LF);p(25,15,LF);r(21,21,8,1,LF);
  p(19,20,LY);p(30,20,LY);p(25,27,LY);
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
