#!/usr/bin/env node
/**
 * test_progress.mjs — 学习进度逻辑的自动化回归测试
 *
 * 用法: node build/test_progress.mjs
 *
 * 覆盖：模块/关/资源/专题四种粒度标记、自动升级与回退、
 *      路线进度计算、持久化与损坏恢复。全部使用临时目录，不污染真实进度。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 进度路径必须在导入模块前指定
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aipm-progress-'));
process.env.AI_PM_PROGRESS = path.join(TMP, 'progress.json');

const {
  loadProgress, saveProgress, loadCurriculum, computeProgress,
  markItem, setActiveRoute, enumerateNodes, PROGRESS_PATH,
  loadPlacement, scorePlacement, computeUnlock,
} = await import('./progress.mjs');

const C = loadCurriculum();
let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log(`  ✅ ${name}${extra ? '  ' + extra : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${extra ? '  ' + extra : ''}`); }
};
const section = t => { console.log(`\n${t}`); };

/* ---------------------------------------------------------- */
section('1. 初始状态');
{
  const P = loadProgress();
  ok(Object.keys(P.items).length === 0, '首次加载为空');
  ok(P.schemaVersion === '1.0', 'schemaVersion 正确');
  const pr = computeProgress(C, P);
  ok(pr.summary.percent === 0, '初始 0%');
  ok(pr.summary.totalModules === C.meta.stats.modules, '模块总数与数据一致',
    `${pr.summary.totalModules}/${C.meta.stats.modules}`);
}

/* ---------------------------------------------------------- */
section('2. 标记单个模块');
{
  const P = loadProgress();
  const st = C.stages[0];
  const m = st.modules[0];
  const r = markItem(C, P, m.id, true);
  ok(!r.error, '标记成功');
  ok(!!P.items[m.id]?.done, '模块被写入');
  ok(m.resources.every(rr => P.items[rr.resourceId]?.done), '关联资源一并写入');
  const pr = computeProgress(C, P);
  ok(pr.byStage[0].done === 1, '第 0 关完成 1 个模块');
  ok(pr.byStage[0].percent === Math.round(1 / st.modules.length * 100), '关内百分比正确',
    `${pr.byStage[0].percent}%`);
  ok(pr.summary.percent > 0, '总进度增长');
}

/* ---------------------------------------------------------- */
section('3. 取消标记应回退');
{
  const P = loadProgress();
  const st = C.stages[0];
  const m = st.modules[0];
  markItem(C, P, m.id, false);
  ok(!P.items[m.id], '模块被移除');
  ok(m.resources.every(rr => !P.items[rr.resourceId]), '关联资源被移除');
  const pr = computeProgress(C, P);
  ok(pr.byStage[0].done === 0, '第 0 关回到 0');
  ok(pr.summary.percent === 0, '总进度回到 0%');
}

/* ---------------------------------------------------------- */
section('4. 逐条勾选资源 → 模块自动完成');
{
  const P = loadProgress();
  const st = C.stages[1];
  const m = st.modules[0];
  // 先只勾一部分
  for (let i = 0; i < m.resources.length - 1; i++) markItem(C, P, m.resources[i].resourceId, true);
  ok(!P.items[m.id]?.done, '未全部勾选时模块不算完成');
  // 勾最后一条
  markItem(C, P, m.resources[m.resources.length - 1].resourceId, true);
  ok(!!P.items[m.id]?.done, '全部勾选后模块自动完成');
}

/* ---------------------------------------------------------- */
section('5. 取消一条资源 → 模块自动回退');
{
  const P = loadProgress();
  const st = C.stages[1];
  const m = st.modules[0];
  markItem(C, P, m.resources[0].resourceId, false);
  ok(!P.items[m.id]?.done, '取消一条资源后模块回退');
}

