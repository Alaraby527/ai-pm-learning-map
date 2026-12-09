#!/usr/bin/env node
/**
 * progress.mjs — 学习进度存储层
 *
 * 设计要点：进度是「用户状态」，与课程内容（data/curriculum.json）彻底分离。
 * 课程更新、重新生成产物都不会丢失进度；进度文件也不进入版本库。
 *
 * 默认存储位置（按优先级）：
 *   1. 环境变量 AI_PM_PROGRESS 指定的路径
 *   2. .state/progress.json（项目内，已 gitignore）
 *
 * 数据格式：
 *   {
 *     "schemaVersion": "1.0",
 *     "createdAt": "...",
 *     "updatedAt": "...",
 *     "activeRoute": "route-12w" | null,
 *     "items": {
 *       "<nodeId>": { "done": true, "at": "2026-...", "note": "..." }
 *     }
 *   }
 *
 * nodeId 可以是：
 *   stage-2          整关（标记完成时同时遍历其下模块）
 *   mod-2-2          模块
 *   res-065          单条资源
 *   cross-a          横向专题
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_PATH = path.join(ROOT, 'data', 'curriculum.json');

export const PROGRESS_PATH = process.env.AI_PM_PROGRESS
  ? path.resolve(process.env.AI_PM_PROGRESS)
  : path.join(ROOT, '.state', 'progress.json');

const EMPTY = () => ({
  schemaVersion: '1.0',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  activeRoute: null,
  items: {},
});

export function loadProgress() {
  if (!fs.existsSync(PROGRESS_PATH)) return EMPTY();
  try {
    const raw = JSON.parse(fs.readFileSync(PROGRESS_PATH, 'utf8'));
    if (!raw || typeof raw !== 'object' || !raw.items) return EMPTY();
    return { ...EMPTY(), ...raw, items: raw.items || {} };
  } catch {
    // 损坏的进度文件不应阻塞使用，直接重置但保留备份
    const bak = PROGRESS_PATH + '.corrupt-' + Date.now();
    try { fs.copyFileSync(PROGRESS_PATH, bak); } catch {}
    return EMPTY();
  }
}

export function saveProgress(p) {
  p.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(PROGRESS_PATH), { recursive: true });
  const tmp = PROGRESS_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(p, null, 2) + '\n');
  fs.renameSync(tmp, PROGRESS_PATH); // 原子写，避免中断导致文件损坏
  return p;
}

export function loadCurriculum() {
  return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
}

/** 把课程展开成可勾选节点列表 */
export function enumerateNodes(C) {
  const nodes = [];
  // 同一资源可能被安放在多处（stages 与 crossCutting 复用），
  // 节点 ID 必须唯一，因此首见为准，后续位置只补充到 placements 里。
  const seen = new Map();
  const add = node => {
    if (seen.has(node.id)) {
      seen.get(node.id).placements.push({
        kind: node.kind, order: node.order,
        stageId: node.stageId, moduleId: node.moduleId, crossId: node.crossId,
      });
      return;
    }
    const n = { ...node, placements: [{
      kind: node.kind, order: node.order,
      stageId: node.stageId, moduleId: node.moduleId, crossId: node.crossId,
    }] };
    seen.set(node.id, n);
    nodes.push(n);
  };

  for (const s of C.stages) {
    add({ id: s.id, kind: 'stage', order: s.order, title: s.title, label: `第 ${s.order} 关 · ${s.title}`, stageId: s.id });
    for (const m of s.modules) {
      add({ id: m.id, kind: 'module', order: s.order, title: m.title, label: `${s.order}.${m.order} ${m.title}`, stageId: s.id });
      for (const rr of m.resources) {
        add({ id: rr.resourceId, kind: 'resource', order: s.order, title: rr.label, label: rr.label, moduleId: m.id, stageId: s.id });
      }
    }
  }
  for (const x of C.crossCutting) {
    add({ id: x.id, kind: 'cross', order: 99, title: x.title, label: `${x.mark} ${x.title}`, crossId: x.id });
    for (const it of x.items) {
      add({ id: it.resourceId, kind: 'resource', order: 99, title: it.label, label: it.label, crossId: x.id });
    }
  }
  return nodes;
}

