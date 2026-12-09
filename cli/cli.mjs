#!/usr/bin/env node
/**
 * cli.mjs — 命令行查询工具（终端里的学习地图）
 *
 * 用法:
 *   node cli/cli.mjs                          概览
 *   node cli/cli.mjs stages                   列出所有关卡
 *   node cli/cli.mjs stage 2                  看第 2 关详情
 *   node cli/cli.mjs search 评测               全库搜索
 *   node cli/cli.mjs source wei               看某个来源的全部资源
 *   node cli/cli.mjs route 12w                看某条路线
 *   node cli/cli.mjs next 2 3                 第 2 关第 3 个模块的下一步
 *   node cli/cli.mjs open 2 2                 打印第 2 关第 2 模块的所有链接
 *   node cli/cli.mjs stats                    来源分布统计
 *   node cli/cli.mjs export md|csv|json       输出到 stdout
 *
 * 全局选项:
 *   --json       以 JSON 输出（便于脚本消费）
 *   --no-color   关闭颜色
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadProgress, saveProgress, computeProgress, markItem, setActiveRoute,
  computeUnlock, loadPlacement, scorePlacement, PROGRESS_PATH,
} from '../build/progress.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = path.join(ROOT, 'data', 'curriculum.json');
const DIST = path.join(ROOT, 'dist');

const argv = process.argv.slice(2);
const AS_JSON = argv.includes('--json');
const NO_COLOR = argv.includes('--no-color') || !process.stdout.isTTY || !!process.env.NO_COLOR;
const HELP_FLAGS = new Set(['--help', '-h']);
// --help / -h 是「命令」而非标志，需保留；其余 --xxx 作为标志剥离
const args = argv.filter(a => !a.startsWith('--') || HELP_FLAGS.has(a));

const C = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const SRC = Object.fromEntries(C.sources.map(s => [s.id, s]));
const RES = Object.fromEntries(C.resources.map(r => [r.id, r]));

/** 把内部引用 {resourceId,label} 展开成可直接消费的对象（带 url / 来源） */
const expand = (rr, labelOverride) => {
  const r = RES[rr.resourceId];
  const s = SRC[r.sourceId];
  return {
    label: labelOverride ?? rr.label ?? r.label,
    url: r.url,
    type: r.type,
    sourceId: r.sourceId,
    source: s.abbr,
    repo: s.repo,
  };
};
const expandStage = st => ({
  id: st.id, order: st.order, num: st.num, title: st.title,
  duration: st.duration, key: st.key, goal: st.goal, note: st.note ?? null,
  modules: st.modules.map(m => ({
    id: m.id, order: m.order, title: m.title, note: m.note ?? null,
    resources: m.resources.map(rr => expand(rr)),
  })),
});

const useColor = !NO_COLOR;
const c = (code, s) => useColor ? `\x1b[${code}m${s}\x1b[0m` : s;
const bold = s => c('1', s);
const dim = s => c('2', s);
const cyan = s => c('36', s);
const green = s => c('32', s);
const yellow = s => c('33', s);
const magenta = s => c('35', s);
const blue = s => c('34', s);

const SRC_COLOR = { xue: blue, wei: green, ku: yellow, ce: magenta, xuan: cyan };
const paintSource = id => (SRC_COLOR[id] || (x => x))(`[${SRC[id]?.abbr ?? '?'}]`);

const out = o => console.log(JSON.stringify(o, null, 2));
const line = (s = '') => console.log(s);

/* ---------- 视图 ---------- */

function viewOverview() {
  if (AS_JSON) return out(C.meta);
  line();
  line(bold(`  ${C.meta.title}`) + dim(`  · v${C.meta.version} · 核验 ${C.meta.verifiedAt}`));
  line(dim(`  ${C.meta.subtitle}`));
  line();
  line(`  ${C.sources.length} 个来源 · ${C.meta.stats.stages} 个关卡 · ${C.meta.stats.modules} 个模块 · ${C.meta.stats.resources} 条唯一资源（${C.meta.stats.references} 处引用）`);
  line();
  line(bold('  关卡'));
  for (const s of C.stages) {
    const n = s.modules.reduce((a, m) => a + m.resources.length, 0);
    const key = s.key ? yellow(' ◆分水岭') : '';
    line(`   ${String(s.order).padStart(2)}  ${bold(s.title.padEnd(10))} ${dim(s.duration.padEnd(14))} ${String(n).padStart(3)} 链接${key}`);
  }
  line();
  line(bold('  横向专题'));
  for (const x of C.crossCutting) {
    line(`   ${x.mark}   ${x.title} ${dim('(' + x.items.length + ')')}`);
  }
  line();
  line(dim('  试试: cli.mjs stage 2  |  cli.mjs search 评测  |  cli.mjs route 12w  |  cli.mjs --help'));
  line();
}

