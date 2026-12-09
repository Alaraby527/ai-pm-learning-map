#!/usr/bin/env node
/**
 * build.mjs — 从 data/curriculum.json 生成全部产物
 *
 * 用法:
 *   node build/build.mjs            生成全部
 *   node build/build.mjs --only=html,csv
 *   node build/build.mjs --list     列出可用 target
 *
 * 产物写入 dist/：
 *   html  → index.html                       可视化学习地图（单文件，零依赖）
 *   md    → learning-map.md                  完整 Markdown 文档
 *   csv   → resources.csv / stages.csv       结构化表格（Excel/Sheets 可直接打开）
 *   json  → curriculum.min.json               精简版数据集
 *   json  → curriculum.json                   完整数据集副本（对外契约）
 *   jsonl → resources.jsonl                   逐行 JSON，便于管道处理
 *   mermaid → map.mmd                         纯 Mermaid 流程图
 *   opml  → map.opml                          大纲格式（可导入 XMind / OmniOutliner）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wikiLocalHref, LIB_STATS, buildLibrary } from './build_library.mjs';
import {
  renderStats, renderSourceFooter, renderLegend, renderStages,
  renderRoutes, renderCrossCutting, renderProgressSkeleton, esc as hEsc,
  renderRoute, renderMapLegend,
  renderQuiz, renderPlacementSkeleton, placementPayload, renderBadgeWall,
} from './render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DATA_PATH = path.join(ROOT, 'data', 'curriculum.json');

const args = process.argv.slice(2);
const onlyArg = args.find(a => a.startsWith('--only='));
const ONLY = onlyArg ? new Set(onlyArg.split('=')[1].split(',').map(s => s.trim())) : null;

if (args.includes('--list')) {
  console.log('可用 target: html, md, csv, json, jsonl, mermaid, opml');
  process.exit(0);
}

const C = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const PLACEMENT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'placement.json'), 'utf8'));
const CONTENT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'content', 'modules.json'), 'utf8')).modules;
const BADGES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'badges.json'), 'utf8')).badges;
const SRC = Object.fromEntries(C.sources.map(s => [s.id, s]));
for (const r of C.resources) { const l = wikiLocalHref(r.url); if (l) r.local = l; }
const RES = Object.fromEntries(C.resources.map(r => [r.id, r]));
const url = id => RES[id]?.url ?? '';
const resLabel = id => RES[id]?.label ?? '';
const srcAbbr = id => SRC[RES[id]?.sourceId]?.abbr ?? '?';

fs.mkdirSync(DIST, { recursive: true });
const written = [];
const w = (name, content) => {
  fs.writeFileSync(path.join(DIST, name), content);
  written.push({ name, bytes: Buffer.byteLength(content) });
};
const want = t => !ONLY || ONLY.has(t);

/* ============================================================
   HTML — 可视化学习地图
   ============================================================ */
function buildHtml() {
  // 只把「交互所需」的字段打进 HTML；正文内容已在构建时预渲染进 DOM，
  // 浏览器无需再用 JS 重建页面（这也是为什么禁用 JS 仍能看到完整内容）。
  const slim = {
    meta: C.meta,
    sources: C.sources,
    stages: C.stages,
    crossCutting: C.crossCutting,
    routes: C.routes,
    resources: C.resources.map(r => ({ id: r.id, sourceId: r.sourceId, url: r.url, label: r.label, type: r.type, local: r.local || null })),
  };
  const json = JSON.stringify(slim).replace(/</g, '\\u003c');

  const resMap = Object.fromEntries(C.resources.map(r => [r.id, r]));
  const srcMap = Object.fromEntries(C.sources.map(x => [x.id, x]));

  // ===== 构建时预渲染：这些 HTML 直接写进页面 =====
  const legendHtml   = renderLegend(C.sources, C.resources);
  const stagesHtml   = renderStages(C.stages, resMap, srcMap, CONTENT);
  const routesHtml   = renderRoutes(C.routes);
  const crossHtml    = renderCrossCutting(C.crossCutting, resMap, srcMap);
  const progStagesHtml = renderProgressSkeleton(C.stages);
  const statsHtml    = renderStats(C.meta, C.sources.length);
  const footerHtml   = renderSourceFooter(C.sources);
  const srcCount     = C.sources.length;

  // 地图与水平测试（构建时预渲染）
  const routeHtml     = renderRoute(C.stages);
  const mapLegendHtml = renderMapLegend();
  const quizHtml      = renderQuiz(PLACEMENT);
  const dimsHtml      = renderPlacementSkeleton(PLACEMENT.dimensions);
  const placementJson = JSON.stringify(placementPayload(PLACEMENT)).replace(/</g, '\\u003c');
  const badgesHtml    = renderBadgeWall(BADGES);
  const badgesJson    = JSON.stringify(BADGES).replace(/</g, '\\u003c');
  const qTotal        = PLACEMENT.questions.length;
  const qMinutes      = PLACEMENT.meta.estimatedMinutes;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(C.meta.title)} · ${esc(C.meta.subtitle)}</title>
<meta name="description" content="${esc(C.meta.description)}">
<style>${HTML_CSS}</style>
</head>
<body>
<a class="skip" href="#stages">跳到内容</a>
<nav class="topbar"><div class="topbar-in"><a class="brand" href="index.html"><span class="brand-dot"></span>AI PM 学习地图</a>
  <div class="topbar-nav"><a class="on" href="index.html">闯关地图</a><a href="library/index.html">资料库</a></div></div></nav>
<div class="wrap">
  <header>
    <div class="eyebrow">AI 产品经理 · 学习路线 · <b>${esc(C.meta.verifiedAt)}</b> 核验</div>
    <h1>从定位到上岗，<span>六关走完</span></h1>
    <p class="lede">把 <b>${srcCount}</b> 个中文开源仓库按能力阶段重新编排。先做测试找到起点，再逐关解锁，每关都有验收标准。</p>
    <p class="lede sub">${statsHtml}</p>
  </header>

  <section class="gate" id="gate" aria-labelledby="gate-title">
    <div class="gate-top">
      <div>
        <h2 id="gate-title">先做一次水平测试</h2>
        <p>测试决定你从哪一关开始、哪些关可以跳过、哪里最该加强。选错不扣分，只会让路线更准。</p>
      </div>
      <div class="gate-stats">
        <div class="gate-stat"><b>${qTotal}</b><span>道题</span></div>
        <div class="gate-stat"><b>${qMinutes}</b><span>分钟</span></div>
        <div class="gate-stat"><b>${PLACEMENT.dimensions.length}</b><span>个维度</span></div>
      </div>
    </div>
    <button class="btn btn-primary" id="startquiz">开始测试</button>

    <div class="quiz" id="quiz">
      <div class="qbar">
        <div class="qbar-track"><div class="qbar-fill" id="qprogfill"></div></div>
        <span class="qbar-count" id="qcount">1 / ${qTotal}</span>
      </div>
      <div id="qslides">