/* ---------------------------------------------------------- */
section('6. 标记整关');
{
  const P = loadProgress();
  P.items = {};
  const st = C.stages[2];
  markItem(C, P, st.id, true);
  ok(!!P.items[st.id]?.done, '关被标记');
  ok(st.modules.every(m => P.items[m.id]?.done), '所有模块被标记');
  const pr = computeProgress(C, P);
  ok(pr.byStage[2].percent === 100, '第 2 关 100%');
  ok(pr.byStage[2].complete === true, '第 2 关 complete');
  ok(pr.summary.doneStages === 1, '完成关数 = 1');
}

/* ---------------------------------------------------------- */
section('7. 关内全部模块完成 → 关自动完成');
{
  const P = loadProgress();
  P.items = {};
  const st = C.stages[3];
  for (const m of st.modules) markItem(C, P, m.id, true);
  ok(!!P.items[st.id]?.done, '逐模块完成后关自动完成');
  const pr = computeProgress(C, P);
  ok(pr.byStage[3].complete, '第 3 关 complete');
}

/* ---------------------------------------------------------- */
section('8. 取消关内一个模块 → 关回退');
{
  const P = loadProgress();
  const st = C.stages[3];
  markItem(C, P, st.modules[0].id, false);
  ok(!P.items[st.id]?.done, '关标记被回退');
  const pr = computeProgress(C, P);
  ok(!pr.byStage[3].complete, '第 3 关不再 complete');
}

/* ---------------------------------------------------------- */
section('9. 横向专题');
{
  const P = loadProgress();
  P.items = {};
  const x = C.crossCutting[0];
  markItem(C, P, x.id, true);
  ok(!!P.items[x.id]?.done, '专题被标记');
  ok(x.items.every(it => P.items[it.resourceId]?.done), '专题内资源全部标记');
  const pr = computeProgress(C, P);
  const cx = pr.cross.find(c => c.id === x.id);
  ok(cx.percent === 100, '专题 100%');
  ok(cx.complete, '专题 complete');
}

/* ---------------------------------------------------------- */
section('10. 路线进度');
{
  const P = loadProgress();
  P.items = {};
  setActiveRoute(P, 'route-12w');
  const st0 = C.stages[0];
  markItem(C, P, st0.id, true);
  const pr = computeProgress(C, P);
  const r = pr.routes.find(x => x.id === 'route-12w');
  ok(r.steps[0].done > 0, 'W1 引用的第 0 关完成后，路线首步有进展');
  ok(pr.summary.activeRoute === 'route-12w', 'activeRoute 被记录');
}

/* ---------------------------------------------------------- */
section('11. 全部完成');
{
  const P = loadProgress();
  P.items = {};
  for (const st of C.stages) markItem(C, P, st.id, true);
  const pr = computeProgress(C, P);
  ok(pr.summary.percent === 100, '总进度 100%');
  ok(pr.summary.doneStages === C.stages.length, '所有关完成');
  ok(pr.byStage.every(s => s.complete), '每关都 complete');

  // 十二周路线还引用了横向专题 cross-a，仅完成各关时不应是 100%
  const rBefore = pr.routes.find(x => x.id === 'route-12w');
  ok(rBefore.percent < 100, '仅完成关卡时路线未满（还差横向专题）', `${rBefore.percent}%`);

  // 补上路线引用的横向专题后才应 100%
  for (const c of C.crossCutting) {
    const usedByRoute = C.routes.some(rt => rt.weeks.some(w => (w.refs || []).includes(c.id)));
    if (usedByRoute) markItem(C, P, c.id, true);
  }
  const pr2 = computeProgress(C, P);
  const rAfter = pr2.routes.find(x => x.id === 'route-12w');
  ok(rAfter.percent === 100, '补齐路线引用的横向专题后 100%', `${rAfter.percent}%`);
  ok(rAfter.complete, '十二周路线 complete');
}