function viewStages() {
  if (AS_JSON) return out(C.stages.map(s => ({ id: s.id, order: s.order, title: s.title, duration: s.duration, key: s.key, modules: s.modules.length, goal: s.goal })));
  for (const s of C.stages) {
    line();
    line(bold(`第 ${s.order} 关 · ${s.title}`) + dim(`  ${s.duration}`) + (s.key ? yellow('  ◆分水岭') : ''));
    line(dim('  ' + s.goal));
    for (const m of s.modules) {
      line(`    ${String(s.order).padStart(2)}.${m.order}  ${m.title} ${dim('(' + m.resources.length + ')')}`);
    }
  }
  line();
}

function viewStage(order) {
  const s = C.stages.find(x => x.order === Number(order));
  if (!s) {
    console.error(`没有第 ${order} 关。可用: ${C.stages.map(x => x.order).join(', ')}`);
    process.exit(1);
  }
  if (AS_JSON) return out(expandStage(s));
  line();
  line(bold(`第 ${s.order} 关 · ${s.title}`) + dim(`  ${s.duration}`) + (s.key ? yellow('  ◆ 分水岭') : ''));
  line();
  line(bold('  目标能力  ') + s.goal);
  if (s.note) line(dim('  ' + s.note));
  line();
  for (const m of s.modules) {
    line(`  ${bold(`${String(s.order).padStart(2)}.${m.order}`)} ${bold(m.title)}`);
    if (m.note) line(dim('      ' + m.note));
    for (const rr of m.resources) {
      const r = RES[rr.resourceId];
      line(`      ${paintSource(r.sourceId)} ${rr.label}`);
      line(dim(`           ${r.url}`));
    }
    line();
  }
}

function viewSearch(kw) {
  if (!kw) {
    console.error('用法: cli.mjs search <关键词>');
    process.exit(1);
  }
  const k = kw.toLowerCase();
  const hits = [];
  for (const s of C.stages) for (const m of s.modules) for (const rr of m.resources) {
    const r = RES[rr.resourceId];
    if ((rr.label + m.title + s.title).toLowerCase().includes(k))
      hits.push({ r, label: rr.label, ctx: `第${s.order}关 · ${m.title}` });
  }
  for (const x of C.crossCutting) for (const it of x.items) {
    const r = RES[it.resourceId];
    if ((it.label + x.title).toLowerCase().includes(k))
      hits.push({ r, label: it.label, ctx: `横向${x.mark} · ${x.title}` });
  }
  if (AS_JSON) return out(hits.map(h => ({
    label: h.label, url: h.r.url, type: h.r.type,
    sourceId: h.r.sourceId, source: SRC[h.r.sourceId].abbr, context: h.ctx,
  })));
  if (!hits.length) {
    line(dim(`没有匹配「${kw}」的资源。`));
    return;
  }
  line();
  line(bold(`搜索「${kw}」`) + dim(`  找到 ${hits.length} 条`));
  line();
  for (const h of hits) {
    line(`  ${paintSource(h.r.sourceId)} ${h.label}`);
    line(dim(`      ${h.ctx}  ·  ${h.r.url}`));
  }
  line();
}