${quizHtml}
      </div>
      <div class="qnav">
        <button class="qlink" id="qskip">跳过这题</button>
        <button class="qlink" id="qabort">退出测试</button>
      </div>
    </div>

    <div class="result" id="result">
      <div class="verdict" id="verdict"></div>
      <div class="dims" id="dims">
${dimsHtml}
      </div>
      <div class="actions">
        <button class="btn btn-primary" id="applyplan">按结果生成学习计划</button>
        <button class="btn btn-ghost" id="retake">重新测试</button>
      </div>
    </div>
  </section>

  <section aria-labelledby="lib-title">
    <div class="sec-head"><h2 id="lib-title">资料库</h2><a class="sec-more" href="library/index.html">全部资料 →</a></div>
    <p class="sec-sub">知识库 ${LIB_STATS.wiki} 篇全文、方法论笔记 ${LIB_STATS.notes} 篇，全部站内阅读。关卡里标「全文」的链接直接打开站内版本。</p>
    <div class="libgrid">
      <a class="libcard" href="library/practice.html"><b>练习场</b><span id="pracbadge">复习 · 情境题 · 费曼练习</span></a>
      <a class="libcard" href="library/plan.html"><b>12 周计划</b><span>${LIB_STATS.tasks} 个每日任务，按周打卡</span></a>
      <a class="libcard" href="library/interview.html"><b>面试题库</b><span>${LIB_STATS.interview} 道高频题，带参考答案与追问</span></a>
      <a class="libcard" href="library/assess.html"><b>能力自测</b><span>${LIB_STATS.assess} 题五维自评，给出补强清单</span></a>
      <a class="libcard" href="library/cards.html"><b>知识卡</b><span>${LIB_STATS.cards} 张核心概念速记</span></a>
      <a class="libcard" href="library/index.html#notes"><b>方法论笔记</b><span>${LIB_STATS.notes} 篇，评测集、PRD、用户画像等框架模板</span></a>
      <a class="libcard" href="library/index.html"><b>知识库全文</b><span>${LIB_STATS.wiki} 篇，覆盖路线、基础、技能、案例、面试</span></a>
    </div>
  </section>

  <section aria-labelledby="map-title">
    <div class="sec-head"><h2 id="map-title">学习地图</h2></div>
    <p class="sec-sub">完成一关才解锁下一关。点大圆圈看关卡详情并标记完成，点下面的小站直达对应内容。</p>
    <div class="mapwrap" id="mapwrap">
      <div class="mapbar">
        <span class="mt">当前 · <b id="mapcurrent">第 0 关</b></span>
        <span class="legend-row">${mapLegendHtml}</span>
      </div>
      <div class="map" id="map">
${routeHtml}
      </div>
    </div>
  </section>

  <div class="mover" id="mover" role="dialog" aria-modal="true" aria-labelledby="mcardtitle">
    <div class="mcard">
      <div class="mcard-head">
        <h3 id="mcardtitle">关卡</h3>
        <button class="mclose" id="mclose" aria-label="关闭">✕</button>
      </div>
      <div class="mcard-meta" id="mcardmeta"></div>
      <div class="mcard-goal" id="mcardgoal"></div>
      <div id="mcardbody"></div>
    </div>
  </div>

  <section class="prog" id="prog" aria-labelledby="prog-title">
    <div class="prog-head">
      <h2 id="prog-title">我的进度<span id="progsub">未开始</span></h2>
      <div class="prog-tools">
        <button class="btn btn-ghost btn-sm" id="exportbtn" title="导出进度为文件，便于备份或换设备">导出</button>
        <button class="btn btn-ghost btn-sm" id="importbtn" title="从文件导入进度">导入</button>
        <button class="btn btn-ghost btn-sm" id="resetbtn" title="清空全部学习记录">重置</button>
        <input type="file" id="importfile" accept=".json" hidden>
      </div>
    </div>
    <div class="prog-track"><div class="prog-fill" id="progfill"></div></div>
    <div class="prog-nums" id="progstats"></div>
    <div class="prog-stages" id="progstages">${progStagesHtml}</div>
  </section>

  <section class="badges" id="badges" aria-labelledby="badge-title">
    <div class="badges-head">
      <h2 id="badge-title">成就</h2>
      <span class="badges-count" id="badgecount">0 / ${BADGES.length}</span>
    </div>
    <div class="badge-grid" id="badgewall">${badgesHtml}</div>
  </section>

  <section aria-labelledby="stages-title">
    <div class="sec-head"><h2 id="stages-title">六关内容</h2></div>
    <div class="filter" id="legend">${legendHtml}</div>
    <p class="hint">每个模块先给一句结论，展开看详解、例子和常见误区，最后是延伸阅读。</p>
    <div class="stages" id="stages">
${stagesHtml}
    </div>
  </section>

  <section aria-labelledby="routes-title">
    <div class="sec-head"><h2 id="routes-title">推荐路线</h2></div>
    <p class="sec-sub">同一份内容按时间排：赶面试、零基础转行、在职补短板。</p>
    <div class="routes" id="routes">
${routesHtml}
    </div>
  </section>

  <section aria-labelledby="cross-title">
    <div class="sec-head"><h2 id="cross-title">横向专题</h2></div>
    <p class="sec-sub">不设关卡，需要时插入。</p>
    <div class="cross-grid" id="cross">
${crossHtml}
    </div>
  </section>

  <section class="rules" aria-labelledby="rules-title">
    <h2 id="rules-title">编排规则</h2>
    <ol>
      <li><b>按能力阶段切，不按仓库目录切。</b>原目录的维护顺序不是学习顺序。</li>
      <li><b>同主题只留一条主源，其余降为补充。</b></li>
      <li><b>冲突时取信优先级：册 &gt; 维 &gt; 学 &gt; 库 &gt; 选。</b>实践者讲取舍、一手信源讲事实、课程讲原理、百科求广、速记求快。</li>
      <li><b>每关必须有产出物。</b>没有产出物的「学过」不算过关。</li>
      <li><b>贯通实践链只保留一条。</b>其余仓库的实践内容降为案例参考。</li>
    </ol>
  </section>

  <footer>
    <span>数据核验：${esc(C.meta.verifiedAt)}</span>
    <span id="srcs">${footerHtml}</span>
    <span>内容版权归各原作者所有</span>
  </footer>