/**
 * 计算进度。以「模块」为最小完成单位统计（资源粒度仅用于参考），
 * 因为学习地图的验收标准是按模块给的。
 */
export function computeProgress(C, P) {
  const isDone = id => !!P.items[id]?.done;

  const byStage = [];
  let doneModules = 0;
  let totalModules = 0;

  for (const s of C.stages) {
    const mods = s.modules.map(m => {
      const done = isDone(m.id) || isDone(s.id) || m.resources.every(rr => isDone(rr.resourceId));
      return { id: m.id, title: m.title, order: m.order, done, resources: m.resources.length };
    });
    const d = mods.filter(m => m.done).length;
    doneModules += d;
    totalModules += mods.length;
    byStage.push({
      id: s.id, order: s.order, title: s.title, duration: s.duration, key: s.key,
      done: d, total: mods.length, percent: mods.length ? Math.round(d / mods.length * 100) : 0,
      complete: d === mods.length,
      modules: mods,
    });
  }

  const cross = C.crossCutting.map(x => {
    const items = x.items.map(it => ({ id: it.resourceId, title: it.label, done: isDone(it.resourceId) || isDone(x.id) }));
    const d = items.filter(i => i.done).length;
    return { id: x.id, mark: x.mark, title: x.title, done: d, total: items.length, percent: items.length ? Math.round(d / items.length * 100) : 0, complete: d === items.length, items };
  });

  // 路线进度：以路线引用的阶段/模块是否完成来算
  const routes = C.routes.map(r => {
    const steps = r.weeks.map(w => {
      const refs = (w.refs || []);
      const doneRefs = refs.filter(ref => {
        if (ref.startsWith('mod-')) return isDone(ref);
        if (ref.startsWith('stage-')) {
          const st = C.stages.find(x => x.id === ref);
          return st ? (isDone(ref) || st.modules.every(m => isDone(m.id))) : false;
        }
        if (ref.startsWith('cross-')) return isDone(ref);
        return false;
      });
      return { label: w.label, content: w.content, output: w.output, total: refs.length, done: doneRefs.length, complete: refs.length > 0 && doneRefs.length === refs.length };
    });
    const total = steps.reduce((a, s) => a + s.total, 0);
    const done = steps.reduce((a, s) => a + s.done, 0);
    return { id: r.id, title: r.title, subtitle: r.subtitle, steps, done, total, percent: total ? Math.round(done / total * 100) : 0, complete: total > 0 && done === total };
  });

  return {
    summary: {
      doneModules, totalModules,
      percent: totalModules ? Math.round(doneModules / totalModules * 100) : 0,
      doneStages: byStage.filter(s => s.complete).length,
      totalStages: byStage.length,
      activeRoute: P.activeRoute || null,
    },
    byStage, cross, routes,
  };
}

/** 标记完成/取消，返回受影响的实际写入项 */
export function markItem(C, P, id, done = true) {
  const nodes = enumerateNodes(C);
  const target = nodes.find(n => n.id === id);
  if (!target) return { error: `未知节点 ${id}` };

  const affected = [];

  const W = (nodeId, val) => write(P, nodeId, val);

  // 关 → 其下所有模块
  if (target.kind === 'stage') {
    const st = C.stages.find(x => x.id === id);
    for (const m of st.modules) {
      W(m.id, done);
      for (const rr of m.resources) { W(rr.resourceId, done); affected.push(rr.resourceId); }
      affected.push(m.id);
    }
    W(id, done);
  } else if (target.kind === 'module') {
    const st = C.stages.find(s => s.id === target.stageId);
    const m = st.modules.find(x => x.id === id);
    W(id, done);
    for (const rr of m.resources) { W(rr.resourceId, done); affected.push(rr.resourceId); }
    affected.push(id);
    // 关内全部模块完成 → 关自动完成；否则关回退
    const allDone = st.modules.every(x =>
      (P.items[x.id]?.done) || x.resources.every(rr => P.items[rr.resourceId]?.done));
    W(st.id, allDone);
  } else if (target.kind === 'cross') {
    const x = C.crossCutting.find(c => c.id === id);
    W(id, done);
    for (const it of x.items) W(it.resourceId, done);
    affected.push(id);
  } else {
    // 单条资源
    W(id, done);
    affected.push(id);
    // 所属模块若已全完成 → 模块自动完成；否则模块回退
    if (target.moduleId) {
      const st = C.stages.find(s => s.id === target.stageId);
      const m = st.modules.find(x => x.id === target.moduleId);
      const allDone = m.resources.every(rr => P.items[rr.resourceId]?.done);
      W(m.id, allDone);
      affected.push(allDone ? m.id : '-' + m.id);
      const stageAll = st.modules.every(x =>
        (P.items[x.id]?.done) || x.resources.every(rr => P.items[rr.resourceId]?.done));
      W(st.id, stageAll);
    }
  }
  return { affected, done };
}

