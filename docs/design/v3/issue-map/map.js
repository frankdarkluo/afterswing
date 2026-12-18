import { layout } from './layout.js';

const $ = id => document.getElementById(id);
const key = 'afterswing.issue-map.demo.v1';
const ids = ['fh-01', 'fh-02', 'fh-03', 'fh-04', 'fh-05', 'fh-07'];
const data = await fetch('../../../../content/wiki/wiki.json').then(r => {
  if (!r.ok) throw Error(r.status);
  return r.json();
}).catch(() => null);
if (data) start(data.categories.fh.filter(p => ids.includes(p.id)));
else {
  $('graph').replaceWith('技术卡未载入，刷新可重试。');
}

function start(points) {
  const nodes = points.map(p => ({id: p.id, label: p.name}));
  const pairs = points.flatMap(p => p.related.filter(id => ids.includes(id)).map(id => [p.id, id].sort().join(':')));
  const refs = [...new Set(pairs)].map(k => { const [from, to] = k.split(':'); return {from, to}; });
  const pair = (e,a,b) => (e.from === a && e.to === b) || (e.from === b && e.to === a);
  let roots = ['fh-05'], guesses = [{from: 'fh-05', to: 'fh-01'}];
  try {
    const d = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(d?.roots) && Array.isArray(d.guesses)) {
      roots = d.roots.filter(id => ids.includes(id));
      guesses = d.guesses.filter(e => e && ids.includes(e.from) && ids.includes(e.to) && e.from !== e.to);
    }
  } catch { /* Storage is optional; the example is usable without it. */ }
  const svg = (tag, attrs, parent) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k,v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.append(e); return e;
  };
  // A personal explanation can overlay an existing wiki association, but it does not turn it into a verified cause.
  const edges = [...refs.filter(r => !guesses.some(e => pair(e,r.from,r.to))), ...guesses.map(e => ({...e, guess:true}))];
  const placed = layout(nodes.map(n => ({...n, root:roots.includes(n.id)})), edges, 340, 290);
  const pos = Object.fromEntries(placed.map(n => [n.id,n]));
  const g = $('graph');
  const defs = svg('defs',{},g), arrow = svg('marker',{id:'tip',viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:6,markerHeight:6,orient:'auto'},defs);
  svg('path',{d:'M0 0L8 4L0 8Z',fill:'var(--line)'},arrow);
  const lines = edges.map(e => {
    const a = pos[e.from], b = pos[e.to], d = Math.hypot(a.x-b.x,a.y-b.y) || 1, pad = (b.r+5)/d;
    return svg('line',{x1:a.x,y1:a.y,x2:b.x+(a.x-b.x)*pad,y2:b.y+(a.y-b.y)*pad,class:e.guess?'guess':'',
      'marker-end':e.guess?'url(#tip)':'none'},g);
  });
  const buttons = nodes.map(n => {
    const {x,y,r} = pos[n.id], root = roots.includes(n.id);
    const neighbours = nodes.filter(other => edges.some(e => pair(e,n.id,other.id))).map(other => other.label);
    const node = svg('g',{transform:`translate(${x} ${y})`,tabindex:0,role:'button',
      'aria-label':n.label+(root?'，可能根因':'')+(neighbours.length?'；相连：'+neighbours.join('、'):'')},g);
    svg('circle',{r:23,fill:'transparent'},node);
    if (root) svg('circle',{r:r+4,class:'ring'},node);
    svg('circle',{r,class:'dot'},node);
    svg('text',{y:r+17,'text-anchor':'middle',class:'caption'},node).textContent=n.label;
    node.onclick = () => select(n.id);
    node.onkeydown = e => { if (e.key===' ' || e.key==='Enter') { e.preventDefault(); select(n.id); } };
    return node;
  });
  function select(id) {
    buttons.forEach((b,i) => {
      const current = nodes[i].id === id;
      b.classList.toggle('active',current); b.setAttribute('aria-pressed',current);
    });
    lines.forEach((line,i) => line.setAttribute('opacity',[edges[i].from,edges[i].to].includes(id)?1:.28));
  }
  select('fh-03');
}