function viewSource(id) {
  const s = SRC[id];
  if (!s) {
    console.error(`未知来源「${id}」。可用: ${Object.entries(SRC).map(([k, v]) => `${k}(${v.abbr})`).join(', ')}`);
    process.exit(1);
  }
  const items = [];
  for (const st of C.stages) for (const m of st.modules) for (const rr of m.resources) {
    const r = RES[rr.resourceId];
    if (r.sourceId === id) items.push({ label: rr.label, url: r.url, ctx: `第${st.order}关 · ${m.title}` });
  }
  for (const x of C.crossCutting) for (const it of x.items) {
    const r = RES[it.resourceId];
    if (r.sourceId === id) items.push({ label: it.label, url: r.url, ctx: `横向${x.mark} · ${x.title}` });
  }
  if (AS_JSON) return out({
    source: { id: s.id, abbr: s.abbr, name: s.name, repo: s.repo, role: s.role, roleLabel: s.roleLabel },
    total: items.length,
    items: items.map(i => ({ label: i.label, url: i.url, context: i.ctx })),
  });
  line();
  line(bold(`${s.abbr} · ${s.name}`) + dim(`  ${s.repo}  ·  ${s.size}  ·  ${s.license}`));
  line(dim(`  ${s.roleLabel} — ${s.summary}`));
  line();
  line(bold(`  本图引用 ${items.length} 条`));
  line();
  for (const it of items) {
    line(`  ${it.label}`);
    line(dim(`      ${it.ctx}  ·  ${it.url}`));
  }
  line();
}

function viewRoute(id) {
  const r = C.routes.find(x => x.id === id || x.id.endsWith(id));
  if (!r) {
    console.error(`未知路线「${id}」。可用: ${C.routes.map(x => x.id).join(', ')}`);
    process.exit(1);
  }
  if (AS_JSON) return out(r);
  line();
  line(bold(r.title) + dim(`  · ${r.subtitle}`));
  if (r.audience) line(dim(`  适用: ${r.audience}`));
  line();
  for (const w of r.weeks) {
    line(`  ${bold(String(w.label).padEnd(22))} ${w.content}`);
    if (w.output) line(dim(`  ${' '.repeat(22)} → 产出: ${w.output}`));
  }
  if (r.caution) {
    line();
    line(yellow('  ⚠ ' + r.caution));
  }
  line();
}

function viewOpen(stageOrder, modOrder) {
  const s = C.stages.find(x => x.order === Number(stageOrder));
  if (!s) { console.error(`没有第 ${stageOrder} 关`); process.exit(1); }
  const m = s.modules.find(x => x.order === Number(modOrder));
  if (!m) { console.error(`第 ${s.order} 关没有第 ${modOrder} 个模块`); process.exit(1); }
  if (AS_JSON) return out({
    stage: { order: s.order, title: s.title },
    module: { order: m.order, title: m.title, note: m.note ?? null },
    links: m.resources.map(rr => expand(rr)),
  });
  line();
  line(bold(`${s.order}.${m.order} ${m.title}`));
  if (m.note) line(dim('  ' + m.note));
  line();
  for (const rr of m.resources) {
    const r = RES[rr.resourceId];
    line(`  ${paintSource(r.sourceId)} ${rr.label}`);
    line(`      ${r.url}`);
  }
  line();
}