function write(P, id, done) {
  if (done) P.items[id] = { done: true, at: new Date().toISOString() };
  else delete P.items[id];
}

export function setActiveRoute(P, routeId) {
  P.activeRoute = routeId || null;
  return P;
}

/* ============================================================
   水平测试（placement test）与关卡解锁
   ============================================================ */

export const PLACEMENT_PATH = path.join(ROOT, 'data', 'placement.json');

export function loadPlacement() {
  return JSON.parse(fs.readFileSync(PLACEMENT_PATH, 'utf8'));
}

/**
 * 评分与诊断。
 * @param {object} P     测试定义（data/placement.json）
 * @param {object} answers  { questionId: optionId }
 * @returns 诊断结果：各维度得分、等级、建议起始关卡、加强清单
 */
export function scorePlacement(P, answers) {
  const byDim = {};
  for (const d of P.dimensions) {
    byDim[d.id] = { id: d.id, title: d.title, stageId: d.stageId, desc: d.desc, total: 0, correct: 0, wrong: [], right: [] };
  }

  for (const q of P.questions) {
    const dim = byDim[q.dimension];
    if (!dim) continue;
    dim.total++;
    const picked = answers[q.id];
    const chosen = q.options.find(o => o.id === picked);
    const best = Math.max(...q.options.map(o => o.score));
    if (chosen && chosen.score === best) {
      dim.correct++;
      dim.right.push(q.id);
    } else {
      dim.wrong.push({
        id: q.id,
        stem: q.stem,
        why: q.why,
        picked: chosen ? chosen.text : '（未作答）',
        feedback: chosen ? chosen.feedback : '这题跳过了，建议补一下。',
        correctText: q.options.find(o => o.score === best)?.text || '',
      });
    }
  }

  const thresholds = P.scoringRules.thresholds;
  const pickLevel = pct => {
    const sorted = [...P.scoringRules.levelMap].sort((a, b) => b.min - a.min);
    return sorted.find(l => pct >= l.min) || sorted[sorted.length - 1];
  };

  const dims = Object.values(byDim).map(d => {
    const pct = d.total ? Math.round(d.correct / d.total * 100) : 0;
    const lv = pickLevel(pct);
    return { ...d, percent: pct, level: lv.level, levelLabel: lv.label, action: lv.action, actionDesc: lv.desc };
  });

  // 按关卡顺序排列，决定起始关
  const ordered = [...dims].sort((a, b) => {
    const oa = Number(a.stageId.split('-')[1]);
    const ob = Number(b.stageId.split('-')[1]);
    return oa - ob;
  });

  // 起始关规则：
  //   - 有非 strong 维度 → 从第一个这样的关开始
  //   - 全部 strong → 从第 4 关（体验手艺）开始，因为那是唯一测试未覆盖的实战判断力
  //   - 测试不覆盖第 0 关（定位），若第 1 关就是短板，说明基础薄弱，应回第 0 关
  const firstWeak = ordered.find(d => d.level !== 'strong');
  let startStage;
  if (!firstWeak) {
    startStage = 'stage-4';
  } else if (firstWeak.stageId === 'stage-1' && firstWeak.level === 'poor') {
    startStage = 'stage-0'; // 技术认知明显短板 → 先做定位与心态建设
  } else {
    startStage = firstWeak.stageId;
  }

  // 可跳过的关卡：level === strong
  const skip = ordered.filter(d => d.level === 'strong').map(d => d.stageId);
  // 优先加强：poor 排前，其次 weak
  const focus = ordered
    .filter(d => d.level === 'poor' || d.level === 'weak')
    .sort((a, b) => a.percent - b.percent)
    .map(d => ({ stageId: d.stageId, title: d.title, percent: d.percent, levelLabel: d.levelLabel }));

  const totalCorrect = dims.reduce((a, d) => a + d.correct, 0);
  const totalQ = dims.reduce((a, d) => a + d.total, 0);

  return {
    answered: Object.keys(answers).length,
    totalQuestions: P.questions.length,
    totalCorrect,
    totalPercent: totalQ ? Math.round(totalCorrect / totalQ * 100) : 0,
    dims: ordered,
    startStage,
    skip,
    focus,
    summary: buildPlacementSummary(ordered, startStage, focus),
  };
}