/* ---------------------------------------------------------- */
section('12. 持久化与损坏恢复');
{
  const P = loadProgress();
  P.items = {};
  markItem(C, P, C.stages[0].modules[0].id, true);
  saveProgress(P);
  ok(fs.existsSync(PROGRESS_PATH), '进度文件已写入');

  const loaded = loadProgress();
  ok(Object.keys(loaded.items).length === Object.keys(P.items).length, '重新加载内容一致');

  // 写入非法 JSON
  fs.writeFileSync(PROGRESS_PATH, '{ this is not json');
  const recovered = loadProgress();
  ok(Object.keys(recovered.items).length === 0, '损坏文件被安全重置');
  const bak = fs.readdirSync(path.dirname(PROGRESS_PATH)).filter(f => f.includes('.corrupt-'));
  ok(bak.length > 0, '损坏文件已备份', bak.join(','));
}

/* ---------------------------------------------------------- */
section('13. 关卡解锁');
{
  const P = loadProgress();
  P.items = {};
  let u = computeUnlock(C, P);
  ok(u[0].unlocked === true, '第 0 关默认解锁');
  ok(u[0].status === 'current', '第 0 关是当前关');
  ok(u.slice(1).every(x => x.unlocked === false), '其余关卡初始锁定');
  ok(u.slice(1).every(x => x.status === 'locked'), '其余关卡 status=locked');

  // 完成第 0 关 → 第 1 关解锁
  markItem(C, P, 'stage-0', true);
  u = computeUnlock(C, P);
  ok(u[0].done === true, '第 0 关已通过');
  ok(u[1].unlocked === true, '第 1 关解锁');
  ok(u[1].status === 'current', '第 1 关成为当前关');
  ok(u[2].unlocked === false, '第 2 关仍锁定');

  // 逐关推进
  for (let i = 1; i <= 4; i++) markItem(C, P, 'stage-' + i, true);
  u = computeUnlock(C, P);
  ok(u[5].unlocked === true, '第 5 关解锁');
  ok(u.filter(x => x.status === 'cleared').length === 5, '5 关已通过');
  ok(u[5].status === 'current', '第 5 关是当前关');

  markItem(C, P, 'stage-5', true);
  u = computeUnlock(C, P);
  ok(u.every(x => x.done), '全部关卡通过');
  ok(u.every(x => x.status === 'cleared'), '全部 status=cleared');
  ok(u.find(x => x.status === 'current') === undefined, '没有当前关');
}

/* ---------------------------------------------------------- */
section('14. 地图坐标完整性');
{
  const xs = new Set();
  let okAll = true;
  for (const s of C.stages) {
    if (!s.map || typeof s.map.x !== 'number' || typeof s.map.y !== 'number') { okAll = false; break; }
    if (s.map.x < 0 || s.map.x > 100 || s.map.y < 0 || s.map.y > 100) { okAll = false; break; }
    const k = s.map.x + ',' + s.map.y;
    if (xs.has(k)) { okAll = false; break; }
    xs.add(k);
  }
  ok(okAll, '所有关卡有合法且互不重复的坐标');
  ok(C.stages.every(s => Array.isArray(s.unlock?.requires)), '所有关卡有 unlock.requires');
  ok(C.stages[0].unlock.requires.length === 0, '第 0 关无前置依赖');
}