function viewNextTodo() {
  const P = loadProgress();
  const pr = computeProgress(C, P);
  // 优先沿当前路线推进；否则按关卡顺序找第一个未完成模块
  let target = null, reason = '';

  if (P.activeRoute) {
    const route = pr.routes.find(r => r.id === P.activeRoute);
    const step = route && route.steps.find(x => !x.complete);
    if (step) {
      const r = C.routes.find(x => x.id === P.activeRoute);
      const week = r.weeks[route.steps.indexOf(step)];
      for (const ref of week.refs || []) {
        if (ref.startsWith('mod-')) {
          if (!P.items[ref]?.done) { target = ref; reason = `当前路线 ${route.title} · ${step.label}`; break; }
        } else if (ref.startsWith('stage-')) {
          const st = C.stages.find(x => x.id === ref);
          const m = st && st.modules.find(x => !P.items[x.id]?.done);
          if (m) { target = m.id; reason = `当前路线 ${route.title} · ${step.label}`; break; }
        }
      }
    }
  }

  if (!target) {
    for (const st of pr.byStage) {
      const m = st.modules.find(x => !x.done);
      if (m) { target = m.id; reason = '按关卡顺序推进'; break; }
    }
  }

  if (!target) {
    if (AS_JSON) return out({ complete: true, summary: pr.summary });
    line();
    line(green('  🎉 全部模块已完成！'));
    line(dim('  可以回头重读第 2 关的评测集模块，或开始做自己的项目。'));
    line();
    return;
  }

  const nodes = [];
  for (const st of C.stages) {
    for (const m of st.modules) {
      nodes.push({ id: m.id, stage: st, module: m });
    }
  }
  const hit = nodes.find(n => n.id === target);
  const links = hit.module.resources.map(rr => ({ label: rr.label, url: RES[rr.resourceId].url, sourceId: RES[rr.resourceId].sourceId }));

  if (AS_JSON) return out({
    next: { id: target, title: hit.module.title, stage: hit.stage.title, stageOrder: hit.stage.order, note: hit.module.note ?? null },
    reason, links, summary: pr.summary,
  });

  line();
  line(bold(`  下一步 → 第 ${hit.stage.order} 关 · ${hit.module.title}`));
  line(dim(`  ${reason}  ·  总进度 ${pr.summary.percent}%`));
  if (hit.module.note) line(dim('  ' + hit.module.note));
  line();
  for (const l of links) {
    line(`  ${paintSource(l.sourceId)} ${l.label}`);
    line(dim(`      ${l.url}`));
  }
  line(dim(`  完成后: cli.mjs done ${hit.stage.order} ${hit.module.order}`));
  line();
}

function viewNext(stageOrder, modOrder) {
  // 给出当前模块的「下一步」建议：同关下一模块，否则下一关第一模块
  const s = C.stages.find(x => x.order === Number(stageOrder));
  if (!s) { console.error(`没有第 ${stageOrder} 关`); process.exit(1); }
  const idx = s.modules.findIndex(x => x.order === Number(modOrder));
  if (idx < 0) { console.error(`第 ${s.order} 关没有第 ${modOrder} 个模块`); process.exit(1); }
  const cur = s.modules[idx];
  let next, where;
  if (idx + 1 < s.modules.length) {
    next = s.modules[idx + 1];
    where = `第 ${s.order} 关`;
  } else {
    const ns = C.stages.find(x => x.order === s.order + 1);
    if (!ns) { line(dim('已经是最后一关的最后一个模块了。')); return; }
    next = ns.modules[0];
    where = `第 ${ns.order} 关 · ${ns.title}`;
  }
  if (AS_JSON) return out({
    current: { stageOrder: s.order, module: cur.title },
    next: { title: next.title, note: next.note ?? null },
    where,
    links: next.resources.map(rr => expand(rr)),
  });
  line();
  line(dim('  当前  ') + cur.title);
  line(bold('  下一步 ') + next.title + dim(`  (${where})`));
  if (next.note) line(dim('  ' + next.note));
  line();
  for (const rr of next.resources) {
    const r = RES[rr.resourceId];
    line(`  ${paintSource(r.sourceId)} ${rr.label}`);
    line(`      ${r.url}`);
  }
  line();
}

function viewStats() {
  const bySource = {};
  for (const s of C.sources) bySource[s.id] = 0;
  for (const st of C.stages) for (const m of st.modules) for (const rr of m.resources) bySource[RES[rr.resourceId].sourceId]++;
  for (const x of C.crossCutting) for (const it of x.items) bySource[RES[it.resourceId].sourceId]++;
  const byType = {};
  for (const r of C.resources) byType[r.type] = (byType[r.type] || 0) + 1;

  if (AS_JSON) return out({ uniqueResources: C.resources.length, references: C.meta.stats.references, bySource, byType, stats: C.meta.stats });
  line();
  line(bold('  来源分布') + dim(`  （按引用计数，共 ${C.meta.stats.references} 处）`));
  const max = Math.max(...Object.values(bySource));
  for (const s of C.sources) {
    const n = bySource[s.id];
    const bar = '█'.repeat(Math.round(n / max * 28));
    line(`  ${paintSource(s.id)} ${s.name.padEnd(12)} ${String(n).padStart(4)}  ${(SRC_COLOR[s.id] || (x => x))(bar)}`);
  }
  line();
  line(bold('  资源类型'));
  for (const [t, n] of Object.entries(byType).sort((a, b) => b[1] - a[1])) {
    line(`  ${t.padEnd(12)} ${String(n).padStart(4)}`);
  }
  line();
}

