import { layout } from './layout.js';

const $ = id => document.getElementById(id);
const key = 'afterswing.issue-map.demo.v1';
const ids = ['fh-01', 'fh-02', 'fh-03', 'fh-04', 'fh-05', 'fh-07'];
const data = await fetch('../../../../content/wiki.json').then(r => {
  if (!r.ok) throw Error(r.status);
  return r.json();
}).catch(() => null);
if (data) start(data.categories.fh.filter(p => ids.includes(p.id)));
else {
  document.querySelectorAll('.card')[1].hidden = true;
  $('graph').replaceWith('技术卡未载入，刷新可重试。');
}

function start(points) {
  const nodes = points.map(p => ({id: p.id, label: p.name}));
  const pairs = points.flatMap(p => p.related.filter(id => ids.includes(id)).map(id => [p.id, id].sort().join(':')));
  const refs = [...new Set(pairs)].map(k => { const [from, to] = k.split(':'); return {from, to}; });
  const pair = (e,a,b) => (e.from === a && e.to === b) || (e.from === b && e.to === a);
  let draft = {roots: ['fh-05'], guesses: [{from: 'fh-05', to: 'fh-01'}], notes: {}}, selected = 'fh-03';
  try {
    const d = JSON.parse(localStorage.getItem(key));
    if (d && Array.isArray(d.roots) && Array.isArray(d.guesses) && d.notes && typeof d.notes === 'object') {
      draft = {roots: d.roots.filter(id => ids.includes(id)), guesses: d.guesses.filter(e => e && ids.includes(e.from) && ids.includes(e.to) && e.from !== e.to),
        notes: Object.fromEntries(Object.entries(d.notes).filter(([id,s]) => ids.includes(id) && typeof s === 'string'))};
    }
  } catch { /* Storage is optional; the example is usable without it. */ }
  const svg = (tag, attrs, parent) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k,v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.append(e); return e;
  };
  function render() {
    // A personal explanation can overlay an existing wiki association, but it does not turn it into a verified cause.
    const edges = [...refs.filter(r => !draft.guesses.some(e => pair(e,r.from,r.to))), ...draft.guesses.map(e => ({...e, guess:true}))];
    const placed = layout(nodes.map(n => ({...n, root:draft.roots.includes(n.id)})), edges, 340, 290);
    const pos = Object.fromEntries(placed.map(n => [n.id,n]));
    const g = $('graph'); g.replaceChildren();
    const defs = svg('defs',{},g), arrow = svg('marker',{id:'tip',viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:6,markerHeight:6,orient:'auto'},defs);
    svg('path',{d:'M0 0L8 4L0 8Z',fill:'var(--line)'},arrow);
    for (const e of edges) {
      const a = pos[e.from], b = pos[e.to], d = Math.hypot(a.x-b.x,a.y-b.y) || 1, pad = (b.r+5)/d;
      svg('line',{x1:a.x,y1:a.y,x2:b.x+(a.x-b.x)*pad,y2:b.y+(a.y-b.y)*pad,class:e.guess?'guess':'',
        'marker-end':e.guess?'url(#tip)':'none',opacity:[e.from,e.to].includes(selected)?1:.28},g);
    }
    const list = $('list'); list.replaceChildren();
    for (const n of nodes) {
      const {x,y,r} = pos[n.id], root = draft.roots.includes(n.id), current = n.id === selected;
      const node = svg('g',{transform:`translate(${x} ${y})`,tabindex:0,role:'button',class:current?'active':'',
        'aria-pressed':current,'aria-label':n.label+(root?'，可能根因':'')},g);
      svg('circle',{r:23,fill:'transparent'},node);
      if (root) svg('circle',{r:r+4,class:'ring'},node);
      svg('circle',{r,class:'dot'},node);
      svg('text',{y:r+17,'text-anchor':'middle',class:'caption'},node).textContent=n.label;
      const pick = () => { selected=n.id; render(); };
      node.onclick=pick; node.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();pick();g.querySelector('[aria-pressed=true]').focus();}};
      const edge=edges.find(e=>pair(e,selected,n.id));
      if (edge) {
        const li=document.createElement('li'), b=document.createElement('button'); b.textContent=n.label; b.onclick=pick;
        li.append(b,edge.guess ? edge.from===selected?' · 我推测当前问题会影响它':' · 我推测它会影响当前问题' : ' · 技术卡列为相关'); list.append(li);
      }
    }
    const n=nodes.find(x=>x.id===selected), root=draft.roots.includes(n.id);
    $('title').textContent=n.label; $('status').textContent=root?'可能根因（待验证）':'未标记为根因'; $('tech').href='../prototype.html#'+n.id;
    $('note').value=draft.notes[n.id]||''; $('root').textContent=root?'取消根因标记':'标为可能根因';
    $('other').replaceChildren(...nodes.filter(o=>o!==n).map(o=>new Option(o.label,o.id))); updateToggle();
  }
  function updateToggle() {
    const e=draft.guesses.find(e=>pair(e,selected,$('other').value));
    $('toggle').textContent=e?'移除这条推测':'添加我的推测';
  }
  const changed=()=>{$('receipt').textContent='有未保存的修改。';};
  $('other').onchange=updateToggle;
  $('toggle').onclick=()=>{
    const id=$('other').value, i=draft.guesses.findIndex(e=>pair(e,selected,id));
    if(i<0) draft.guesses.push({from:selected,to:id}); else draft.guesses.splice(i,1);
    render(); $('other').value=id; updateToggle(); changed();
  };
  $('root').onclick=()=>{draft.roots=draft.roots.includes(selected)?draft.roots.filter(id=>id!==selected):[...draft.roots,selected];render();changed();};
  $('note').oninput=e=>{draft.notes[selected]=e.target.value;changed();};
  $('save').onclick=()=>{try{localStorage.setItem(key,JSON.stringify(draft));$('receipt').textContent='已保存在此浏览器，不会上传。';}catch{$('receipt').textContent='浏览器不允许保存，这次修改只留在当前页面。';}};
  render();
}