function buildPlacementSummary(dims, startStage, focus) {
  const stageNum = Number(startStage.split('-')[1]);
  const strong = dims.filter(d => d.level === 'strong');
  const poor = dims.filter(d => d.level === 'poor');

  let text;
  if (stageNum === 0) {
    text = '基础较弱，建议从第 0 关（定位）起步，先想清楚方向再补技术';
  } else if (strong.length === dims.length) {
    text = '五项测试全部达标，可直接进入第 4 关（体验手艺）——那是测试未覆盖、也最拉开差距的部分';
  } else {
    text = `建议从第 ${stageNum} 关开始`;
    if (strong.length) text += `；第 ${strong.map(d => Number(d.stageId.split('-')[1])).join('、')} 关可快速带过`;
  }
  if (poor.length) text += `；最该补的是${poor.map(d => d.title).join('、')}`;
  return text;
}

/** 保存测试结果到进度文件 */
export function savePlacementResult(P, result, answers) {
  P.placement = {
    takenAt: new Date().toISOString(),
    answers,
    result: {
      totalCorrect: result.totalCorrect,
      totalPercent: result.totalPercent,
      startStage: result.startStage,
      skip: result.skip,
      focus: result.focus,
      dims: result.dims.map(d => ({
        id: d.id, title: d.title, stageId: d.stageId,
        percent: d.percent, level: d.level, correct: d.correct, total: d.total,
      })),
    },
  };
  // 可跳过的关卡直接标记为完成，并解锁后续
  for (const sid of result.skip) markItem(loadCurriculum(), P, sid, true);
  return P;
}

/**
 * 计算关卡解锁状态。
 * 规则：
 *   - stage-0 默认解锁
 *   - 其余需要 requires 中所有关卡完成
 *   - 若该关被水平测试判定可跳过（已标记完成），则视为已通过
 */
export function computeUnlock(C, P) {
  const isDone = id => !!P.items[id]?.done;
  const stageDone = s => isDone(s.id) || s.modules.every(m => isDone(m.id));

  const state = new Map();
  for (const s of C.stages) {
    const done = stageDone(s);
    let unlocked;
    if (!s.unlock || s.unlock.requires.length === 0) unlocked = true;
    else unlocked = s.unlock.requires.every(rid => {
      const req = C.stages.find(x => x.id === rid);
      return req ? state.get(rid)?.done === true : false;
    });
    state.set(s.id, { done, unlocked });
  }

  // 找到「当前正在学」的关：已解锁且未完成的最小关卡
  const current = C.stages.find(s => {
    const st = state.get(s.id);
    return st.unlocked && !st.done;
  });

  return C.stages.map(s => {
    const st = state.get(s.id);
    let status;
    if (st.done) status = 'cleared';
    else if (current && current.id === s.id) status = 'current';
    else if (st.unlocked) status = 'unlocked';
    else status = 'locked';
    return {
      id: s.id, order: s.order, title: s.title, num: s.num,
      map: s.map, key: s.key,
      unlocked: st.unlocked, done: st.done, status,
    };
  });
}