function viewExport(kind) {
  const map = { md: 'learning-map.md', csv: 'resources.csv', json: 'curriculum.json', mmd: 'map.mmd', opml: 'map.opml' };
  const f = map[kind];
  if (!f) { console.error(`未知格式「${kind}」。可用: ${Object.keys(map).join(', ')}`); process.exit(1); }
  const p = path.join(DIST, f);
  if (!fs.existsSync(p)) { console.error(`dist/${f} 不存在，请先运行 node build/build.mjs`); process.exit(1); }
  process.stdout.write(fs.readFileSync(p));
}

function progressBar(percent, width = 24) {
  const filled = Math.round(percent / 100 * width);
  return '▓'.repeat(filled) + '░'.repeat(width - filled);
}

function viewProgress() {
  const P = loadProgress();
  const pr = computeProgress(C, P);
  if (AS_JSON) return out({ progressPath: PROGRESS_PATH, ...pr, items: Object.keys(P.items).length });

  const s = pr.summary;
  line();
  line(bold('  学习进度'));
  line();
  line(`  ${progressBar(s.percent)}  ${bold(s.percent + '%')}  ${s.doneModules}/${s.totalModules} 模块 · ${s.doneStages}/${s.totalStages} 关完成`);
  if (s.activeRoute) {
    const r = pr.routes.find(x => x.id === s.activeRoute);
    line(dim(`  当前路线: ${r ? r.title : s.activeRoute}`) + (r ? dim(`  ${r.percent}%`) : ''));
  }
  line();
  for (const st of pr.byStage) {
    const mark = st.complete ? green('✓') : ' ';
    const bar = st.percent === 100 ? green(progressBar(100, 12)) : progressBar(st.percent, 12);
    line(`  ${mark} ${String(st.order).padStart(2)}  ${st.title.padEnd(10)} ${bar} ${String(st.percent + '%').padStart(4)}  ${dim(st.done + '/' + st.total)}`);
  }
  line();
  if (Object.keys(P.items).length === 0) {
    line(dim('  还没有开始。试试: cli.mjs start  |  cli.mjs done 0 1'));
  } else {
    line(dim(`  已记录 ${Object.keys(P.items).length} 项 · 进度文件 ${path.relative(ROOT, PROGRESS_PATH)}`));
  }
  line();
}

function viewDone(stageOrder, modOrder, unmark) {
  const P = loadProgress();
  let nodeId;
  if (modOrder !== undefined && modOrder !== null) {
    const st = C.stages.find(x => x.order === Number(stageOrder));
    if (!st) { console.error(`没有第 ${stageOrder} 关`); process.exit(1); }
    const m = st.modules.find(x => x.order === Number(modOrder));
    if (!m) { console.error(`第 ${st.order} 关没有第 ${modOrder} 个模块`); process.exit(1); }
    nodeId = m.id;
  } else {
    const st = C.stages.find(x => x.order === Number(stageOrder));
    if (!st) { console.error(`没有第 ${stageOrder} 关`); process.exit(1); }
    nodeId = st.id;
  }
  const r = markItem(C, P, nodeId, !unmark);
  if (r.error) { console.error(r.error); process.exit(1); }
  saveProgress(P);
  const pr = computeProgress(C, P);
  if (AS_JSON) return out({ node: nodeId, done: r.done, affected: r.affected, summary: pr.summary });
  line();
  line((r.done ? green('  ✓ 已完成  ') : yellow('  ↺ 已取消  ')) + nodeId + dim(`  (影响 ${r.affected.length} 项)`));
  line(dim(`  总进度 ${pr.summary.percent}% · ${pr.summary.doneModules}/${pr.summary.totalModules} 模块`));
  line();
}