</div>

<script>
const DATA = ${json};
const SRC = Object.fromEntries(DATA.sources.map(s=>[s.id,s]));
const RES = Object.fromEntries(DATA.resources.map(r=>[r.id,r]));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* 非阻塞提示，替代 alert（alert 会阻塞渲染，无头环境会挂起） */
function toast(msg, isErr){
  let el = document.getElementById('toast');
  if(!el){ el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role','status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.style.borderColor = isErr ? 'var(--danger)' : 'var(--line-hi)';
  el.style.opacity = '1';
  el.style.transform = 'translateX(-50%) translateY(0)';
  clearTimeout(el._t);
  el._t = setTimeout(()=>{ el.style.opacity='0'; el.style.transform='translateX(-50%) translateY(12px)'; }, 3200);
}

/* ============ 来源筛选（内容已预渲染，这里只切换样式） ============ */
function applyFilter(src){
  document.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed', String(c.dataset.s===src)));
  document.querySelectorAll('.mod').forEach(m=>{
    if(src==='all'){ m.classList.remove('dim'); return; }
    m.classList.toggle('dim', !(m.dataset.srcs||'').split(',').includes(src));
  });
  try{ localStorage.setItem('ai-pm-learning-map:filter', src); }catch(e){}
}
document.querySelectorAll('.chip').forEach(c=>c.addEventListener('click',()=>applyFilter(c.dataset.s)));
try{
  const savedFilter = localStorage.getItem('ai-pm-learning-map:filter');
  if(savedFilter && savedFilter!=='all') applyFilter(savedFilter);
}catch(e){}

/* ============ 学习进度（localStorage 持久化） ============ */
const PKEY = 'ai-pm-learning-map:progress:v1';

const emptyProg = () => ({ schemaVersion:'1.0', updatedAt:null, activeRoute:null, items:{} });
function loadProg(){
  try{
    const raw = localStorage.getItem(PKEY);
    if(!raw) return emptyProg();
    const p = JSON.parse(raw);
    if(!p || typeof p!=='object' || !p.items) return emptyProg();
    return p;
  }catch(e){ return emptyProg(); }
}
function saveProg(p){
  p.updatedAt = new Date().toISOString();
  try{ localStorage.setItem(PKEY, JSON.stringify(p)); }
  catch(e){ console.warn('进度保存失败（可能处于隐私模式）', e); }
}
let PROG = loadProg();
const isDone = id => !!PROG.items[id]?.done;

function markProg(id, done){
  if(done) PROG.items[id] = {done:true, at:new Date().toISOString()};
  else delete PROG.items[id];
}

function computeProg(){
  const stages = DATA.stages.map(s=>{
    const mods = s.modules.map(m=>{
      const d = isDone(m.id) || isDone(s.id) ||
        m.resources.every(rr=>isDone(rr.resourceId));
      return { id:m.id, done:d };
    });
    const done = mods.filter(m=>m.done).length;
    return { id:s.id, order:s.order, title:s.title, duration:s.duration, key:s.key,
             done, total:mods.length, percent: mods.length?Math.round(done/mods.length*100):0,
             complete: done===mods.length };
  });
  const totalMods = stages.reduce((a,s)=>a+s.total,0);
  const doneMods = stages.reduce((a,s)=>a+s.done,0);
  return {
    stages,
    summary:{
      doneMods, totalMods,
      percent: totalMods?Math.round(doneMods/totalMods*100):0,
      doneStages: stages.filter(s=>s.complete).length,
      totalStages: stages.length,
    }
  };
}

function renderProg(){
  const pr = computeProg();
  const s = pr.summary;
  document.getElementById('progfill').style.width = s.percent + '%';
  document.getElementById('progsub').textContent =
    s.doneMods===0 ? '未开始' : (s.percent===100 ? '全部完成' : '已完成 ' + s.percent + '%');

  document.getElementById('progstats').innerHTML =
    '<span><b>'+s.doneMods+'</b> / '+s.totalMods+' 模块</span>' +
    '<span><b>'+s.doneStages+'</b> / '+s.totalStages+' 关</span>';

  // 阶段进度条已预渲染，这里只更新宽度与百分比
  pr.stages.forEach(st=>{
    const el = document.querySelector('.pstage[data-stage="'+st.order+'"]');
    if(!el) return;
    el.classList.toggle('done', st.complete);
    el.querySelector('.pstage-fill').style.width = st.percent + '%';
    el.querySelector('.pstage-pct').textContent = st.percent + '%';
  });
}

// 给每个模块卡片注入勾选框（内容已存在，只追加控件）
function attachChecks(){
  DATA.stages.forEach(st=>{
    st.modules.forEach(m=>{
      const card = document.querySelector('.mod[data-mod="'+m.id+'"]');
      if(!card || card.querySelector('.mod-check')) return;
      const box = document.createElement('button');
      box.className = 'mod-check';
      box.dataset.mod = m.id;
      box.setAttribute('aria-label', '标记完成: '+m.title);
      box.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2 8.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      box.addEventListener('click', ev=>{
        ev.preventDefault(); ev.stopPropagation();
        const now = !isDone(m.id);
        markProg(m.id, now);
        m.resources.forEach(rr=>markProg(rr.resourceId, now));
        saveProg(PROG);
        refreshAll();
      });
      card.querySelector('.mod-head').appendChild(box);
    });
  });
}

function modDone(st, m){
  return isDone(m.id) || isDone(st.id) || m.resources.every(rr=>isDone(rr.resourceId));
}

function paintChecks(){
  document.querySelectorAll('.mod-check').forEach(b=>{
    const id = b.dataset.mod;
    const st = DATA.stages.find(s=>s.modules.some(m=>m.id===id));
    const m = st.modules.find(x=>x.id===id);
    const done = modDone(st, m);
    b.dataset.on = String(done);
    b.setAttribute('aria-pressed', String(done));
    b.closest('.mod').dataset.done = String(done);
  });
}

function refreshAll(){
  paintChecks();
  renderProg();
  renderMap();
  if (typeof renderBadges === 'function') renderBadges();
}

/* ---- 导入导出 ---- */
document.getElementById('exportbtn').addEventListener('click', ()=>{
  const payload = JSON.stringify({...PROG, exportedAt:new Date().toISOString(), from:'ai-pm-learning-map'}, null, 2);
  const blob = new Blob([payload], {type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ai-pm-progress-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
});

document.getElementById('importbtn').addEventListener('click', ()=>document.getElementById('importfile').click());
document.getElementById('importfile').addEventListener('change', ev=>{
  const f = ev.target.files[0];
  if(!f) return;
  const rd = new FileReader();
  rd.onload = ()=>{
    try{
      const p = JSON.parse(rd.result);
      if(!p.items || typeof p.items!=='object') throw new Error('格式不对：缺少 items');
      PROG = { schemaVersion:'1.0', activeRoute:p.activeRoute||null, items:p.items, updatedAt:new Date().toISOString() };
      saveProg(PROG);
      refreshAll();
      toast('已导入 ' + Object.keys(p.items).length + ' 项学习记录');
    }catch(e){ toast('导入失败：' + e.message, true); }
  };
  rd.readAsText(f);
  ev.target.value = '';
});

document.getElementById('resetbtn').addEventListener('click', ()=>{
  const n = Object.keys(PROG.items).length;
  if(!n){ toast('进度本来就是空的'); return; }
  if(!confirm('确定清空全部 ' + n + ' 项学习记录？此操作不可撤销。')) return;
  PROG = emptyProg();
  saveProg(PROG);
  refreshAll();
});


/* ============================================================
   水平测试
   ============================================================ */
const PLACEMENT = ${placementJson};
const TKEY = 'ai-pm-learning-map:placement:v1';
let QUIZ = null;   // { idx, answers }

function loadQuiz(){
  try{
    const raw = localStorage.getItem(TKEY);
    return raw ? JSON.parse(raw) : null;
  }catch(e){ return null; }
}
function saveQuiz(v){
  try{ localStorage.setItem(TKEY, JSON.stringify(v)); }catch(e){}
}

function showSlide(i){
  const slides = document.querySelectorAll('.qslide');
  slides.forEach((sl,k)=>sl.hidden = k!==i);
  document.getElementById('qprogfill').style.width = ((i+1)/PLACEMENT.questions.length*100)+'%';
  document.getElementById('qcount').textContent = (i+1)+' / '+PLACEMENT.questions.length;
}

function gradeQuiz(answers){
  const dims = {};
  PLACEMENT.dimensions.forEach(d=>{ dims[d.id] = { ...d, total:0, correct:0, wrong:[] }; });
  PLACEMENT.questions.forEach(q=>{
    const d = dims[q.dimension]; if(!d) return;
    d.total++;
    const picked = answers[q.id];
    const chosen = q.options.find(o=>o.id===picked);
    const best = Math.max(...q.options.map(o=>o.score));
    if(chosen && chosen.score===best){ d.correct++; }
    else {
      d.wrong.push({
        stem: q.stem,
        feedback: chosen ? chosen.feedback : '这题跳过了，建议补一下。',
        correctText: (q.options.find(o=>o.score===best)||{}).text || '',
        why: q.why
      });
    }
  });
  const pickLevel = pct => {
    const sorted=[...PLACEMENT.levelMap].sort((a,b)=>b.min-a.min);
    return sorted.find(l=>pct>=l.min)||sorted[sorted.length-1];
  };
  const list = PLACEMENT.dimensions.map(d=>{
    const dd=dims[d.id];
    const pct = dd.total?Math.round(dd.correct/dd.total*100):0;
    const lv = pickLevel(pct);
    return { ...dd, percent:pct, level:lv.level, levelLabel:lv.label, action:lv.action, actionDesc:lv.desc };
  }).sort((a,b)=> Number(a.stageId.split('-')[1]) - Number(b.stageId.split('-')[1]));

  const firstWeak = list.find(d=>d.level!=='strong');
  let startStage;
  if(!firstWeak) startStage='stage-4';
  else if(firstWeak.stageId==='stage-1' && firstWeak.level==='poor') startStage='stage-0';
  else startStage = firstWeak.stageId;

  const skip = list.filter(d=>d.level==='strong').map(d=>d.stageId);
  const focus = list.filter(d=>d.level==='poor'||d.level==='weak')
    .sort((a,b)=>a.percent-b.percent)
    .map(d=>({stageId:d.stageId,title:d.title,percent:d.percent,levelLabel:d.levelLabel}));
  const correct = list.reduce((a,d)=>a+d.correct,0);
  const total = list.reduce((a,d)=>a+d.total,0);

  let verdict;
  const nums = list.map(d=>Number(d.stageId.split('-')[1]));
  if(startStage==='stage-0') verdict='基础较弱，建议从第 0 关（定位）起步，先想清楚方向再补技术。';
  else if(!firstWeak) verdict='五项测试全部达标，可直接进入第 4 关（体验手艺）——那是测试未覆盖、也最拉开差距的部分。';
  else {
    verdict = '建议从第 '+Number(startStage.split('-')[1])+' 关开始';
    const strong = list.filter(d=>d.level==='strong');
    if(strong.length) verdict += '；第 '+strong.map(d=>Number(d.stageId.split('-')[1])).join('、')+' 关可快速带过';
    verdict += '。';
  }
  const poor = list.filter(d=>d.level==='poor');
  if(poor.length) verdict += '最该补的是：'+poor.map(d=>d.title).join('、')+'。';

  return { dims:list, startStage, skip, focus, correct, total,
           percent: total?Math.round(correct/total*100):0, verdict };
}

function renderResult(r){
  document.getElementById('verdict').innerHTML =
    '<b>'+r.percent+'%</b>（'+r.correct+'/'+r.total+'）· '+esc(r.verdict);
  const wrap = document.getElementById('dims');
  r.dims.forEach(d=>{
    const el = wrap.querySelector('.dim[data-dim="'+d.id+'"]');
    if(!el) return;
    el.dataset.lv = d.level;
    el.querySelector('.dim-pct').textContent = d.percent+'% · '+d.levelLabel;
    el.querySelector('.dim-fill').style.width = d.percent+'%';
    const fb = el.querySelector('.dim-desc');
    fb.textContent = d.actionDesc + (d.wrong.length ? '（错 '+d.wrong.length+' 题：'+d.wrong[0].correctText.slice(0,22)+'…）' : '');
  });
  // 第一处短板的详细反馈
  const worst = r.dims.filter(d=>d.level==='poor'||d.level==='weak')
    .sort((a,b)=>a.percent-b.percent)[0];
  if(worst && worst.wrong.length){
    const w = worst.wrong[0];
    document.querySelectorAll('.focus-q').forEach(x=>x.remove());
    const box = document.createElement('div');
    box.className = 'focus-q';
    box.innerHTML = '<div class="focus-q-lab">最该先补的一题 · '+esc(worst.title)+'</div>'
      + '<p class="focus-q-stem">'+esc(w.stem)+'</p>'
      + '<p class="focus-q-row"><span>你的理解</span>'+esc(w.feedback)+'</p>'
      + '<p class="focus-q-row ok"><span>正确理解</span>'+esc(w.correctText)+'</p>'
      + '<p class="focus-q-why">考察点：'+esc(w.why)+'</p>';
    document.getElementById('verdict').after(box);
  }
  document.getElementById('result').classList.add('on');
  document.getElementById('quiz').classList.remove('on');
}

document.getElementById('startquiz').addEventListener('click', ()=>{
  QUIZ = { idx:0, answers:{} };
  document.getElementById('quiz').classList.add('on');
  document.getElementById('result').classList.remove('on');
  document.getElementById('startquiz').hidden = true;
  showSlide(0);
});

document.querySelectorAll('.qopt').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    if(!QUIZ) return;
    const qid = btn.dataset.q, opt = btn.dataset.opt;
    QUIZ.answers[qid] = opt;
    if(QUIZ.idx < PLACEMENT.questions.length-1){
      QUIZ.idx++; showSlide(QUIZ.idx);
    } else {
      const r = gradeQuiz(QUIZ.answers);
      saveQuiz({ at:new Date().toISOString(), answers:QUIZ.answers, result:{startStage:r.startStage, skip:r.skip, percent:r.percent, focus:r.focus} });
      renderResult(r);
    }
  });
});