/* ---------------------------------------------------------- */
section('15. 水平测试评分');
{
  const T = loadPlacement();
  ok(T.questions.length >= 10, '题目数量合理', T.questions.length + ' 题');
  ok(T.dimensions.length >= 4, '维度数量合理', T.dimensions.length + ' 个');

  const pickAll = pred => {
    const a = {};
    for (const q of T.questions) {
      const best = q.options.find(o => o.score === Math.max(...q.options.map(x => x.score)));
      const worst = q.options.find(o => o.score === 0);
      a[q.id] = pred(best, worst).id;
    }
    return a;
  };

  // 全对
  const r1 = scorePlacement(T, pickAll(b => b));
  ok(r1.totalCorrect === T.questions.length, '全对得满分', r1.totalCorrect + '/' + T.questions.length);
  ok(r1.dims.every(d => d.percent === 100), '各维度均 100%');
  ok(r1.dims.every(d => d.level === 'strong'), '各维度 level=strong');
  ok(r1.skip.length === r1.dims.length, '全部维度可跳过');

  // 全错
  const r2 = scorePlacement(T, pickAll((b, w) => w));
  ok(r2.totalCorrect === 0, '全错得 0 分');
  ok(r2.dims.every(d => d.percent === 0), '各维度均 0%');
  ok(r2.focus.length === r2.dims.length, '全部维度都需要加强');
  ok(r2.dims.every(d => d.wrong.length > 0), '各维度都有错题记录');
  ok(r2.dims.every(d => d.wrong[0].correctText), '错题带正确答案说明');
  ok(r2.dims.every(d => d.wrong[0].feedback), '错题带反馈');

  // 部分作答
  const partial = {};
  partial[T.questions[0].id] = T.questions[0].options[0].id;
  const r3 = scorePlacement(T, partial);
  ok(r3.answered === 1, '统计已答题数', String(r3.answered));

  // 起始关逻辑
  const firstStage = r2.startStage;
  ok(/^stage-[0-5]$/.test(firstStage), '起始关格式正确', firstStage);

  // 技术强其余弱 → 应能跳过 stage-1
  const mix = pickAll((b, w) => w);
  for (const q of T.questions) {
    if (q.dimension === 'dim-tech') {
      const best = q.options.find(o => o.score === Math.max(...q.options.map(x => x.score)));
      mix[q.id] = best.id;
    }
  }
  const r4 = scorePlacement(T, mix);
  const techDim = r4.dims.find(d => d.id === 'dim-tech');
  ok(techDim.level === 'strong', '技术维度达标', techDim.percent + '%');
  ok(r4.skip.includes('stage-1'), '技术达标 → stage-1 可跳过');
  ok(r4.dims.some(d => d.level === 'poor' || d.level === 'weak'), '有其它维度为短板');
}

/* ---------------------------------------------------------- */
section('16. 测试结果驱动解锁');
{
  const P = loadProgress();
  P.items = {};
  const T = loadPlacement();
  const allRight = {};
  for (const q of T.questions) {
    allRight[q.id] = q.options.find(o => o.score === Math.max(...q.options.map(x => x.score))).id;
  }
  const r = scorePlacement(T, allRight);
  for (const sid of r.skip) markItem(C, P, sid, true);
  const u = computeUnlock(C, P);
  ok(u.filter(x => x.done).length === r.skip.length, '跳过的关卡都被标记通过',
    u.filter(x => x.done).length + '/' + r.skip.length);
  const locked = u.filter(x => x.status === 'locked');
  ok(locked.length === 0, '无锁定关卡（全部可跳过）');
}

/* ---------------------------------------------------------- */
section('13. 数据集一致性');
{
  const nodes = enumerateNodes(C);
  const ids = new Set();
  let dup = 0;
  for (const n of nodes) { if (ids.has(n.id)) dup++; ids.add(n.id); }
  ok(dup === 0, '节点 ID 无重复', `${nodes.length} 个节点`);
  ok(ids.size >= C.meta.stats.resources, '节点覆盖全部资源');

  // 未知节点
  const P = loadProgress();
  const r = markItem(C, P, 'nonexistent-id', true);
  ok(!!r.error, '未知节点返回错误');
}

/* ---------------------------------------------------------- */
console.log(`\n${'='.repeat(50)}`);
console.log(`${fail === 0 ? '✅' : '❌'} 通过 ${pass} / ${pass + fail}`);
console.log(`   临时进度目录: ${TMP}`);

fs.rmSync(TMP, { recursive: true, force: true });
process.exit(fail === 0 ? 0 : 1);