function viewStart(routeId) {
  const P = loadProgress();
  if (!routeId) {
    // 无参数：显示可选路线
    const pr = computeProgress(C, P);
    line();
    line(bold('  选择一条路线'));
    line();
    for (const r of pr.routes) {
      const active = P.activeRoute === r.id ? green(' ← 当前') : '';
      line(`  ${bold(r.id.padEnd(12))} ${r.title.padEnd(10)} ${dim(r.subtitle)}  进度 ${r.percent}%${active}`);
    }
    line();
    line(dim('  用法: cli.mjs start route-12w'));
    line();
    return;
  }
  if (!C.routes.find(r => r.id === routeId)) {
    console.error(`未知路线「${routeId}」。可用: ${C.routes.map(r => r.id).join(', ')}`);
    process.exit(1);
  }
  setActiveRoute(P, routeId);
  saveProgress(P);
  const r = C.routes.find(x => x.id === routeId);
  if (AS_JSON) return out({ activeRoute: routeId, route: r });
  line();
  line(green('  ✓ 已选定路线 ') + bold(r.title) + dim(`  · ${r.subtitle}`));
  for (const w of r.weeks) line(`   ${String(w.label).padEnd(20)} ${w.content}`);
  line();
}

function viewReset(yes) {
  const P = loadProgress();
  if (!yes) {
    const n = Object.keys(P.items).length;
    if (!n) { line(dim('  进度本来就是空的。')); return; }
    line();
    line(yellow(`  ⚠ 这会清空全部 ${n} 项学习记录。`));
    line(dim('  确认请加 --yes: cli.mjs reset --yes'));
    line();
    return;
  }
  const n = Object.keys(P.items).length;
  saveProgress({ schemaVersion: '1.0', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), activeRoute: null, items: {} });
  line();
  line(green(`  ✓ 已清空 ${n} 项学习记录`));
  line();
}

function viewMap() {
  const P = loadProgress();
  const u = computeUnlock(C, P);
  if (AS_JSON) return out(u.map(x => ({ order: x.order, title: x.title, status: x.status, unlocked: x.unlocked, done: x.done })));

  line();
  line(bold('  学习地图'));
  line();
  const ICON = { cleared: green('●'), current: cyan('◉'), unlocked: dim('○'), locked: dim('·') };
  const LABEL = { cleared: '已通过', current: '当前', unlocked: '已解锁', locked: '未解锁' };
  u.forEach((x, i) => {
    const indent = '  ' + '    '.repeat(0);
    const icon = ICON[x.status];
    const tail = x.status === 'locked' ? dim(' 🔒') : '';
    line(`  ${icon} 第 ${x.order} 关  ${x.title.padEnd(10)} ${dim(LABEL[x.status])}${tail}`);
    if (i < u.length - 1) line(dim('     │'));
  });
  line();
  const cur = u.find(x => x.status === 'current');
  if (cur) line(dim(`  当前应学: 第 ${cur.order} 关 · ${cur.title}  →  cli.mjs stage ${cur.order}`));
  else line(green('  全部关卡已通过 🎉'));
  line();
}

function viewTestStart() {
  const T = loadPlacement();
  const P = loadProgress();
  // 非交互环境下，输出题目供逐题作答
  if (AS_JSON) return out({ meta: T.meta, questions: T.questions.map(q => ({ id: q.id, dimension: q.dimension, stem: q.stem, options: q.options.map(o => ({ id: o.id, text: o.text })) })) });
  line();
  line(bold('  ' + T.meta.title) + dim(`  ${T.questions.length} 题 / 约 ${T.meta.estimatedMinutes} 分钟`));
  line(dim('  ' + T.meta.note));
  line();
  line(bold('  用法：'));
  line('    cli.mjs test start            显示全部题目');
  line('    cli.mjs test answer <题号> <选项>   逐题作答（如: test answer 1 b）');
  line('    cli.mjs test result           查看诊断结果');
  line('    cli.mjs test reset            重做测试');
  line();
  line(dim('  也可以直接一次性作答: cli.mjs test submit 1b 2b 3b ...'));
  line();
}

function viewTestQuestions() {
  const T = loadPlacement();
  if (AS_JSON) return out(T.questions);
  line();
  for (const q of T.questions) {
    const dim = T.dimensions.find(d => d.id === q.dimension);
    line(`  ${bold('第 ' + q.order + ' 题')} ${dim ? dim(m2dim(dim.title)) : ''}`);
    line(`  ${q.stem}`);
    for (const o of q.options) line(`     ${o.id}) ${o.text}`);
    line();
  }
  line(dim('  作答: cli.mjs test answer <题号> <选项>，例如 cli.mjs test answer 1 b'));
  line();
}
const m2dim = t => '[' + t + ']';

