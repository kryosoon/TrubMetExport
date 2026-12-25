import {writeFileSync,mkdirSync,readFileSync,unlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';
const dir=join(dirname(fileURLToPath(import.meta.url)),'public','assets');
mkdirSync(dir,{recursive:true});
const defs="<defs>\n<linearGradient id=\"metal\" x1=\"0\" y1=\"0\" x2=\"0.12\" y2=\"1\" gradientUnits=\"objectBoundingBox\">\n<stop stop-color=\"#313c44\"/><stop offset=\".13\" stop-color=\"#86949d\"/><stop offset=\".24\" stop-color=\"#c2cbd0\"/><stop offset=\".39\" stop-color=\"#77858e\"/><stop offset=\".61\" stop-color=\"#47545e\"/><stop offset=\".85\" stop-color=\"#252e36\"/><stop offset=\"1\" stop-color=\"#46515a\"/>\n</linearGradient>\n<linearGradient id=\"rim\" x1=\"0\" y1=\"0\" x2=\".8\" y2=\"1\"><stop stop-color=\"#d8dfe1\"/><stop offset=\".35\" stop-color=\"#84949d\"/><stop offset=\".7\" stop-color=\"#4a5962\"/><stop offset=\"1\" stop-color=\"#a4b0b6\"/></linearGradient>\n<radialGradient id=\"inside\" cx=\".65\" cy=\".35\" r=\".8\"><stop stop-color=\"#10171c\"/><stop offset=\".66\" stop-color=\"#1e2930\"/><stop offset=\"1\" stop-color=\"#52616a\"/></radialGradient>\n<linearGradient id=\"poly\" x1=\"0\" y1=\"0\" x2=\".1\" y2=\"1\"><stop stop-color=\"#242b30\"/><stop offset=\".22\" stop-color=\"#60686d\"/><stop offset=\".4\" stop-color=\"#343c42\"/><stop offset=\"1\" stop-color=\"#171d22\"/></linearGradient>\n</defs>"; 
const grid="<defs><pattern id=\"grid\" width=\"32\" height=\"32\" patternUnits=\"userSpaceOnUse\"><path d=\"M32 0H0V32\" fill=\"none\" stroke=\"#84949c\" stroke-opacity=\".16\" stroke-width=\"1\"/></pattern><linearGradient id=\"fade\"><stop stop-color=\"#1b242b\" stop-opacity=\"0\"/><stop offset=\".4\" stop-color=\"#1b242b\" stop-opacity=\".1\"/><stop offset=\"1\" stop-color=\"#1b242b\" stop-opacity=\"0\"/></linearGradient></defs>"; 
function pipe(x,y,rx,ry,dx,dy,poly=false){
 const n=v=>Number(v.toFixed(1));
 return `<g><path d="M${x} ${y-ry} L${x+dx} ${y+dy-ry} A${rx} ${ry} 0 0 1 ${x+dx} ${y+dy+ry} L${x} ${y+ry} Z" fill="url(#${poly?'poly':'metal'})" stroke="#303a42" stroke-width="1.2"/>
 <path d="M${n(x+rx*.25)} ${n(y-ry*.88)} L${n(x+dx+rx*.25)} ${n(y+dy-ry*.88)}" stroke="#e2e8e9" opacity=".27" stroke-width="1.6"/>
 <ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#rim)" stroke="#64737d" stroke-width="1"/>
 <ellipse cx="${x}" cy="${y}" rx="${n(rx*.76)}" ry="${n(ry*.80)}" fill="url(#inside)" stroke="#29343b" stroke-width="1"/>
 <path d="M${n(x-rx*.74)} ${n(y+ry*.12)} A${n(rx*.76)} ${n(ry*.80)} 0 0 0 ${n(x+rx*.65)} ${n(y+ry*.43)}" fill="none" stroke="#75828a" opacity=".55"/></g>`;
}
function save(name,w,h,content,extra=''){writeFileSync(join(dir,name),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${defs}${extra}${content}</svg>`)}
let hero='<rect width="760" height="370" fill="url(#grid)"/><g fill="none" stroke="#a2adb2" stroke-opacity=".35"><circle cx="470" cy="186" r="142" stroke-dasharray="3 7"/><path d="M250 305L724 80 M278 329L750 103" stroke-dasharray="5 6"/></g>';
for(const p of [[384,133,38,56,255,-80],[470,169,38,56,255,-80],[298,169,38,56,255,-80],[340,237,38,56,255,-80],[426,274,38,56,255,-80],[512,238,38,56,235,-74]]) hero+=pipe(...p);
hero+='<g fill="#a7b1b6" font-family="monospace" font-size="10" letter-spacing="1"><text x="28" y="343">PIPE SYSTEMS / 01</text><text x="626" y="345">SECTION A–A</text></g>';
save('hero-pipes.svg',760,370,hero,grid);
const shadow='<ellipse cx="185" cy="157" rx="128" ry="13" fill="#1e2930" opacity=".12"/>';
const positions=[[150,66,23,35,132,-32],[105,111,23,35,132,-32],[193,111,23,35,132,-32]];
save('pipe-steel.svg',360,190,shadow+positions.map(p=>pipe(...p)).join(''));
save('pipe-polymer.svg',360,190,shadow+positions.map(p=>pipe(...p,true)).join(''));
function square(x,y){return `<g><path d="M${x} ${y} l110 -43 42 19 -110 44Z" fill="#a5b0b6" stroke="#58656d"/><path d="M${x+42} ${y+20} l110 -44 v42 l-110 44Z" fill="url(#metal)" stroke="#52616a"/><path d="M${x} ${y} l42 20 v42 l-42 -20Z" fill="url(#rim)" stroke="#53616a"/><path d="M${x+7} ${y+11} l28 13 v29 l-28 -13Z" fill="url(#inside)"/></g>`}
save('pipe-profile.svg',360,190,shadow+square(131,50)+square(82,97)+square(171,97));