document.getElementById('qskip').addEventListener('click', ()=>{
  if(!QUIZ) return;
  if(QUIZ.idx < PLACEMENT.questions.length-1){ QUIZ.idx++; showSlide(QUIZ.idx); }
  else {
    const r = gradeQuiz(QUIZ.answers);
    saveQuiz({ at:new Date().toISOString(), answers:QUIZ.answers, result:{startStage:r.startStage, skip:r.skip, percent:r.percent, focus:r.focus} });
    renderResult(r);
  }
});

document.getElementById('qabort').addEventListener('click', ()=>{
  QUIZ=null;
  document.getElementById('quiz').classList.remove('on');
  document.getElementById('startquiz').hidden = false;
});

document.getElementById('retake').addEventListener('click', ()=>{
  document.getElementById('result').classList.remove('on');
  document.getElementById('startquiz').hidden = false;
  document.getElementById('startquiz').textContent = '重新开始测试';
});

document.getElementById('applyplan').addEventListener('click', ()=>{
  const saved = loadQuiz();
  if(saved && saved.result){
    const startOrder = Number(saved.result.startStage.split('-')[1]);
    // 跳过已达标的关卡，并把起点之前的关卡都视为已知，
    // 避免出现「第 0 关未完成但第 2 关已解锁」的断层
    const toSkip = new Set(saved.result.skip || []);
    DATA.stages.forEach(st=>{ if(st.order < startOrder) toSkip.add(st.id); });
    let n = 0;
    toSkip.forEach(sid=>{
      const st = DATA.stages.find(s=>s.id===sid);
      if(!st) return;
      markProg(sid,true);
      st.modules.forEach(m=>{ markProg(m.id,true); m.resources.forEach(rr=>markProg(rr.resourceId,true)); });
      n++;
    });
    saveProg(PROG);
    refreshAll();
    renderMap();
    toast('已生成学习计划 · 起点第 ' + startOrder + ' 关 · 标记通过 ' + n + ' 关');
  }
});