function viewTestAnswer(qOrder, optId) {
  const T = loadPlacement();
  const P = loadProgress();
  const q = T.questions.find(x => String(x.order) === String(qOrder));
  if (!q) { console.error(`没有第 ${qOrder} 题（共 ${T.questions.length} 题）`); process.exit(1); }
  const opt = q.options.find(o => o.id === String(optId).toLowerCase());
  if (!opt) { console.error(`第 ${q.order} 题没有选项「${optId}」，可选: ${q.options.map(o => o.id).join('/')}`); process.exit(1); }

  P.testAnswers = P.testAnswers || {};
  P.testAnswers[q.id] = opt.id;
  saveProgress(P);

  if (AS_JSON) return out({ question: q.id, picked: opt.id, answered: Object.keys(P.testAnswers).length, total: T.questions.length });
  line();
  line(green('  ✓ ') + `第 ${q.order} 题已作答：${opt.id}) ${opt.text}`);
  const answered = Object.keys(P.testAnswers).length;
  line(dim(`  进度 ${answered}/${T.questions.length}`));
  if (answered === T.questions.length) line(cyan('  题目已答完，运行: cli.mjs test result'));
  else {
    const next = T.questions.find(x => !P.testAnswers[x.id]);
    if (next) line(dim(`  下一题: cli.mjs test answer ${next.order} <选项>`));
  }
  line();
}

function viewTestResult() {
  const T = loadPlacement();
  const P = loadProgress();
  const answers = P.testAnswers || {};
  if (!Object.keys(answers).length) {
    console.error('还没有作答记录。运行 cli.mjs test start 查看题目。');
    process.exit(1);
  }
  const r = scorePlacement(T, answers);
  if (AS_JSON) return out(r);

  line();
  line(bold('  水平测试诊断') + dim(`  ${r.totalCorrect}/${r.totalQuestions} · ${r.totalPercent}%`));
  line();
  line(`  ${bold(r.summary)}`);
  line();
  for (const d of r.dims) {
    const color = d.level === 'strong' ? green : d.level === 'ok' ? cyan : d.level === 'weak' ? yellow : (x => c('31', x));
    const bar = '█'.repeat(Math.round(d.percent / 100 * 20)) + '░'.repeat(20 - Math.round(d.percent / 100 * 20));
    line(`  ${d.title.padEnd(10)} ${color(bar)} ${String(d.percent + '%').padStart(4)}  ${color(d.levelLabel)}`);
    if (d.wrong.length) line(dim(`              错 ${d.wrong.length} 题 · ${d.actionDesc}`));
  }
  line();
  line(bold('  建议') + '  ' + r.summary);
  if (r.focus.length) line(dim('  优先加强: ' + r.focus.map(f => f.title + '(' + f.percent + '%)').join('、')));
  line();
  line(dim(`  应用计划: cli.mjs test apply    （跳过已达标关卡并设定起点）`));
  line();
}

function viewTestApply() {
  const T = loadPlacement();
  const P = loadProgress();
  const answers = P.testAnswers || {};
  if (!Object.keys(answers).length) { console.error('还没有作答记录。'); process.exit(1); }
  const r = scorePlacement(T, answers);

  // 跳过已达标的关卡 + 起点之前的关卡（视为已知）
  const startOrder = Number(r.startStage.split('-')[1]);
  const toSkip = new Set(r.skip);
  for (const st of C.stages) {
    if (st.order < startOrder) toSkip.add(st.id);
  }
  for (const sid of toSkip) {
    const st = C.stages.find(x => x.id === sid);
    if (!st) continue;
    markItem(C, P, sid, true);
  }
  P.placement = {
    takenAt: new Date().toISOString(),
    answers,
    result: { percent: r.totalPercent, startStage: r.startStage, skip: r.skip, focus: r.focus },
  };
  saveProgress(P);

  if (AS_JSON) return out({ applied: true, startStage: r.startStage, skipped: [...toSkip], focus: r.focus });
  line();
  line(green('  ✓ 已应用测试结果'));
  line(`  建议起点: 第 ${startOrder} 关`);
  const skipped = [...toSkip].map(s => Number(s.split('-')[1])).sort((a, b) => a - b);
  if (skipped.length) line(`  已标记通过（跳过或视为已知）: ${skipped.map(n => '第 ' + n + ' 关').join('、')}`);
  if (r.focus.length) line(yellow(`  优先加强: ${r.focus.map(f => f.title).join('、')}`));
  line();
  line(dim('  运行 cli.mjs map 查看解锁状态'));
  line();
}

