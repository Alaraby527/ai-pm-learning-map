/**
 * render.mjs — 纯渲染函数（无 DOM 依赖）
 *
 * 构建时（Node）预渲染静态 HTML，写进 dist/index.html，保证不执行 JS 也有完整内容。
 * 类名与 build/template.css 的设计系统一一对应。
 */

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC_MAP[c]);

const pad2 = n => String(n).padStart(2, '0');

/* ---------- 资源标签：中性底色 + 来源色点（颜色只占一个点，避免满屏彩色） ---------- */
export function renderTag(r, sc, label) {
  return `<a class="tag" data-src="${esc(r.sourceId)}" href="${esc(r.url)}" target="_blank" rel="noopener"`
    + ` title="${esc(sc.name + ' · ' + label)}"><span class="tag-dot"></span>`
    + `<span class="tag-src">${esc(sc.abbr)}</span>${esc(label)}</a>`
    + (r.local ? `<a class="tag-local" href="${esc(r.local)}" title="站内阅读全文">全文</a>` : '');
}

/* ============================================================
   顶部统计
   ============================================================ */
export function renderStats(meta, sourceCount) {
  const st = meta.stats;
  return `${sourceCount} 个来源 · ${st.stages} 个关卡 · ${st.modules} 个模块 · ${st.resources} 条资源，全部实测可达`;
}

export function renderSourceFooter(sources) {
  return '来源：' + sources.map(s => s.repo).join(' · ');
}

/* ============================================================
   来源筛选
   ============================================================ */
export function renderLegend(sources, resources) {
  const counts = {};
  for (const r of resources) counts[r.sourceId] = (counts[r.sourceId] || 0) + 1;
  return '<span class="lab">按来源筛选</span>'
    + '<button class="chip" data-s="all" aria-pressed="true">全部</button>'
    + sources.map(s => {
      const n = counts[s.id] || 0;
      return `<button class="chip" data-s="${esc(s.id)}" aria-pressed="false" title="${esc(s.roleLabel)}">`
        + `<span class="dot"></span>${esc(s.abbr)} · ${esc(s.name)}<span class="n">${n}</span></button>`;
    }).join('');
}

/* ============================================================
   关卡与模块
   结构：结论常显，详解/例子/误区/延伸阅读收进 <details>（渐进披露）
   ============================================================ */
export function renderStages(stages, resMap, srcMap, contentMap) {
  return stages.map(s => {
    const mods = s.modules.map(m => {
      const c = contentMap[m.id];
      const tags = m.resources.map(rr => {
        const r = resMap[rr.resourceId];
        return renderTag(r, srcMap[r.sourceId], rr.label);
      }).join('');
      const srcs = [...new Set(m.resources.map(x => resMap[x.resourceId].sourceId))].join(',');

      let detail = '';
      if (c) {
        detail = `<div class="mod-body">${c.body.map(b => `<p>${esc(b)}</p>`).join('')}</div>`
          + `<div class="mod-box eg"><b>具体例子</b>${esc(c.example)}</div>`
          + `<div class="mod-box pit"><b>常见误区</b>${esc(c.pitfall)}</div>`;
      }
      detail += `<div class="mod-src"><div class="mod-src-lab">延伸阅读 · ${m.resources.length} 篇</div>`
        + `<div class="mod-src-list">${tags}</div></div>`;

      const paraN = c ? c.body.length : 0;
      return `<div class="mod" id="${esc(m.id)}" data-mod="${esc(m.id)}" data-srcs="${esc(srcs)}" data-done="false">`
        + `<div class="mod-head"><span class="mod-id">${pad2(s.order)}.${m.order}</span>`
        + `<h3 class="mod-title">${esc(m.title)}</h3></div>`
        + (c ? `<div class="mod-core">${esc(c.core)}</div>` : '')
        + (m.note ? `<div class="mod-note">${esc(m.note)}</div>` : '')
        + `<details class="mod-more"><summary>`
        + `<span class="when-closed">展开详解 · ${paraN} 段要点、例子、误区</span>`
        + `<span class="when-open">收起</span></summary>${detail}</details>`
        + `</div>`;
    }).join('');

    return `<article class="stage" id="${esc(s.id)}" data-k="${s.order}">`
      + `<div class="stage-head">`
      + `<span class="stage-num">${esc(s.num)}</span>`
      + `<div class="stage-title"><h2>${esc(s.title)}</h2><p>${esc(s.goal)}</p></div>`
      + `<span class="stage-badge${s.key ? ' key' : ''}">${esc(s.tag)}</span>`
      + `</div>`
      + `<div class="stage-body">`
      + (s.note ? `<p class="stage-note">${esc(s.note)}</p>` : '')
      + mods
      + `</div></article>`;
  }).join('\n');
}