/* ============================================================
   地图与关卡解锁
   ============================================================ */
function stageDone(st){
  return isDone(st.id) || st.modules.every(m=>isDone(m.id));
}

function computeMapState(){
  const states = [];
  let currentFound = false;
  const order = [...DATA.stages].sort((a,b)=>a.order-b.order);
  for(const st of order){
    const done = stageDone(st);
    let unlocked = !st.unlock || st.unlock.requires.length===0
      || st.unlock.requires.every(rid=>{
        const req = states.find(x=>x.id===rid);
        return req ? req.done : false;
      });
    let status;
    if(done) status='cleared';
    else if(unlocked && !currentFound){ status='current'; currentFound=true; }
    else if(unlocked) status='unlocked';
    else status='locked';
    states.push({ id:st.id, order:st.order, title:st.title, num:st.num, done, unlocked, status, stage:st });
  }
  return states;
}

function renderMap(){
  const states = computeMapState();
  states.forEach(s=>{
    const el = document.querySelector('.mnode[data-stage="'+s.id+'"]');
    if(!el) return;
    el.dataset.st = s.status;
    const cell = el.closest('.mst');
    if(cell) cell.dataset.st = s.status;
    let nDone = 0;
    s.stage.modules.forEach(m=>{
      const d = modDone(s.stage, m);
      if(d) nDone++;
      const a = document.querySelector('.mmod[data-mod="'+m.id+'"]');
      if(a) a.dataset.done = String(d);
    });
    const cnt = cell && cell.querySelector('.mcount');
    if(cnt) cnt.textContent = nDone+'/'+s.stage.modules.length+' 模块';
    const lock = el.querySelector('.mlock');
    if(lock) lock.hidden = s.status !== 'locked';
    el.setAttribute('aria-label',
      '第 '+s.order+' 关 '+s.title+' · '+
      ({cleared:'已通过',current:'当前',unlocked:'已解锁',locked:'未解锁'})[s.status]);
  });
  // 连线着色：已通过的关卡之后那段为绿色
  // 连线逐段着色：起点关已通过，这一段才算走过
  document.querySelectorAll('#map [data-seg]').forEach(p=>{
    const from = states.find(x=>x.order===Number(p.dataset.seg));
    const walked = !!(from && from.done);
    p.classList.toggle('done', walked);
    p.classList.toggle('todo', !walked);
  });
  const cur = states.find(s=>s.status==='current');
  const t = document.getElementById('mapcurrent');
  if(t) t.textContent = cur ? ('第 '+cur.order+' 关 · '+cur.title) : '全部完成';
}