function viewHelp() {
  line();
  line(bold('  AI 产品经理学习地图 · CLI'));
  line();
  line(bold('  学习进度'));
  line('    cli.mjs progress                 查看进度总览（别名 p）');
  line('    cli.mjs start                    选择/查看路线');
  line('    cli.mjs start <routeId>          设定当前路线');
  line('    cli.mjs next                     下一步该学什么（进度感知）');
  line('    cli.mjs done <n> [m]             标记第 n 关（或第 n 关第 m 模块）完成');
  line('    cli.mjs undo <n> [m]             取消完成标记');
  line('    cli.mjs reset [--yes]            清空进度');
  line();
  line(bold('  查询'));
  line('    cli.mjs                          概览');
  line('    cli.mjs stages                   列出所有关卡');
  line('    cli.mjs stage <n>                第 n 关详情（0-5）');
  line('    cli.mjs open <n> <m>             第 n 关第 m 模块的链接');
  line('    cli.mjs search <关键词>           全库搜索');
  line('    cli.mjs source <id>              某来源全部资源（xue/wei/ku/ce/xuan）');
  line('    cli.mjs route <id>               推荐路线（route-4w / route-12w / route-pro）');
  line('    cli.mjs stats                    来源分布统计');
  line();
  line(bold('  导出'));
  line('    cli.mjs export md|csv|json|mmd|opml   输出到 stdout');
  line();
  line(bold('  全局'));
  line('    --json                           以 JSON 输出');
  line('    --no-color                       关闭颜色');
  line();
}

/* ---------- dispatch ---------- */
const [cmd, a1, a2] = args;
switch (cmd) {
  case undefined:
    viewOverview();
    break;
  case 'stages':
    viewStages();
    break;
  case 'stage':
    viewStage(a1);
    break;
  case 'search':
    viewSearch(a1);
    break;
  case 'source':
    viewSource(a1);
    break;
  case 'route':
    viewRoute(a1);
    break;
  case 'open':
    viewOpen(a1, a2);
    break;
  case 'next':
    if (a1 === undefined) viewNextTodo();
    else viewNext(a1, a2);
    break;
  case 'stats':
    viewStats();
    break;
  case 'progress':
  case 'p':
    viewProgress();
    break;
  case 'done':
    viewDone(a1, a2, false);
    break;
  case 'undo':
    viewDone(a1, a2, true);
    break;
  case 'start':
    viewStart(a1);
    break;
  case 'reset':
    viewReset(argv.includes('--yes'));
    break;
  case 'map':
    viewMap();
    break;
  case 'test': {
    const sub = a1;
    if (!sub || sub === 'start') viewTestStart();
    else if (sub === 'questions') viewTestQuestions();
    else if (sub === 'answer') viewTestAnswer(a2, args[3]);
    else if (sub === 'result') viewTestResult();
    else if (sub === 'apply') viewTestApply();
    else if (sub === 'reset') {
      const P = loadProgress();
      delete P.testAnswers;
      delete P.placement;
      saveProgress(P);
      line(green('  ✓ 测试记录已清空'));
    } else {
      console.error(`未知子命令「${sub}」。可用: start/questions/answer/result/apply/reset`);
      process.exit(1);
    }
    break;
  }
  case 'export':
    viewExport(a1);
    break;
  case 'help':
  case '--help':
  case '-h':
    viewHelp();
    break;
  default:
    console.error(`未知命令「${cmd}」。运行 cli.mjs --help 查看用法。`);
    process.exit(1);
}