/* ============================================================
   推荐路线
   ============================================================ */
export function renderRoutes(routes) {
  return routes.map(r => {
    const rows = r.weeks.map(k =>
      `<div class="route-step"><span class="route-wk">${esc(k.label)}</span>`
      + `<span class="route-ct">${esc(k.content)}</span>`
      + (k.output ? `<span class="route-out">产出 · ${esc(k.output)}</span>` : '')
      + `</div>`).join('');
    return `<div class="route" data-route="${esc(r.id)}">`
      + `<h3>${esc(r.title)}</h3><p class="sub">${esc(r.subtitle)}</p>`
      + `<div class="route-steps">${rows}</div>`
      + (r.caution ? `<p class="route-caution">${esc(r.caution)}</p>` : '')
      + `</div>`;
  }).join('\n');
}

/* ============================================================
   横向专题
   ============================================================ */
export function renderCrossCutting(crossCutting, resMap, srcMap) {
  return crossCutting.map(c => {
    const items = c.items.map(it => {
      const r = resMap[it.resourceId];
      const sc = srcMap[r.sourceId];
      return `<li><a href="${esc(r.url)}" target="_blank" rel="noopener" data-src="${esc(r.sourceId)}">${esc(it.label)}</a>`
        + (r.local ? `<a class="tag-local" href="${esc(r.local)}">全文</a>` : '')
        + `<span class="who">${esc(sc.abbr)}</span></li>`;
    }).join('');
    return `<div class="cross"><h3><span class="mk">${esc(c.mark)}</span>${esc(c.title)}</h3>`
      + `<ul>${items}</ul></div>`;
  }).join('\n');
}

/* ============================================================
   进度面板骨架
   ============================================================ */
export function renderProgressSkeleton(stages) {
  return stages.map(s =>
    `<div class="pstage" data-stage="${s.order}">`
    + `<span class="pstage-name">${s.order} ${esc(s.title)}</span>`
    + `<span class="pstage-track"><span class="pstage-fill" style="width:0%"></span></span>`
    + `<span class="pstage-pct">0%</span>`
    + `</div>`
  ).join('');
}


/* ============================================================
   蛇形路线（参考 Datawhale 学习路线）
   2 行 × 3 站：第 1 行从左到右，右侧折返，第 2 行从右到左。
   大圆圈是关卡，下面挂着本关的模块小站；连线按「起点关是否通过」逐段着色。
   ============================================================ */
const LOCK_SVG = '<svg viewBox="0 0 16 16" width="9" height="9" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const PER_ROW = 3;