function openStageCard(stageId){
  const states = computeMapState();
  const s = states.find(x=>x.id===stageId);
  if(!s) return;
  const st = s.stage;
  document.getElementById('mcardtitle').textContent = '第 '+st.order+' 关 · '+st.title;
  document.getElementById('mcardmeta').textContent =
    st.duration + (st.key ? ' · 分水岭' : '') + ' · ' +
    ({cleared:'已通过',current:'当前关卡',unlocked:'已解锁',locked:'未解锁'})[s.status] +
    ' · '+st.modules.length+' 个模块';
  document.getElementById('mcardgoal').innerHTML = '<b>目标能力</b> · '+esc(st.goal)
    + (st.note ? '<span class="mcard-note">'+esc(st.note)+'</span>' : '');

  const body = document.getElementById('mcardbody');
  if(s.status==='locked'){
    const reqs = (st.unlock.requires||[]).map(rid=>{
      const r = DATA.stages.find(x=>x.id===rid);
      return r ? ('第 '+r.order+' 关 · '+r.title) : rid;
    }).join('、');
    body.innerHTML = '<div class="locked-msg"><b>还没解锁</b>先完成 '+esc(reqs)+'。'
      + '做过水平测试的话，达标的关卡可以直接跳过。</div>';
  } else {
    body.innerHTML = st.modules.map(m=>{
      const done = isDone(m.id) || isDone(st.id);
      const links = m.resources.map(rr=>{
        const r = RES[rr.resourceId]; const sc = SRC[r.sourceId];
        return '<a class="tag" data-src="'+esc(r.sourceId)+'" href="'+esc(r.url)+'" target="_blank" rel="noopener">'
          + '<span class="tag-dot"></span><span class="tag-src">'+esc(sc.abbr)+'</span>'+esc(rr.label)+'</a>'
          + (r.local ? '<a class="tag-local" href="'+esc(r.local)+'">全文</a>' : '');
      }).join('');
      return '<div class="mrow" data-done="'+done+'">'
        + '<span class="mrow-mark">'+(done?'✓':'○')+'</span>'
        + '<div class="mrow-body"><div class="mrow-title">'+esc(m.title)+'</div>'
        + (m.note?'<div class="mrow-note">'+esc(m.note)+'</div>':'')
        + '<div class="mrow-links">'+links+'</div></div>'
        + '<button class="btn btn-ghost btn-sm" data-toggle="'+esc(m.id)+'">'+(done?'撤销':'完成')+'</button>'
        + '</div>';
    }).join('')
      + '<div class="mcard-foot"><a class="btn btn-ghost btn-sm" href="#'+esc(st.id)+'" data-jump>读这一关的完整内容</a></div>';
    body.querySelectorAll('[data-toggle]').forEach(b=>{
      b.addEventListener('click',()=>{
        const mid = b.dataset.toggle;
        const stg = DATA.stages.find(x=>x.modules.some(m=>m.id===mid));
        const md = stg.modules.find(x=>x.id===mid);
        const now = !isDone(mid);
        markProg(mid,now); md.resources.forEach(rr=>markProg(rr.resourceId,now));
        saveProg(PROG); refreshAll(); renderMap(); openStageCard(stageId);
      });
    });
    const jump = body.querySelector('[data-jump]');
    if(jump) jump.addEventListener('click', ()=>closeCard());
  }
  LAST_FOCUS = document.activeElement;
  document.getElementById('mover').classList.add('on');
  document.body.style.overflow = 'hidden';
  document.getElementById('mclose').focus();
}
let LAST_FOCUS = null;
function closeCard(){
  document.getElementById('mover').classList.remove('on');
  document.body.style.overflow = '';
  if(LAST_FOCUS && LAST_FOCUS.focus) LAST_FOCUS.focus();
}

document.querySelectorAll('.mnode').forEach(n=>{
  n.addEventListener('click', ()=>openStageCard(n.dataset.stage));
});
document.getElementById('mclose').addEventListener('click', closeCard);
document.getElementById('mover').addEventListener('click', ev=>{ if(ev.target.id==='mover') closeCard(); });
document.addEventListener('keydown', ev=>{
  if(ev.key==='Escape' && document.getElementById('mover').classList.contains('on')) closeCard();
});

/* 若之前做过测试，恢复结果入口 */
(function restoreQuiz(){
  const saved = loadQuiz();
  if(saved && saved.result){
    const btn = document.getElementById('startquiz');
    btn.textContent = '重新测试（上次 '+saved.result.percent+'%）';
  }
})();

/* ============================================================
   徽章
   ============================================================ */
const BADGES = ${badgesJson};
const BKEY = 'ai-pm-learning-map:badges:v1';

function loadEarned(){
  try{ return new Set(JSON.parse(localStorage.getItem(BKEY) || '[]')); }catch(e){ return new Set(); }
}
function saveEarned(set){
  try{ localStorage.setItem(BKEY, JSON.stringify([...set])); }catch(e){}
}
let EARNED = loadEarned();

function computeBadges(){
  const pr = computeProg();
  const s = pr.summary;
  const doneSet = new Set();
  for (const b of BADGES){
    let earned = false;
    if (b.type === 'count') earned = s.doneMods >= b.value;
    else if (b.type === 'percent') earned = s.percent >= b.value;
    else if (b.type === 'stage') {
      const st = DATA.stages.find(x=>x.id===b.value);
      earned = st ? (isDone(st.id) || st.modules.every(m=>isDone(m.id))) : false;
    }
    else if (b.type === 'placement') earned = EARNED.has('badge-test') || !!loadQuiz();
    if (earned) doneSet.add(b.id);
  }
  return doneSet;
}

function renderBadges(){
  const earned = computeBadges();
  let newly = [];
  for (const id of earned){
    if (!EARNED.has(id)) { EARNED.add(id); newly.push(id); }
  }
  if (newly.length) saveEarned(EARNED);

  document.querySelectorAll('.badge').forEach(el=>{
    const id = el.dataset.badge;
    el.dataset.earned = String(EARNED.has(id));
    const meta = BADGES.find(b=>b.id===id);
    if (meta && meta.rare) el.dataset.rare = 'true';
  });
  const n = [...document.querySelectorAll('.badge[data-earned="true"]')].length;
  document.getElementById('badgecount').textContent = n + ' / ' + BADGES.length;

  if (newly.length){
    const names = newly.map(id=>BADGES.find(b=>b.id===id)).filter(Boolean).map(b=>b.icon+' '+b.name);
    toast('获得成就 · ' + names.join('、'));
  }
}

(function(){
  try{
    var d=JSON.parse(localStorage.getItem('ai-pm-learning-map:srs:v1')||'{}');
    var t=new Date().toISOString().slice(0,10);var n=0;
    for(var k in d){ if(d[k]&&d[k].due&&d[k].due<=t) n++; }
    var b=document.getElementById('pracbadge');
    if(b&&n>0) b.textContent='今日 '+n+' 张待复习 · 情境题 · 费曼练习';
  }catch(e){}
})();
attachChecks();
refreshAll();
renderMap();
renderBadges();
</script>

