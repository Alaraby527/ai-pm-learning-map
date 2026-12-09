/**
 * build_library.mjs — 把合并进来的两个自有仓库生成为站内资料库 dist/library/
 *
 *   data/vendor/wiki.json             AIPM-Wiki 197 篇全文（CC BY-NC-SA 4.0）
 *   data/vendor/notes.json            方法论笔记 15 篇
 *   data/vendor/study-plan.json       12 周 84 个任务
 *   data/vendor/interview.json        20 道面试题 + 参考答案
 *   data/vendor/self-assessment.json  15 道能力自测
 *   data/vendor/knowledge.json        10 张知识卡
 *
 * 全部静态预渲染，禁用 JS 也能读；JS 只负责筛选、自测计分和打卡。
 * 也被 build.mjs 引用：wikiLocalHref(url) 把维基外链映射到站内全文。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markdown } from './markdown.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const V = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'vendor', f), 'utf8'));
const OUT = path.join(ROOT, 'dist', 'library');

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

const WIKI = V('wiki.json');
const NOTES = V('notes.json');
const PLAN = V('study-plan.json');
const IV = V('interview.json');
const AS = V('self-assessment.json');
const KN = V('knowledge.json');
const CURR = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'curriculum.json'), 'utf8'));
const CONTENT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'content', 'modules.json'), 'utf8')).modules;
const PRAC = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'practice.json'), 'utf8'));

export const SECTIONS = {
  '00-roadmap': { title: '学习路线', desc: '岗位全貌、能力模型、转型路径' },
  '01-ai-basics': { title: 'AI 基础', desc: '大模型原理、机器学习、Prompt 工程' },
  '02-pm-skills': { title: 'PM 技能', desc: 'PRD、评测、数据标注、成本、运营' },
  '03-case-studies': { title: '案例拆解', desc: '对话助手、AIGC、搜索推荐、垂直行业' },
  '04-interview': { title: '面试', desc: '概念题、产品设计、案例分析、面经' },
  '05-resources': { title: '资源', desc: '书籍、课程、博客、工具' },
};

/* ---------- 文档索引 ---------- */
const docId = p => 'w-' + p.replace(/\.md$/, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
const WDOCS = WIKI.docs.map(d => ({ ...d, id: docId(d.path), kind: 'wiki' }));
const BY_PATH = Object.fromEntries(WDOCS.map(d => [d.path, d]));
const NDOCS = NOTES.notes.map((n, i) => ({ ...n, id: 'n-' + String(i + 1).padStart(2, '0'), kind: 'note' }));

/** 按完整路径或后缀匹配维基文档（学习计划里有的只写了子目录路径） */
function findWiki(p) {
  if (!p) return null;
  const clean = p.replace(/^\.?\//, '').replace(/#.*$/, '');
  if (BY_PATH[clean]) return BY_PATH[clean];
  if (BY_PATH[clean + 'README.md']) return BY_PATH[clean + 'README.md'];
  if (BY_PATH[clean + '/README.md']) return BY_PATH[clean + '/README.md'];
  const hits = WDOCS.filter(d => d.path.endsWith('/' + clean));
  return hits.length === 1 ? hits[0] : null;
}

/** 维基 GitHub 链接 → 站内页面（相对于站点根目录），找不到返回 null */
export function wikiLocalHref(url) {
  const m = String(url).match(/AIPM-Wiki\/(?:blob|tree)\/main\/docs\/(.+)$/);
  if (!m) return null;
  const d = findWiki(decodeURIComponent(m[1]));
  return d ? `library/doc/${d.id}.html` : null;
}

/** 相对路径图片 → 源仓库 raw 地址（站内没有图片文件） */
function imageFor(fromPath, kind) {
  return href => {
    if (/^(https?:|data:|\/\/)/i.test(href)) return href;
    const base = kind === 'wiki'
      ? 'https://raw.githubusercontent.com/archlizheng/AIPM-Wiki/main/docs/'
      : 'https://raw.githubusercontent.com/Alaraby527/ai-pm-methodology-notes/main/';
    const dir = path.posix.dirname(fromPath);
    const target = dir && dir !== '.' ? path.posix.normalize(path.posix.join(dir, href)) : href;
    return base + target.split('/').map(encodeURIComponent).join('/');
  };
}

/** 文档内的相对 .md 链接 → 站内页面 */
function linkFor(fromPath) {
  return href => {
    if (/^(https?:|mailto:|#)/i.test(href)) return href;
    const [p, hash] = href.split('#');
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), p));
    const d = findWiki(target) || findWiki(p);
    return d ? `${d.id}.html${hash ? '#' + hash : ''}` : href;
  };
}

/* ---------- 页面骨架 ---------- */
const NAV = [
  ['index', '全部资料', '▦'],
  ['plan', '12 周计划', '◷'],
  ['practice', '练习场', '✎'],
  ['interview', '面试题库', '?'],
  ['assess', '能力自测', '◎'],
  ['cards', '知识卡', '◇'],
];

function page({ title, depth = 0, active, body, script = '' }) {
  const up = depth ? '../' : '';
  const nav = NAV.map(([k, t, ic]) =>
    `<a class="lnav-item${k === active ? ' on' : ''}" href="${up}${k}.html"><span class="lnav-ic">${ic}</span>${t}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} · AI 产品经理学习地图</title>
<link rel="stylesheet" href="${up}lib.css">
</head>
<body>
<header class="ltop">
  <div class="ltop-in">
    <a class="brand" href="${up}../index.html"><span class="brand-dot"></span>AI PM 学习地图</a>
    <nav class="ltop-nav">
      <a href="${up}../index.html">闯关地图</a>
      <a class="on" href="${up}index.html">资料库</a>
    </nav>
  </div>
</header>
<div class="lshell">
  <aside class="lnav">${nav}</aside>
  <main class="lmain">
${body}
  </main>
</div>
<footer class="lfoot">
  知识库全文来自 <a href="https://github.com/archlizheng/AIPM-Wiki" target="_blank" rel="noopener">archlizheng/AIPM-Wiki</a>（CC BY-NC-SA 4.0，非商用、署名、相同方式共享），
  经 <a href="https://github.com/Alaraby527/aipm-learning-assistant" target="_blank" rel="noopener">Alaraby527/aipm-learning-assistant</a> 整理；
  方法论笔记来自 <a href="https://github.com/Alaraby527/ai-pm-methodology-notes" target="_blank" rel="noopener">Alaraby527/ai-pm-methodology-notes</a>。
</footer>
${script ? `<script>${script}</script>` : ''}
</body>
</html>
`;
}

const secHead = (eyebrow, title, sub) =>
  `<div class="lhead"><div class="lhead-eb">${esc(eyebrow)}</div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;

const excerpt = md => md.replace(/```[\s\S]*?```/g, '').replace(/^#.*$/gm, '').replace(/^\s*>.*$/gm, '')
  .replace(/\|.*\|/g, '').replace(/[*_`>#\-\[\]()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);

/* ---------- 资料库首页：分类 Tab + 卡片网格 ---------- */
function buildIndex() {
  const cats = [...Object.entries(SECTIONS).map(([k, v]) => [k, v.title, WDOCS.filter(d => d.section === k).length]),
    ['notes', '方法论笔记', NDOCS.length]];
  const tabs = `<button class="ltab on" data-f="all">全部 <i>${WDOCS.length + NDOCS.length}</i></button>`
    + cats.map(([k, t, n]) => `<button class="ltab" data-f="${k}">${esc(t)} <i>${n}</i></button>`).join('');
  const card = d => {
    const sec = d.kind === 'note' ? 'notes' : d.section;
    const tag = d.kind === 'note' ? '方法论笔记' : SECTIONS[d.section]?.title;
    const mins = Math.max(1, Math.round(d.chars / 500));
    return `<a class="dcard" data-sec="${sec}" href="doc/${d.id}.html">`
      + `<div class="dcard-t">${esc(d.title)}</div>`
      + `<div class="dcard-d">${esc(excerpt(d.markdown))}</div>`
      + `<div class="dcard-m"><span class="lv">${tag}</span><span>约 ${mins} 分钟</span></div></a>`;
  };
  const quick = [
    ['plan.html', '12 周计划', `${PLAN.meta.tasks} 个每日任务，按周打卡`],
    ['interview.html', '面试题库', `${IV.questions.length} 道高频题，带参考答案与追问`],
    ['assess.html', '能力自测', `${AS.questions.length} 题五维自评，给出补强清单`],
    ['cards.html', '知识卡', `${KN.cards.length} 张核心概念速记卡`],
  ].map(([h, t, d]) => `<a class="qcard" href="${h}"><b>${t}</b><span>${d}</span><i>→</i></a>`).join('');

  const body = secHead('LIBRARY', '资料库', `知识库 ${WDOCS.length} 篇全文 + 方法论笔记 ${NDOCS.length} 篇，全部站内阅读。`)
    + `<div class="qgrid">${quick}</div>`
    + `<div class="lsearch"><input id="q" type="search" placeholder="搜索标题，例如：评测集、RAG、PRD"></div>`
    + `<div class="ltabs">${tabs}</div>`
    + `<div class="dgrid" id="grid">${[...NDOCS, ...WDOCS].map(card).join('')}</div>`
    + `<p class="lempty" id="empty" hidden>没有匹配的文档。</p>`;
  const script = `
let F='all';const q=document.getElementById('q');
function apply(){const k=q.value.trim().toLowerCase();let n=0;
document.querySelectorAll('.dcard').forEach(c=>{const ok=(F==='all'||c.dataset.sec===F)&&(!k||c.textContent.toLowerCase().includes(k));c.hidden=!ok;if(ok)n++;});
document.getElementById('empty').hidden=n>0;}
document.querySelectorAll('.ltab').forEach(b=>b.addEventListener('click',()=>{F=b.dataset.f;document.querySelectorAll('.ltab').forEach(x=>x.classList.toggle('on',x===b));apply();}));
q.addEventListener('input',apply);
const h=location.hash.slice(1);if(h){const b=document.querySelector('.ltab[data-f="'+h+'"]');if(b)b.click();}`;
  return page({ title: '资料库', active: 'index', body, script });
}

/* ---------- 单篇文档 ---------- */
function buildDoc(d, prev, next) {
  const { html, toc } = markdown(d.markdown, { link: d.kind === 'wiki' ? linkFor(d.path) : undefined, image: imageFor(d.path, d.kind) });
  const crumb = d.kind === 'note'
    ? `<a href="../index.html#notes">方法论笔记</a>`
    : `<a href="../index.html#${d.section}">${esc(SECTIONS[d.section]?.title || d.section)}</a>`;
  const src = d.kind === 'note'
    ? `来源：<a href="https://github.com/Alaraby527/ai-pm-methodology-notes/blob/main/${encodeURIComponent(d.file)}" target="_blank" rel="noopener">ai-pm-methodology-notes / ${esc(d.file)}</a>`
    : `来源：<a href="https://github.com/archlizheng/AIPM-Wiki/blob/main/docs/${esc(d.path)}" target="_blank" rel="noopener">AIPM-Wiki / ${esc(d.path)}</a> · CC BY-NC-SA 4.0`;
  const tocHtml = toc.length > 2
    ? `<nav class="dtoc"><div class="dtoc-h">本页目录</div>${toc.map(t => `<a class="l${t.level}" href="#${esc(t.id)}">${esc(t.text)}</a>`).join('')}</nav>` : '';
  const pn = (x, lab) => x ? `<a href="${x.id}.html"><span>${lab}</span>${esc(x.title)}</a>` : '<span></span>';
  const body = `<div class="crumb"><a href="../index.html">资料库</a> / ${crumb}</div>
<div class="dwrap"><article class="prose">${html}
<div class="dsrc">${src}</div>
<div class="pn">${pn(prev, '上一篇')}${pn(next, '下一篇')}</div></article>${tocHtml}</div>`;
  return page({ title: d.title, depth: 1, active: 'index', body });
}

/* ---------- 12 周计划 ---------- */
function buildPlan() {
  const phases = { 1: '第一阶段 · 系统学习', 2: '第二阶段 · 面试冲刺' };
  let lastPhase = 0;
  const weeks = PLAN.weeks.map(w => {
    let ph = '';
    if (w.phase !== lastPhase) { ph = `<h2 class="phase">${esc(phases[w.phase] || '阶段 ' + w.phase)}</h2>`; lastPhase = w.phase; }
    const tasks = w.tasks.map((t, i) => {
      const id = `w${w.weekIndex}-${i}`;
      const files = (t.files || []).map(f => {
        const d = findWiki(f);
        return d ? `<a href="doc/${d.id}.html">${esc(d.title)}</a>` : `<span>${esc(f)}</span>`;
      }).join('');
      return `<li class="task" data-id="${id}"><button class="tchk" aria-label="标记完成"></button>`
        + `<div class="tbody"><div class="tt"><b>${esc(t.day)}</b>${esc(t.title)}</div>`
        + `<div class="td">${esc(t.description)}</div>`
        + (files ? `<div class="tf">${files}</div>` : '')
        + (t.output ? `<div class="to">产出：${esc(t.output)}</div>` : '') + `</div></li>`;
    }).join('');
    return ph + `<section class="week"><div class="week-h"><div><h3>${esc(w.title)}</h3><p>${esc(w.subtitle)}</p></div>`
      + `<span class="week-n" data-w="${w.weekIndex}">0 / ${w.tasks.length}</span></div><ol class="tasks">${tasks}</ol></section>`;
  }).join('');
  const deliv = PLAN.deliverables.map(x => `<li><b>${esc(x.title)}</b>${esc(x.description)}</li>`).join('');
  const body = secHead('12-WEEK PLAN', '12 周学习计划', `${PLAN.meta.tasks} 个每日任务，链接直达站内全文。勾选记录在本机浏览器。`)
    + `<div class="pbar"><div class="pbar-t"><i id="pfill"></i></div><span id="ptxt">0 / ${PLAN.meta.tasks}</span></div>`
    + weeks + `<section class="week"><div class="week-h"><div><h3>第一阶段交付物</h3><p>前 8 周结束时应该拿得出手的东西</p></div></div><ul class="deliv">${deliv}</ul></section>`;
  const script = `
const K='ai-pm-learning-map:plan:v1';let S={};try{S=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
function paint(){let n=0,t=0;const per={};
document.querySelectorAll('.task').forEach(el=>{const on=!!S[el.dataset.id];el.classList.toggle('done',on);t++;if(on)n++;
const w=el.dataset.id.split('-')[0].slice(1);per[w]=per[w]||[0,0];per[w][1]++;if(on)per[w][0]++;});
document.querySelectorAll('.week-n').forEach(x=>{const p=per[x.dataset.w];if(p)x.textContent=p[0]+' / '+p[1];x.classList.toggle('full',p&&p[0]===p[1]);});
document.getElementById('pfill').style.width=(t?n/t*100:0)+'%';document.getElementById('ptxt').textContent=n+' / '+t;}
document.querySelectorAll('.tchk').forEach(b=>b.addEventListener('click',()=>{const id=b.closest('.task').dataset.id;
if(S[id])delete S[id];else S[id]=new Date().toISOString();try{localStorage.setItem(K,JSON.stringify(S))}catch(e){}paint();}));
paint();`;
  return page({ title: '12 周计划', active: 'plan', body, script });
}

/* ---------- 面试题库 ---------- */
function buildInterview() {
  const cats = [...new Set(IV.questions.map(q => q.category))];
  const tabs = `<button class="ltab on" data-f="all">全部 <i>${IV.questions.length}</i></button>`
    + cats.map(c => `<button class="ltab" data-f="${esc(c)}">${esc(c)} <i>${IV.questions.filter(q => q.category === c).length}</i></button>`).join('');
  const qs = IV.questions.map(q => {
    const a = q.answer || {};
    const table = a.table ? `<div class="tbl"><table><thead><tr>${a.table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>`
      + `<tbody>${a.table.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    const secs = (a.bodySections || []).map(s => `<h4>${esc(s.heading)}</h4><p>${esc(s.content).replace(/\n/g, '<br>')}</p>`).join('');
    const fu = (a.followUps || []).length ? `<h4>面试官可能追问</h4><ul class="fu">${a.followUps.map(f => `<li><b>${esc(f.question)}</b>${esc(f.answer)}</li>`).join('')}</ul>` : '';
    const rel = (a.relatedReadings || []).map(r => { const d = findWiki(typeof r === 'string' ? r : r.path); return d ? `<a href="doc/${d.id}.html">${esc(d.title)}</a>` : ''; }).filter(Boolean).join('');
    return `<details class="iq" data-cat="${esc(q.category)}"><summary><span class="iq-n">${String(q.number).padStart(2, '0')}</span>`
      + `<span class="iq-t">${esc(q.question)}</span><span class="iq-m">${esc(q.priority)} · ${esc(q.category)}</span></summary>`
      + `<div class="iq-a">`
      + (a.keyPoints ? `<div class="kp"><b>考察点</b><ul>${a.keyPoints.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>` : '')
      + (a.answerSummary ? `<p class="sum">${esc(a.answerSummary)}</p>` : '')
      + table + secs + fu + (rel ? `<div class="rel"><b>延伸阅读</b>${rel}</div>` : '') + `</div></details>`;
  }).join('');
  const prin = IV.principles.map(p => `<li><b>${esc(p.title)}</b>${esc(p.description)}</li>`).join('');
  const exp = IV.experiences.map(e => `<section class="week"><div class="week-h"><div><h3>${esc(e.company)} · ${esc(e.position)}</h3><p>${esc(e.date || '')}</p></div></div>`
    + (e.rounds || []).map(r => `<div class="round"><b>${esc(r.round)}</b><span>${esc(r.content)}</span><ul>${(r.questions || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('') + `</section>`).join('');
  const body = secHead('INTERVIEW', '面试题库', `${IV.questions.length} 道高频题。先自己想 2 分钟，再点开看参考答案。`)
    + `<section class="week"><div class="week-h"><div><h3>刷题原则</h3></div></div><ul class="deliv">${prin}</ul></section>`
    + `<div class="ltabs">${tabs}</div><div class="iqs">${qs}</div>`
    + (exp ? `<h2 class="phase">面经</h2>${exp}` : '');
  const script = `document.querySelectorAll('.ltab').forEach(b=>b.addEventListener('click',()=>{const f=b.dataset.f;
document.querySelectorAll('.ltab').forEach(x=>x.classList.toggle('on',x===b));
document.querySelectorAll('.iq').forEach(q=>q.hidden=!(f==='all'||q.dataset.cat===f));}));`;
  return page({ title: '面试题库', active: 'interview', body, script });
}

/* ---------- 能力自测 ---------- */
function buildAssess() {
  const dims = AS.dimensions;
  const qs = AS.questions.map(q => `<fieldset class="aq" data-dim="${esc(q.dimension)}"><legend><span>${String(q.number).padStart(2, '0')}</span>${esc(q.title)}</legend>`
    + q.options.map(o => `<label><input type="radio" name="${esc(q.id)}" value="${o.score}"><span class="k">${esc(o.label)}</span><span>${esc(o.text)}</span></label>`).join('')
    + `</fieldset>`).join('');
  const levels = AS.llmLevels.map(l => `<div class="llm"><div class="llm-h"><b>${esc(l.title)}</b><span>${esc(l.subtitle)}</span></div><p>${esc(l.description)}</p><ul>${l.criteria.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>`).join('');
  const port = AS.portfolio.map(p => `<li><b>${esc(p.title)}</b>${esc(p.description)}</li>`).join('');
  const dimMeta = dims.map(d => ({ id: d.id, name: d.name, pass: d.passLine, excellent: d.excellentLine, max: AS.questions.filter(q => q.dimension === d.id).length * 4 }));
  const comments = {};
  for (const [dim, lv] of Object.entries(AS.dimensionComments)) {
    comments[dim] = {};
    for (const [k, v] of Object.entries(lv)) comments[dim][k] = {
      label: v.label, comment: v.comment,
      links: (v.suggestions || []).flatMap(s => (s.files || []).map(f => { const d = findWiki(f); return d ? { t: d.title, h: `doc/${d.id}.html` } : null; })).filter(Boolean),
    };
  }
  const body = secHead('SELF ASSESSMENT', '能力自测', `${AS.questions.length} 题，覆盖五个维度。按真实情况选，结果会给出每个维度该读哪几篇。`)
    + `<form id="af">${qs}<button type="submit" class="lbtn">查看结果</button><p class="lhint" id="ahint"></p></form>`
    + `<div id="ares" hidden></div>`
    + `<h2 class="phase">大模型能力三级</h2><div class="llms">${levels}</div>`
    + `<h2 class="phase">作品集自查清单</h2><section class="week"><ul class="deliv">${port}</ul></section>`;
  const script = `
const DIMS=${JSON.stringify(dimMeta).replace(/</g, '\\u003c')};const CM=${JSON.stringify(comments).replace(/</g, '\\u003c')};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
document.getElementById('af').addEventListener('submit',e=>{e.preventDefault();
const sc={};let miss=0;document.querySelectorAll('.aq').forEach(f=>{const c=f.querySelector('input:checked');if(!c){miss++;return;}sc[f.dataset.dim]=(sc[f.dataset.dim]||0)+Number(c.value);});
if(miss){document.getElementById('ahint').textContent='还有 '+miss+' 题没选';return;}
document.getElementById('ahint').textContent='';
const lv=s=>s<=5?'below':s<=7?'pass':s<=9?'good':'excellent';
const html=DIMS.map(d=>{const s=sc[d.id]||0;const k=lv(s);const c=(CM[d.id]||{})[k]||{};
return '<div class="ares-d" data-lv="'+k+'"><div class="ares-h"><b>'+esc(d.name)+'</b><span>'+s+' / '+d.max+' · '+esc(c.label||k)+'</span></div>'
+'<div class="ares-t"><i style="width:'+(s/d.max*100)+'%"></i></div><p>'+esc(c.comment||'')+'</p>'
+((c.links||[]).length?'<div class="rel"><b>建议阅读</b>'+c.links.map(l=>'<a href="'+l.h+'">'+esc(l.t)+'</a>').join('')+'</div>':'')+'</div>';}).join('');
const r=document.getElementById('ares');r.innerHTML='<h2 class="phase">自测结果</h2>'+html;r.hidden=false;r.scrollIntoView({behavior:'smooth'});
try{localStorage.setItem('ai-pm-learning-map:assess:v1',JSON.stringify({at:new Date().toISOString(),scores:sc}))}catch(e){}});`;
  return page({ title: '能力自测', active: 'assess', body, script });
}

/* ---------- 知识卡 ---------- */
function buildCards() {
  const cards = KN.cards.map(c => `<article class="kcard"><div class="kcard-c">${esc(c.category)}</div><h3>${esc(c.title)}</h3>`
    + `<p class="sum">${esc(c.summary)}</p>`
    + c.sections.map(s => `<h4>${esc(s.heading)}</h4><p>${esc(s.content).replace(/\n/g, '<br>')}</p>`).join('')
    + (c.keyPoints?.length ? `<div class="kp"><b>要点</b><ul>${c.keyPoints.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>` : '')
    + `</article>`).join('');
  const kmap = KN.map.map(top =>
    `<section class="week"><div class="week-h"><div><h3>${esc(top.label)}</h3><p>${esc(top.category)}</p></div></div>`
    + `<ul class="kmap">${(top.children || []).map(ch => {
        const d = findWiki(ch.docPath);
        return `<li>${d ? `<a href="doc/${d.id}.html">${esc(ch.label)}</a>`
          : `<span class="kmap-txt">${esc(ch.label)}</span>`}</li>`;
      }).join('')}</ul></section>`).join('');
  const resCols = (KN.resources || []).map(g =>
    `<section class="week"><div class="week-h"><div><h3>${esc(g.name)}</h3></div></div>`
    + `<div class="res-cols">${(g.items || []).map(it => {
        const m = String(it.description || '').match(/([\w./-]+\.md)/);
        const d = m && findWiki(m[1]);
        const desc = d && m
          ? esc(it.description).replace(esc(m[1]), `<a href="doc/${d.id}.html">${esc(d.title)}</a>`)
          : esc(it.description);
        return `<div class="res-item"><b>${esc(it.name)}</b><span>${desc}</span>`
          + (it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">链接</a>` : '') + `</div>`;
      }).join('')}</div></section>`).join('');
  const body = secHead('KNOWLEDGE CARDS', '知识卡', `${KN.cards.length} 张核心概念卡，适合面试前快速过一遍。`) + `<div class="kgrid">${cards}</div>`
    + `<h2 class="phase">知识地图</h2><p class="lhint" style="color:var(--text-3);margin-bottom:var(--s3)">按板块索引到站内全文，点条目直达文档。</p>${kmap}`
    + (resCols ? `<h2 class="phase">工具与资源</h2>${resCols}` : '');
  return page({ title: '知识卡', active: 'cards', body });
}

/* ---------- 练习场：检索练习 + 间隔重复 + 费曼技巧 + 情境迁移 ---------- */
function srsItems() {
  const items = [];
  for (const s of [...CURR.stages].sort((a, b) => a.order - b.order))
    for (const m of s.modules) {
      const c = CONTENT[m.id];
      items.push({ id: 'm:' + m.id, kind: 'mod', stage: s.order, title: m.title,
        a: c ? c.core : '', eg: c ? c.example : '' });
    }
  for (const c of KN.cards)
    items.push({ id: 'c:' + c.id, kind: 'card', stage: -1, title: c.title, a: c.summary, kp: c.keyPoints || [] });
  return items;
}

function buildPractice() {
  const items = srsItems();
  const itemsJson = JSON.stringify(items).replace(/</g, '\\u003c');
  const scenJson = JSON.stringify(PRAC.scenarios).replace(/</g, '\\u003c');
  const sel = items.filter(i => i.kind === 'mod')
    .map(i => `<option value="${esc(i.id)}">${esc(i.stage)} · ${esc(i.title)}</option>`).join('');

  const body = secHead('PRACTICE', '练习场',
    '会运用才算学会。三个练习都来自一个原则：先自己想，再对答案——检索比重读记得牢。')
    + `<ul class="meth">
<li><b>检索练习</b>复习卡先回忆再翻面，测试效应：主动想，比重读强很多。</li>
<li><b>间隔重复</b>记住的卡隔更久再出现（1→2→4→7→15→30 天），快忘的时候刚好复习。</li>
<li><b>费曼技巧</b>合上资料讲一遍，讲不顺的地方就是没学会的地方。</li>
<li><b>情境迁移</b>情境题练的是判断，把模块里的「常见误区」搬到真实处境里辨认。</li>
</ul>

<section class="week"><div class="week-h"><div><h3>① 今日复习</h3><p id="srs-sub">加载中…</p></div><span class="week-n" id="srs-done" hidden>✓</span></div>
<div id="srs-box"></div>
</section>

<section class="week"><div class="week-h"><div><h3>② 情境题</h3><p id="scen-sub">加载中…</p></div></div>
<div id="scen-box"></div>
</section>

<section class="week"><div class="week-h"><div><h3>③ 费曼练习</h3><p>选一个概念，合上资料讲给不懂 AI 的同事听</p></div></div>
<div class="fy"><select id="fy-sel">${sel}</select>
<textarea id="fy-text" rows="6" placeholder="它是做什么的？解决什么问题？举一个你自己的例子？什么时候不该用它？"></textarea>
<ul class="fy-ck">
<li><label><input type="checkbox" id="fy-c1">没看资料，凭记忆写的</label></li>
<li><label><input type="checkbox" id="fy-c2">用了自己工作里的例子</label></li>
<li><label><input type="checkbox" id="fy-c3">能用一句话总结核心</label></li>
</ul>
<div class="fy-foot"><button class="lbtn" id="fy-save">保存</button><span id="fy-msg"></span></div>
</div>
</section>`;

  const script = `
var ITEMS=${itemsJson};
var SCEN=${scenJson};
function esc(s){return String(s??'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function day(n){var d=new Date();d.setDate(d.getDate()+n);return d.toISOString().slice(0,10);}
function today(){return new Date().toISOString().slice(0,10);}

/* ---- ① 间隔重复（Leitner 盒子） ---- */
var K1='ai-pm-learning-map:srs:v1', INT=[1,2,4,7,15,30], NEWCAP=5;
var DB={}; try{DB=JSON.parse(localStorage.getItem(K1)||'{}');}catch(e){}
function saveDB(){try{localStorage.setItem(K1,JSON.stringify(DB));}catch(e){}}
function boxN(){var c=[0,0,0,0,0,0];for(var k in DB)c[Math.min(DB[k].box,5)]++;return c;}
function nextCard(){
  var due=ITEMS.filter(function(i){return DB[i.id]&&DB[i.id].due<=today();});
  due.sort(function(a,b){return DB[a.id].due<DB[b.id].due?-1:1;});
  if(due.length)return{item:due[0],isNew:false};
  var newN=0;for(var k in DB)if(DB[k].last===today())newN++;
  var fresh=ITEMS.filter(function(i){return !DB[i.id];});
  if(fresh.length&&newN<NEWCAP)return{item:fresh[0],isNew:true};
  return null;
}
function renderSrs(){
  var b=document.getElementById('srs-box'),sub=document.getElementById('srs-sub'),dn=document.getElementById('srs-done');
  var inBox=Object.keys(DB).length,c=boxN();
  var nx=nextCard();
  if(!nx){
    sub.textContent='共 '+ITEMS.length+' 张 · 已入盒 '+inBox+' 张 · 盒内 '+(c[1]+c[2])+' 近期 / '+(c[3]+c[4]+c[5])+' 长期';
    var next=Object.keys(DB).map(function(k){return DB[k].due;}).sort()[0];
    dn.hidden=false;
    b.innerHTML='<div class="fc-done">今日额度完成。'+(next?'下次复习：<b>'+esc(next)+'</b>':'从下方情境题或费曼练习继续。')+'</div>';
    return;
  }
  var i=nx.item;
  sub.textContent='共 '+ITEMS.length+' 张 · 已入盒 '+inBox+' · 待复习 '+ITEMS.filter(function(x){return DB[x.id]&&DB[x.id].due<=today();}).length+' 张 · 今日新学剩 '+Math.max(0,NEWCAP-Object.keys(DB).filter(function(k){return DB[k].last===today();}).length);
  var cue=i.kind==='mod'?('第 '+i.stage+' 关 · '+i.title):i.title;
  var back='<div class="fc-a">'+esc(i.a)+'</div>'
    +(i.eg?'<div class="fc-eg"><b>例子</b>'+esc(i.eg)+'</div>':'')
    +(i.kp&&i.kp.length?'<div class="kp"><b>要点</b><ul>'+i.kp.map(function(k){return '<li>'+esc(k)+'</li>';}).join('')+'</ul></div>':'')
    +'<div class="fc-grade"><span>刚才想起来了吗？</span>'
    +'<button class="gbtn g-bad" data-g="f">忘了</button>'
    +'<button class="gbtn g-mid" data-g="h">模糊</button>'
    +'<button class="gbtn g-good" data-g="g">记得</button></div>';
  b.innerHTML='<div class="fc"><div class="fc-cue"><span class="fc-tag">'+(nx.isNew?'新卡':(i.kind==='mod'?'模块':'知识卡'))+'</span>'
    +esc(cue)+'</div><div class="fc-prompt">先在心里过一遍：它解决什么问题？关键判断是什么？</div>'
    +'<div id="fc-back" hidden>'+back+'</div>'
    +'<button class="lbtn" id="fc-flip">翻面对答案</button></div>';
  document.getElementById('fc-flip').addEventListener('click',function(){
    this.hidden=true;document.getElementById('fc-back').hidden=false;
    b.querySelectorAll('.gbtn').forEach(function(btn){
      btn.addEventListener('click',function(){
        var r=DB[i.id]||{box:0};
        var g=btn.dataset.g;
        if(g==='f')r.box=0;
        else if(g==='h')r.box=r.box;
        else r.box=Math.min(r.box+1,5);
        r.last=today();
        r.due=day(g==='h'?1:INT[r.box]);
        DB[i.id]=r;saveDB();renderSrs();
      });
    });
  });
}

/* ---- ② 情境题 ---- */
var K2='ai-pm-learning-map:scen:v1';
var SC={}; try{SC=JSON.parse(localStorage.getItem(K2)||'{}');}catch(e){}
function saveSC(){try{localStorage.setItem(K2,JSON.stringify(SC));}catch(e){}}
var cur=null;
function renderScenStats(){
  var n=Object.keys(SC).length,g=0;for(var k in SC)if(SC[k]==='good')g++;
  document.getElementById('scen-sub').textContent='共 '+SCEN.length+' 题 · 已练 '+n+' 题 · 答对 '+g+' 题';
}
function renderScen(){
  var pool=SCEN.filter(function(s){return SC[s.id]!=='good';});
  cur=(pool.length?pool:SCEN)[Math.floor(Math.random()*(pool.length?pool.length:SCEN.length))];
  var b=document.getElementById('scen-box');
  b.innerHTML='<div class="sc"><span class="fc-tag">'+esc(cur.concept)+'</span>'
    +'<div class="sc-stem">'+esc(cur.stem)+'</div><div class="sc-opts">'
    +cur.options.map(function(o,i){return '<button class="sc-opt" data-i="'+i+'">'+String.fromCharCode(65+i)+'. '+esc(o.t)+'</button>';}).join('')
    +'</div><div class="sc-fb" id="sc-fb" hidden></div>'
    +'<div class="sc-foot"><button class="lbtn" id="sc-next">换一题</button></div></div>';
  b.querySelectorAll('.sc-opt').forEach(function(btn){
    btn.addEventListener('click',function(){
      var o=cur.options[Number(btn.dataset.i)];
      b.querySelectorAll('.sc-opt').forEach(function(x){
        x.disabled=true;
        var o2=cur.options[Number(x.dataset.i)];
        if(o2.v==='good')x.classList.add('v-good');
        else if(x===btn&&o2.v==='ok')x.classList.add('v-mid');
        else if(x===btn)x.classList.add('v-bad');
      });
      var fb=document.getElementById('sc-fb');
      fb.hidden=false;
      fb.innerHTML='<b class="'+(o.v==='good'?'ok':'no')+'">'+(o.v==='good'?'✓ 推荐':(o.v==='ok'?'△ 可用但有代价':'✗ 误区'))+'</b>'+esc(o.fb);
      SC[cur.id]=SC[cur.id]==='good'?'good':o.v;saveSC();renderScenStats();
    });
  });
  document.getElementById('sc-next').addEventListener('click',renderScen);
}

/* ---- ③ 费曼练习 ---- */
var K3='ai-pm-learning-map:feynman:v1';
var FY={}; try{FY=JSON.parse(localStorage.getItem(K3)||'{}');}catch(e){}
function fyLoad(){
  var id=document.getElementById('fy-sel').value,d=FY[id];
  document.getElementById('fy-text').value=d?d.t:'';
  document.getElementById('fy-c1').checked=!!(d&&d.c&&d.c[0]);
  document.getElementById('fy-c2').checked=!!(d&&d.c&&d.c[1]);
  document.getElementById('fy-c3').checked=!!(d&&d.c&&d.c[2]);
  fyMsg();
}
function fyMsg(){
  var n=Object.keys(FY).length;
  document.getElementById('fy-msg').textContent=n?('已写 '+n+' 篇 · 讲不顺的概念回资料里重读'):'';
}
document.getElementById('fy-sel').addEventListener('change',fyLoad);
document.getElementById('fy-save').addEventListener('click',function(){
  var id=document.getElementById('fy-sel').value;
  var t=document.getElementById('fy-text').value.trim();
  if(!t){document.getElementById('fy-msg').textContent='先写点什么再保存';return;}
  FY[id]={t:t,at:new Date().toISOString(),c:[document.getElementById('fy-c1').checked,document.getElementById('fy-c2').checked,document.getElementById('fy-c3').checked]};
  try{localStorage.setItem(K3,JSON.stringify(FY));}catch(e){}
  fyMsg();document.getElementById('fy-msg').textContent='已保存 · '+fyMsgText();
});
function fyMsgText(){var n=Object.keys(FY).length;return '已写 '+n+' 篇';}

renderSrs();renderScenStats();renderScen();fyLoad();fyMsg();
`;
  return page({ title: '练习场', active: 'practice', body, script });
}

/* ---------- run ---------- */
export function buildLibrary() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'doc'), { recursive: true });
  const w = (rel, s) => fs.writeFileSync(path.join(OUT, rel), s);
  w('lib.css', fs.readFileSync(path.join(ROOT, 'build', 'library.css'), 'utf8'));
  w('index.html', buildIndex());
  w('plan.html', buildPlan());
  w('practice.html', buildPractice());
  w('interview.html', buildInterview());
  w('assess.html', buildAssess());
  w('cards.html', buildCards());
  const all = [...WDOCS.sort((a, b) => a.path.localeCompare(b.path)), ...NDOCS];
  all.forEach((d, i) => w(`doc/${d.id}.html`, buildDoc(d, all[i - 1], all[i + 1])));
  return { docs: all.length, wiki: WDOCS.length, notes: NDOCS.length };
}

export const LIB_STATS = {
  wiki: WDOCS.length, notes: NDOCS.length, tasks: PLAN.meta.tasks, weeks: PLAN.weeks.length,
  interview: IV.questions.length, assess: AS.questions.length, cards: KN.cards.length,
  scenarios: PRAC.scenarios.length, srsItems: srsItems().length,
  sections: Object.entries(SECTIONS).map(([k, v]) => ({ id: k, ...v, count: WDOCS.filter(d => d.section === k).length })),
};

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = buildLibrary();
  console.log(`✅ 资料库 → dist/library/  ${r.docs} 篇文档（知识库 ${r.wiki} · 笔记 ${r.notes}）+ 4 个专题页`);
}