export function renderRoute(stages) {
  const list = [...stages].sort((a, b) => a.order - b.order);
  if (list.length !== PER_ROW * 2) {
    throw new Error(`蛇形路线按 2 行 × ${PER_ROW} 站设计，当前有 ${list.length} 关，需要调整 renderRoute 和 CSS`);
  }
  return list.map((s, i) => {
    const row = Math.floor(i / PER_ROW) + 1;
    const idx = i % PER_ROW;
    const col = row % 2 === 1 ? idx + 1 : PER_ROW - idx;
    const st = s.order === 0 ? 'current' : 'locked';
    // 每关只画「通往下一关」的线。行末的线向下折返：上半在本格（turn-out），下半在下一格（turn-in）。
    const last = i === list.length - 1;
    const turnOut = idx === PER_ROW - 1 && !last;
    const turnIn = i > 0 && idx === 0;
    const lines = (turnIn ? `<i class="ln turn-in todo" data-seg="${list[i - 1].order}"></i>` : '')
      + (last ? '' : `<i class="ln ${turnOut ? 'turn-out' : 'out'} todo" data-seg="${s.order}"></i>`);
    const mods = s.modules.map(m =>
      `<li><a class="mmod" href="#${esc(m.id)}" data-mod="${esc(m.id)}" data-done="false">`
      + `<i class="mm-dot"></i><span>${esc(m.title)}</span></a></li>`).join('');
    return `<div class="mst" data-row="${row}" data-st="${st}" style="--col:${col};--row:${row}">`
      + lines
      + `<button class="mnode" data-st="${st}" data-stage="${esc(s.id)}" data-order="${s.order}"`
      + ` aria-label="第 ${s.order} 关 ${esc(s.title)}">`
      + `<span class="mdot">${esc(s.num)}<span class="mlock"${st === 'locked' ? '' : ' hidden'}>${LOCK_SVG}</span></span>`
      + `<span class="mtext"><span class="mlabel">${esc(s.title)}</span>`
      + `<span class="msub">${esc(s.duration.replace(/\s*·\s*分水岭/, ''))}</span>`
      + (s.key ? '<span class="mkey">分水岭</span>' : '')
      + `<span class="mcount">0/${s.modules.length} 模块</span></span></button>`
      + `<ol class="mmods">${mods}</ol></div>`;
  }).join('\n');
}

export function renderMapLegend() {
  return `<span><i style="background:var(--success)"></i>已通过</span>`
    + `<span><i style="background:var(--accent)"></i>当前</span>`
    + `<span><i style="background:var(--text-2)"></i>已解锁</span>`
    + `<span><i style="border:1px dashed var(--line-hi)"></i>未解锁</span>`;
}

/* ============================================================
   水平测试
   ============================================================ */
export function renderQuiz(placement) {
  const dimMap = Object.fromEntries(placement.dimensions.map(d => [d.id, d]));
  return placement.questions.map((q, i) => {
    const dim = dimMap[q.dimension];
    return `<div class="qslide" data-q="${esc(q.id)}" data-dim="${esc(q.dimension)}"${i === 0 ? '' : ' hidden'}>`
      + `<div class="qdim">${esc(dim.title)}</div>`
      + `<div class="qstem">${esc(q.stem)}</div>`
      + `<div class="qopts">`
      + q.options.map(o =>
        `<button class="qopt" data-opt="${esc(o.id)}" data-q="${esc(q.id)}">`
        + `<span class="k">${esc(o.id.toUpperCase())}</span><span>${esc(o.text)}</span></button>`).join('')
      + `</div></div>`;
  }).join('\n');
}

export function renderPlacementSkeleton(dimensions) {
  return dimensions.map(d =>
    `<div class="dim" data-dim="${esc(d.id)}" data-lv="none">`
    + `<div class="dim-head"><span class="dim-name">${esc(d.title)}</span><span class="dim-pct">—</span></div>`
    + `<div class="dim-track"><div class="dim-fill" style="width:0%"></div></div>`
    + `<div class="dim-desc">${esc(d.desc)}</div>`
    + `</div>`).join('');
}

export function placementPayload(placement) {
  return {
    meta: placement.meta,
    thresholds: placement.scoringRules.thresholds,
    levelMap: placement.scoringRules.levelMap,
    dimensions: placement.dimensions,
    questions: placement.questions.map(q => ({
      id: q.id,
      dimension: q.dimension,
      stem: q.stem,
      why: q.why,
      options: q.options.map(o => ({ id: o.id, text: o.text, score: o.score, feedback: o.feedback })),
    })),
  };
}

/* ============================================================
   徽章
   ============================================================ */
export function renderBadgeWall(badges) {
  return badges.map(b =>
    `<div class="badge" data-badge="${esc(b.id)}" data-earned="false"${b.rare ? ' data-rare="true"' : ''} title="${esc(b.desc)}">`
    + `<span class="badge-icon">${esc(b.icon)}</span>`
    + `<span class="badge-name">${esc(b.name)}</span>`
    + `<span class="badge-desc">${esc(b.desc)}</span>`
    + `</div>`).join('');
}