<!-- 无 JS 时也能看到全部内容；这里额外给一个提示 -->
<noscript>
  <div style="position:fixed;bottom:0;left:0;right:0;background:#FFFFFF;border-top:1px solid #E5E8EF;padding:10px;text-align:center;font-size:12px;color:#4E5969">
    内容已全部静态呈现。启用 JavaScript 后可勾选记录学习进度。
  </div>
</noscript>
</body>
</html>`;
}

/* ============================================================
   Markdown
   ============================================================ */
function buildMd() {
  const L = [];
  L.push(`# ${C.meta.title} · ${C.meta.subtitle}`);
  L.push('');
  L.push(`> 版本 ${C.meta.version} · schema ${C.meta.schemaVersion} · 核验日 ${C.meta.verifiedAt}`);
  L.push(`> ${C.meta.description}`);
  L.push('');
  L.push(`**数据规模**：${C.sources.length} 个来源 · ${C.meta.stats.stages} 个能力关卡 · ${C.meta.stats.modules} 个模块 · ${C.meta.stats.resources} 条唯一资源 · ${C.meta.stats.references} 处引用`);
  L.push('');
  L.push('---');
  L.push('');
  L.push('## 来源');
  L.push('');
  L.push('| 标记 | 仓库 | 规模 | 更新 | 协议 | 定位 |');
  L.push('|---|---|---|---|---|---|');
  for (const s of C.sources) {
    L.push(`| **${s.abbr}** | [${s.name}](${s.url})${s.site ? ` \`${s.site.replace(/^https?:\/\//, '')}\`` : ''} | ${s.size} | ${s.updated} | ${s.license} | ${s.roleLabel} |`);
  }
  L.push('');
  L.push('---');
  L.push('');

  for (const s of C.stages) {
    L.push(`# 第 ${s.order} 关 · ${s.title}`);
    L.push('');
    L.push(`**时间**：${s.duration}${s.key ? ' · **分水岭**' : ''}`);
    L.push('');
    L.push(`**目标能力**：${s.goal}`);
    L.push('');
    if (s.note) { L.push(`> ${s.note}`); L.push(''); }
    for (const m of s.modules) {
      L.push(`### ${String(s.order).padStart(2, '0')}.${m.order} ${m.title}`);
      L.push('');
      if (m.note) { L.push(`> ${m.note}`); L.push(''); }
      const cm = CONTENT[m.id];
      if (cm) {
        L.push(`**${cm.core}**`);
        L.push('');
        for (const b of cm.body) { L.push(b); L.push(''); }
        L.push(`> **具体例子**：${cm.example}`);
        L.push('');
        L.push(`> **常见误区**：${cm.pitfall}`);
        L.push('');
      }
      L.push('延伸阅读：');
      for (const rr of m.resources) {
        const r = RES[rr.resourceId]; const sc = SRC[r.sourceId];
        L.push(`- **${sc.abbr}** [${rr.label}](${r.url})`);
      }
      L.push('');
      L.push('---');
      L.push('');
    }
  }

  L.push('# 推荐路线');
  L.push('');
  for (const r of C.routes) {
    L.push(`## ${r.title} · ${r.subtitle}`);
    L.push('');
    if (r.audience) { L.push(`适用：${r.audience}`); L.push(''); }
    L.push('| 阶段 | 内容 | 产出 |');
    L.push('|---|---|---|');
    for (const k of r.weeks) L.push(`| ${k.label} | ${k.content} | ${k.output || ''} |`);
    L.push('');
    if (r.caution) { L.push(`> ${r.caution}`); L.push(''); }
  }

  L.push('# 横向专题');
  L.push('');
  for (const c of C.crossCutting) {
    L.push(`## ${c.mark} · ${c.title}`);
    L.push('');
    for (const it of c.items) {
      const r = RES[it.resourceId]; const sc = SRC[r.sourceId];
      L.push(`- **${sc.abbr}** [${it.label}](${r.url})`);
    }
    L.push('');
  }

  L.push('---');
  L.push('');
  L.push(`*本文件由 \`build/build.mjs\` 从 \`data/curriculum.json\` 自动生成，请勿手工编辑。*`);
  return L.join('\n') + '\n';
}

/* ============================================================
   CSV
   ============================================================ */
