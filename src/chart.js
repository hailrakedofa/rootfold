import { trace } from './merkle.js';

// Coordinates and labels are derived strictly from validated hexadecimal hashes,
// never from a raw filename or user-provided SVG.
const x0 = 66;
const rootX = 558;
const mid = 125;
const fixed = number => Math.round(number * 100) / 100;
const short = hash => hash.slice(2, 7) + '·' + hash.slice(-4);
const point = (cx, cy, r, t) => [fixed(cx + r * Math.cos(t)), fixed(cy + r * Math.sin(t))];

export function displayOrder(tree) {
  if (!tree?.heap || tree.files.length > 12) return tree?.files ?? [];
  const names = new Map(tree.files.map(f => [tree.indices.get(f.name), f]));
  const result = [];
  function visit(i) {
    if (names.has(i)) return result.push(names.get(i));
    visit(i * 2 + 1);
    visit(i * 2 + 2);
  }
  visit(0);
  return result;
}

function leafNumber(x, y, rank, active) {
  return '<text class="reference ' + (active ? 'lit' : '') + '" text-anchor="end" x="' +
    (x - 18) + '" y="' + (y + 4) + '">' + String(rank + 1).padStart(2,'0') + '</text>';
}

function orbit(hash) {
  let lines = '';
  const phase = Number.parseInt(hash.slice(-4), 16) / 10430;
  for (let k=0; k<14; k++) {
    let d = '';
    for (let i=0; i<=110; i++) {
      const t = 2 * Math.PI * i / 110;
      const r = 43 + k * 7.6 + (k + 2) * (0.95 * Math.sin(3*t+phase) +
        0.56 * Math.cos(5*t-0.08*k) + 0.38 * Math.sin(7*t+0.04*k));
      d += (i ? 'L' : 'M') + point(rootX,mid,r,t).join(' ');
    }
    lines += '<path d="' + d + 'Z" opacity="' + fixed(0.33 - k * 0.019) + '"/>';
  }
  return '<g class="orbit">' + lines + '</g>';
}

function gem(hash) {
  const ticks = Array.from({length:32},(_,i) => {
    const t = i * Math.PI / 16;
    return 'M' + point(0,0,32,t) + 'L' + point(0,0,i%4===0?38:34,t);
  }).join('');
  return '<g transform="translate(' + rootX + ' ' + mid + ')">' +
    '<circle r="116" fill="url(#halo)"/><path d="' + ticks + '" class="ruler"/>' +
    '<circle r="26" class="ring"/><circle r="22" class="core"/>' +
    '<path class="crystal" d="M0-16 15 0 0 16-15 0Z"/>' +
    '<path class="facet" d="M0-16V16M-15 0H15M-15 0 0 7 15 0 0-7Z"/>' +
    '<circle r="2.5" fill="#f7fff7"/><text text-anchor="middle" class="root-tag" y="62">' +
    short(hash) + '</text></g>';
}

function node(x,y,kind,rank) {
  const active = kind === 'on';
  return '<g class="node ' + kind + '"' + (rank != null ? ' data-rank="' + rank + '"' : '') + '>' +
    (rank != null ? '<rect x="' + (x-55) + '" y="' + (y-12) + '" width="94" height="24" fill="transparent"/>' +
      leafNumber(x,y,rank,active) : '') +
    (active ? '<circle cx="' + x + '" cy="' + y + '" r="11" class="aura"/>' : '') +
    '<circle cx="' + x + '" cy="' + y + '" r="' + (kind==='off'?4.2:5.6) + '" class="peg"/>' +
    (kind==='sibling'?'<circle cx="' + x + '" cy="' + y + '" r="1.9" class="dot"/>':'') +
    '</g>';
}

function curve(a,b,kind) {
  const dx = (b.x - a.x) * 0.52;
  const d = 'M' + a.x + ',' + a.y + 'C' + fixed(a.x + dx) + ',' + a.y + ' ' +
    fixed(b.x - dx) + ',' + b.y + ' ' + b.x + ',' + b.y;
  return '<path d="' + d + '" class="branch ' + kind + '"/>' +
    (kind==='on' ? '<path d="' + d + '" class="flow"/>' : '');
}

function whole(tree, selected) {
  const points = new Map();
  const chosen = new Set();
  const siblings = new Set();
  let i = tree.indices.get(selected);
  while (i !== undefined) {
    chosen.add(i);
    if (!i) break;
    siblings.add(i%2 ? i+1 : i-1);
    i = Math.floor((i-1)/2);
  }
  const depth = Math.ceil(Math.log2(tree.files.length));
  const count = tree.files.length;
  let rank = 0;
  function visit(i,d) {
    const point = {};
    if (i >= count-1) {
      const margin = Math.max(11, 51 - count*4);
      point.x = x0;
      point.y = fixed(margin + rank * (2*mid-2*margin)/(count-1));
      point.rank = rank++;
    } else {
      const left = visit(2*i+1,d+1), right = visit(2*i+2,d+1);
      point.x = fixed(rootX - (rootX-x0)*d/depth);
      point.y = i === 0 ? mid : fixed((left.y+right.y)/2);
    }
    points.set(i,point);
    return point;
  }
  visit(0,0);
  let bars = '', pegs = '';
  for (const [index,p] of points) {
    if (!index) continue;
    const kind = chosen.has(index) ? 'on' : siblings.has(index) ? 'sibling' : 'off';
    bars += curve(p,points.get(Math.floor((index-1)/2)),kind);
    pegs += node(p.x,p.y,kind,p.rank);
  }
  return bars + pegs;
}

function condensed(path) {
  const depth = path.length-1;
  let bars = '', pegs = '';
  let prev = { x:x0, y:mid };
  if (depth === 0) {
    return curve(prev,{x:rootX,y:mid},'on') + node(x0,mid,'on',0) +
      '<text class="reference" text-anchor="middle" x="290" y="98">LEAF = ROOT</text>';
  }
  for (let i=0; i<depth; i++) {
    const x = fixed(x0+(rootX-x0)*(i+1)/depth);
    const next = {x,y:mid};
    const sibling = {x:prev.x,y:i%2===0?49:202};
    bars += curve(sibling,next,'sibling') + curve(prev,next,'on');
    pegs += node(prev.x,mid,'on') + node(sibling.x,sibling.y,'sibling') +
      '<text class="reference" text-anchor="middle" x="' + sibling.x + '" y="' +
      (sibling.y < mid ? 28 : 230) + '">H' + (i+1) + '</text>';
    prev = next;
  }
  return bars + pegs;
}

export function chart(tree, row) {
  const proof = tree.proofFor(row.name).proof;
  const path = trace(row.actual || row.expected,proof);
  const root = path.at(-1);
  const showWhole = tree.heap && tree.files.length > 1 && tree.files.length <= 12;
  return '<svg viewBox="0 0 670 250" role="img" focusable="false" aria-label="' +
    (row.status==='changed'?'Different calculated root':'Merkle inclusion path') +
    ' with ' + proof.length + ' sibling hashes">' +
    '<defs><radialGradient id="halo"><stop stop-color="currentColor" stop-opacity=".26"/>' +
    '<stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs>' +
    orbit(root) + (showWhole ? whole(tree,row.name) : condensed(path)) + gem(root) + '</svg>';
}