function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(rows) {
  // 加 BOM，Excel 打开中文不乱码
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function buildResourcesCsv() {
  const rows = [['资源ID', '来源标记', '来源仓库', '来源定位', '标签', '类型', 'URL', '所属关卡', '所属模块', '模块序号', '核验日']];
  for (const s of C.stages) {
    for (const m of s.modules) {
      for (const rr of m.resources) {
        const r = RES[rr.resourceId]; const sc = SRC[r.sourceId];
        rows.push([r.id, sc.abbr, sc.repo, sc.roleLabel, rr.label, r.type, r.url,
          `${s.order} ${s.title}`, m.title, `${String(s.order).padStart(2, '0')}.${m.order}`, C.meta.verifiedAt]);
      }
    }
  }
  for (const c of C.crossCutting) {
    for (const it of c.items) {
      const r = RES[it.resourceId]; const sc = SRC[r.sourceId];
      rows.push([r.id, sc.abbr, sc.repo, sc.roleLabel, it.label, r.type, r.url,
        '横向专题 ' + c.mark, c.title, '', C.meta.verifiedAt]);
    }
  }
  return toCsv(rows);
}

function buildStagesCsv() {
  const rows = [['关卡序号', '关卡标题', '时间', '是否分水岭', '目标能力', '备注', '模块数', '资源数', '模块清单']];
  for (const s of C.stages) {
    const resCount = s.modules.reduce((a, m) => a + m.resources.length, 0);
    rows.push([s.order, s.title, s.duration, s.key ? '是' : '否', s.goal, s.note || '',
      s.modules.length, resCount, s.modules.map(m => m.title).join(' / ')]);
  }
  return toCsv(rows);
}

/* ============================================================
   Mermaid
   ============================================================ */
function buildMermaid() {
  const L = ['flowchart TD'];
  L.push('  start([开始]) --> s0');
  for (const s of C.stages) {
    const label = `${s.num} ${s.title}<br/><small>${s.duration}</small>`;
    L.push(`  s${s.order}["${label}"]`);
  }
  for (let i = 0; i < C.stages.length - 1; i++) {
    L.push(`  s${C.stages[i].order} --> s${C.stages[i + 1].order}`);
  }
  L.push('');
  L.push('  %% 横向专题（贯穿）');
  for (const c of C.crossCutting) {
    L.push(`  x${c.order}(["${c.mark} ${c.title}"])`);
  }
  L.push('');
  L.push('  %% 关卡 → 要点模块');
  for (const s of C.stages) {
    for (const m of s.modules.slice(0, 3)) {
      const id = `m${s.order}_${m.order}`;
      const t = m.title.replace(/"/g, "'");
      L.push(`  s${s.order} -.-> ${id}["${t}"]`);
    }
  }
  L.push('');
  L.push('  classDef stage fill:#EAF1FD,stroke:#1A66E0,color:#1D2129;');
  L.push('  classDef cross fill:#F2F4F7,stroke:#C9CED8,color:#4E5969;');
  L.push('  class ' + C.stages.map(s => 's' + s.order).join(',') + ' stage;');
  L.push('  class ' + C.crossCutting.map(c => 'x' + c.order).join(',') + ' cross;');
  return L.join('\n') + '\n';
}

/* ============================================================
   OPML（可导入 XMind / OmniOutliner / 幕布）
   ============================================================ */
function buildOpml() {
  const escXml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const node = (text, children = [], attrs = '') =>
    `      <outline text="${escXml(text)}"${attrs}>${children.join('')}</outline>`;
  const leaf = (text, url) => `      <outline text="${escXml(text)}" _note="${escXml(url)}"/>`;

  const body = [];
  for (const s of C.stages) {
    const mods = s.modules.map(m => {
      const leaves = m.resources.map(rr => {
        const r = RES[rr.resourceId]; const sc = SRC[r.sourceId];
        return leaf(`[${sc.abbr}] ${rr.label}`, r.url);
      });
      return node(m.title, leaves);
    });
    body.push(node(`第 ${s.order} 关 · ${s.title}（${s.duration}）`, mods,
      ` _note="${escXml(s.goal)}"`));
  }
  const crossNodes = C.crossCutting.map(c => {
    const leaves = c.items.map(it => {
      const r = RES[it.resourceId]; const sc = SRC[r.sourceId];
      return leaf(`[${sc.abbr}] ${it.label}`, r.url);
    });
    return node(`${c.mark} ${c.title}`, leaves);
  });
  const routeNodes = C.routes.map(r => {
    const leaves = r.weeks.map(k => leaf(`${k.label}：${k.content}`, ''));
    return node(r.title + ' · ' + r.subtitle, leaves);
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${escXml(C.meta.title)}</title>
    <dateCreated>${new Date().toISOString()}</dateCreated>
    <ownerName>ai-pm-learning-map</ownerName>
  </head>
  <body>
    <outline text="${escXml(C.meta.title)}">
${body.join('\n')}
${node('横向专题', crossNodes).trimStart()}
${node('推荐路线', routeNodes).trimStart()}
    </outline>
  </body>
</opml>
`;
}

/* ============================================================
   JSON / JSONL
   ============================================================ */
function buildJsonFull() {
  return JSON.stringify(C, null, 2) + '\n';
}
function buildJsonMin() {
  // 去掉冗余字段，保留渲染与查询所需
  const min = {
    meta: C.meta,
    sources: C.sources.map(s => ({ id: s.id, abbr: s.abbr, name: s.name, repo: s.repo, role: s.role, roleLabel: s.roleLabel, updated: s.updated, license: s.license })),
    stages: C.stages.map(s => ({
      id: s.id, order: s.order, num: s.num, title: s.title, tag: s.tag, key: s.key, goal: s.goal,
      modules: s.modules.map(m => ({ id: m.id, order: m.order, title: m.title, resources: m.resources }))
    })),
    crossCutting: C.crossCutting,
    routes: C.routes,
    resources: C.resources.map(r => ({ id: r.id, sourceId: r.sourceId, label: r.label, url: r.url, type: r.type })),
  };
  return JSON.stringify(min) + '\n';
}
function buildJsonl() {
  return C.resources.map(r => JSON.stringify({
    id: r.id, source: r.sourceId, sourceAbbr: SRC[r.sourceId].abbr,
    label: r.label, type: r.type, url: r.url,
    parents: C.stages.flatMap(s => s.modules.filter(m => m.resources.some(x => x.resourceId === r.id))
      .map(m => ({ stage: s.title, stageOrder: s.order, module: m.title, moduleId: m.id })))
      .concat(C.crossCutting.filter(c => c.items.some(i => i.resourceId === r.id))
        .map(c => ({ cross: c.title, crossMark: c.mark })))
  })).join('\n') + '\n';
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const HTML_CSS = fs.readFileSync(path.join(ROOT, 'build', 'template.css'), 'utf8');

/* ============================================================
   run
   ============================================================ */
const t0 = Date.now();
if (want('html')) {
  const html = buildHtml();
  // 自检：抽取内联脚本，用 Node 的 vm 做语法校验，防止转义错误导致整段脚本静默失效
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (m) {
    try {
      new (await import('node:vm')).Script(m[1], { filename: 'index.html<script>' });
    } catch (e) {
      console.error('❌ 生成的 HTML 内联脚本存在语法错误：');
      console.error('   ' + e.message);
      console.error('   构建已中止，避免产出打不开的页面。');
      process.exit(1);
    }
  } else {
    console.error('❌ 未能在生成的 HTML 中找到内联脚本');
    process.exit(1);
  }
  w('index.html', html);
}
if (want('library')) { const lr = buildLibrary(); written.push({ name: `library/ (${lr.docs} 篇文档 + 4 个专题页)`, bytes: 0 }); }
if (want('md')) w('learning-map.md', buildMd());
if (want('csv')) { w('resources.csv', buildResourcesCsv()); w('stages.csv', buildStagesCsv()); }
if (want('json')) { w('curriculum.json', buildJsonFull()); w('curriculum.min.json', buildJsonMin()); }
if (want('jsonl')) w('resources.jsonl', buildJsonl());
if (want('mermaid')) w('map.mmd', buildMermaid());
if (want('opml')) w('map.opml', buildOpml());

const ms = Date.now() - t0;
console.log(`✅ 生成完成（${ms}ms）→ dist/`);
for (const f of written) {
  console.log(`   ${String(f.bytes).padStart(8)} B  ${f.name}`);
}
console.log(`\n   共 ${written.length} 个产物，全部源自 data/curriculum.json`);
console.log(`   ${C.meta.stats.resources} 条唯一资源 · ${C.meta.stats.references} 处引用（${C.meta.stats.references - C.meta.stats.resources} 条被复用在多处）`);
console.log(`   提示：Excel 工作簿需单独生成 → python3 build/build_xlsx.py`);
