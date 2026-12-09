#!/usr/bin/env node
/**
 * validate.mjs — 数据完整性校验
 *
 * 用法:
 *   node build/validate.mjs              仅做结构校验
 *   node build/validate.mjs --links      额外校验全部链接 HTTP 状态（需联网）
 *   node build/validate.mjs --json       输出 JSON 结果而非人类可读文本
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = path.join(ROOT, 'data', 'curriculum.json');

const args = process.argv.slice(2);
const CHECK_LINKS = args.includes('--links');
const AS_JSON = args.includes('--json');

const errors = [];
const warnings = [];
const err = (code, msg, where) => errors.push({ code, msg, where });
const warn = (code, msg, where) => warnings.push({ code, msg, where });

function main() {
  if (!fs.existsSync(DATA_PATH)) {
    err('E_NO_DATA', '未找到 data/curriculum.json，请先运行 node build/seed.mjs');
    return finish();
  }

  let c;
  try {
    c = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  } catch (e) {
    err('E_PARSE', '数据文件不是合法 JSON: ' + e.message);
    return finish();
  }

  // ---------- 顶层字段 ----------
  for (const k of ['meta', 'sources', 'stages', 'crossCutting', 'routes', 'resources']) {
    if (!(k in c)) err('E_MISSING_TOP', `缺少顶层字段 ${k}`);
  }
  if (errors.length) return finish();

  for (const k of ['id', 'title', 'version', 'schemaVersion', 'verifiedAt']) {
    if (!c.meta[k]) err('E_META', `meta.${k} 缺失`);
  }

  // ---------- 唯一性 ----------
  const uniq = (arr, key, where) => {
    const seen = new Map();
    for (const it of arr) {
      const v = it[key];
      if (v == null) { err('E_ID_MISSING', `${where} 中存在缺失 ${key} 的条目`); continue; }
      if (seen.has(v)) err('E_ID_DUP', `${where} 中 ${key} 重复: ${v}`, v);
      else seen.set(v, it);
    }
    return seen;
  };

  const sourceMap = uniq(c.sources, 'id', 'sources');
  const resourceMap = uniq(c.resources, 'id', 'resources');
  const stageMap = uniq(c.stages, 'id', 'stages');
  const crossMap = uniq(c.crossCutting, 'id', 'crossCutting');
  const routeMap = uniq(c.routes, 'id', 'routes');

  // ---------- sources ----------
  const VALID_ROLES = new Set(['course', 'methodology', 'encyclopedia', 'practice', 'frontier']);
  for (const s of c.sources) {
    if (!VALID_ROLES.has(s.role)) err('E_SOURCE_ROLE', `source ${s.id} 的 role 非法: ${s.role}`);
    for (const f of ['abbr', 'name', 'repo', 'roleLabel', 'summary']) {
      if (!s[f]) err('E_SOURCE_FIELD', `source ${s.id} 缺少 ${f}`);
    }
    if (!s.license) warn('W_SOURCE_LICENSE', `source ${s.id} 未声明 license`, s.id);
  }

  // ---------- resources ----------
  const urlOwners = new Map();
  for (const r of c.resources) {
    if (!r.url || !/^https?:\/\//.test(r.url)) err('E_RES_URL', `resource ${r.id} 的 url 非法: ${r.url}`, r.id);
    if (!sourceMap.has(r.sourceId)) err('E_RES_SOURCE', `resource ${r.id} 引用了不存在的 source: ${r.sourceId}`, r.id);
    if (!r.label) err('E_RES_LABEL', `resource ${r.id} 缺少 label`, r.id);
    // 同一 URL 只应有一条资源记录（去重正确性）
    const owner = urlOwners.get(r.url);
    if (owner && owner !== r.id) err('E_RES_DUP_URL', `URL 重复登记: ${r.url} (${owner} 与 ${r.id})`, r.id);
    else urlOwners.set(r.url, r.id);
    // URL 与 source 的领域一致性
    const host = (() => { try { return new URL(r.url).hostname; } catch { return ''; } })();
    if (r.sourceId === 'xue' && !['xueai.app', 'github.com'].includes(host))
      warn('W_RES_HOST', `xue 来源出现非常规域名: ${r.url}`, r.id);
  }

  // ---------- stages / modules ----------
  const moduleIds = new Set();
  const orderSeen = new Set();
  for (const st of c.stages) {
    if (typeof st.order !== 'number') err('E_STAGE_ORDER', `stage ${st.id} 的 order 非数字`);
    if (orderSeen.has(st.order)) err('E_STAGE_ORDER_DUP', `stage order 重复: ${st.order}`);
    orderSeen.add(st.order);
    for (const f of ['num', 'title', 'goal']) {
      if (!st[f]) err('E_STAGE_FIELD', `stage ${st.id} 缺少 ${f}`, st.id);
    }
    if (!Array.isArray(st.modules) || st.modules.length === 0) {
      err('E_STAGE_NO_MODULE', `stage ${st.id} 没有模块`, st.id);
      continue;
    }
    const modOrders = new Set();
    for (const m of st.modules) {
      if (moduleIds.has(m.id)) err('E_MOD_DUP', `模块 id 重复: ${m.id}`, m.id);
      moduleIds.add(m.id);
      if (modOrders.has(m.order)) err('E_MOD_ORDER', `stage ${st.id} 内模块 order 重复: ${m.order}`, m.id);
      modOrders.add(m.order);
      if (!m.title) err('E_MOD_TITLE', `模块 ${m.id} 缺少 title`, m.id);
      if (!Array.isArray(m.resources) || m.resources.length === 0) {
        err('E_MOD_NO_RES', `模块 ${m.id} 没有资源`, m.id);
        continue;
      }
      for (const rr of m.resources) {
        if (!resourceMap.has(rr.resourceId))
          err('E_MOD_BAD_RES', `模块 ${m.id} 引用了不存在的资源 ${rr.resourceId}`, m.id);
      }
    }
  }

  // ---------- crossCutting ----------
  for (const cs of c.crossCutting) {
    if (!cs.title || !cs.mark) err('E_CROSS_FIELD', `crossCutting ${cs.id} 字段缺失`, cs.id);
    if (!Array.isArray(cs.items) || !cs.items.length) {
      err('E_CROSS_EMPTY', `crossCutting ${cs.id} 没有条目`, cs.id);
      continue;
    }
    for (const it of cs.items) {
      if (!resourceMap.has(it.resourceId))
        err('E_CROSS_BAD_RES', `crossCutting ${cs.id} 引用了不存在的资源 ${it.resourceId}`, cs.id);
    }
  }

  // ---------- routes ----------
  for (const rt of c.routes) {
    if (!rt.title || !Array.isArray(rt.weeks) || !rt.weeks.length)
      err('E_ROUTE_FIELD', `route ${rt.id} 结构不完整`, rt.id);
    for (const w of rt.weeks || []) {
      if (!w.label || !w.content) err('E_ROUTE_WEEK', `route ${rt.id} 的周条目缺少 label/content`, rt.id);
      for (const ref of w.refs || []) {
        if (!stageMap.has(ref) && !crossMap.has(ref) && !moduleIds.has(ref))
          err('E_ROUTE_REF', `route ${rt.id} 引用了不存在的节点 ${ref}`, rt.id);
      }
    }
  }

  // ---------- 覆盖率 ----------
  const referenced = new Set();
  for (const st of c.stages) for (const m of st.modules) for (const r of m.resources) referenced.add(r.resourceId);
  for (const cs of c.crossCutting) for (const it of cs.items) referenced.add(it.resourceId);
  for (const r of c.resources) {
    if (!referenced.has(r.id)) warn('W_RES_ORPHAN', `资源从未被引用: ${r.id} (${r.url})`, r.id);
  }

  // 每个来源都应有内容
  for (const s of c.sources) {
    const n = c.resources.filter(r => r.sourceId === s.id).length;
    if (n === 0) err('E_SOURCE_UNUSED', `来源 ${s.id} 没有任何资源`, s.id);
  }

  // ---------- 统计一致性 ----------
  const st = c.meta.stats || {};
  let refCount = 0;
  for (const s of c.stages) for (const m of s.modules) refCount += m.resources.length;
  for (const cs of c.crossCutting) refCount += cs.items.length;
  const actual = {
    stages: c.stages.length,
    modules: moduleIds.size,
    crossCutting: c.crossCutting.length,
    routes: c.routes.length,
    resources: c.resources.length,
    references: refCount,
    sources: c.sources.length,
  };
  for (const [k, v] of Object.entries(actual)) {
    if (st[k] !== v) err('E_STATS', `meta.stats.${k} 声明 ${st[k]} 与实际 ${v} 不一致`);
  }
  // 引用数应 >= 唯一资源数（同一资源可复用于多处），差额即复用次数
  if (refCount < c.resources.length)
    err('E_STATS_REF', `引用数 ${refCount} 小于唯一资源数 ${c.resources.length}，存在未被放置的资源`);
  const reuse = refCount - c.resources.length;
  if (reuse > 0)
    warn('W_RES_REUSE', `${reuse} 条资源被复用在多处（引用 ${refCount} 次 / 唯一 ${c.resources.length} 条）`);

  // ---------- 地图坐标与解锁规则 ----------
  const seenXY = new Set();
  for (const st of c.stages) {
    if (!st.map || typeof st.map.x !== 'number' || typeof st.map.y !== 'number')
      err('E_STAGE_MAP', `stage ${st.id} 缺少 map 坐标`, st.id);
    else {
      if (st.map.x < 0 || st.map.x > 100 || st.map.y < 0 || st.map.y > 100)
        err('E_STAGE_MAP_RANGE', `stage ${st.id} 的坐标超出 0-100`, st.id);
      const key = st.map.x + ',' + st.map.y;
      if (seenXY.has(key)) err('E_STAGE_MAP_DUP', `stage ${st.id} 的坐标与其他关重复`, st.id);
      seenXY.add(key);
    }
    if (!st.unlock || !Array.isArray(st.unlock.requires))
      err('E_STAGE_UNLOCK', `stage ${st.id} 缺少 unlock.requires`, st.id);
    else for (const rid of st.unlock.requires) {
      if (!stageMap.has(rid)) err('E_STAGE_UNLOCK_REF', `stage ${st.id} 的解锁依赖不存在: ${rid}`, st.id);
      const req = stageMap.get(rid);
      if (req && req.order >= st.order) err('E_STAGE_UNLOCK_ORDER', `stage ${st.id} 依赖了非前置关卡 ${rid}`, st.id);
    }
    // 第 0 关必须默认解锁
    if (st.order === 0 && st.unlock && st.unlock.requires.length > 0)
      err('E_STAGE0_LOCKED', '第 0 关不应有前置依赖');
  }

  // ---------- 水平测试题库 ----------
  const placementPath = path.join(ROOT, 'data', 'placement.json');
  if (!fs.existsSync(placementPath)) {
    err('E_NO_PLACEMENT', '缺少 data/placement.json');
  } else {
    let T;
    try {
      T = JSON.parse(fs.readFileSync(placementPath, 'utf8'));
    } catch (e) {
      err('E_PLACEMENT_PARSE', 'placement.json 不是合法 JSON: ' + e.message);
      T = null;
    }
    if (T) {
      for (const k of ['meta', 'dimensions', 'questions', 'scoringRules']) {
        if (!(k in T)) err('E_PLACEMENT_TOP', `placement 缺少 ${k}`);
      }
      const dimMap = new Map();
      for (const d of T.dimensions || []) {
        if (dimMap.has(d.id)) err('E_PLACEMENT_DIM_DUP', `维度 id 重复: ${d.id}`, d.id);
        dimMap.set(d.id, d);
        if (d.stageId && !stageMap.has(d.stageId))
          err('E_PLACEMENT_DIM_STAGE', `维度 ${d.id} 指向不存在的关卡 ${d.stageId}`, d.id);
      }
      const qIds = new Set();
      const perDim = {};
      for (const q of T.questions || []) {
        if (qIds.has(q.id)) err('E_PLACEMENT_Q_DUP', `题目 id 重复: ${q.id}`, q.id);
        qIds.add(q.id);
        if (!dimMap.has(q.dimension)) err('E_PLACEMENT_Q_DIM', `题目 ${q.id} 指向不存在的维度`, q.id);
        perDim[q.dimension] = (perDim[q.dimension] || 0) + 1;
        if (!Array.isArray(q.options) || q.options.length < 2)
          err('E_PLACEMENT_Q_OPTS', `题目 ${q.id} 选项不足`, q.id);
        const optIds = new Set();
        let hasBest = false;
        for (const o of q.options || []) {
          if (optIds.has(o.id)) err('E_PLACEMENT_OPT_DUP', `题目 ${q.id} 选项 id 重复: ${o.id}`, q.id);
          optIds.add(o.id);
          if ('score' in o && o.score === Math.max(...q.options.map(x => x.score))) hasBest = true;
        }
        if (!hasBest) err('E_PLACEMENT_NO_BEST', `题目 ${q.id} 没有正确答案`, q.id);
        if (!q.feedback && !q.options.every(o => o.feedback))
          warn('W_PLACEMENT_FEEDBACK', `题目 ${q.id} 缺少反馈文案`, q.id);
      }
      // 每个维度至少 2 题才有诊断意义
      for (const d of T.dimensions || []) {
        if ((perDim[d.id] || 0) < 2)
          warn('W_PLACEMENT_DIM_THIN', `维度 ${d.id} 只有 ${perDim[d.id] || 0} 题，诊断力度不足`, d.id);
      }
      // 关卡都应被至少一个维度覆盖（除第 0 关）
      const covered = new Set((T.dimensions || []).map(d => d.stageId));
      for (const st of c.stages) {
        if (st.order > 0 && !covered.has(st.id))
          warn('W_PLACEMENT_UNCOVERED', `关卡 ${st.id} 没有对应的测试维度`, st.id);
      }
    }
  }

  // ---------- 模块教学内容 ----------
  const contentPath = path.join(ROOT, 'data', 'content', 'modules.json');
  if (!fs.existsSync(contentPath)) {
    err('E_NO_CONTENT', '缺少 data/content/modules.json（模块正文）');
  } else {
    let M;
    try {
      M = JSON.parse(fs.readFileSync(contentPath, 'utf8')).modules;
    } catch (e) {
      err('E_CONTENT_PARSE', 'modules.json 不是合法 JSON: ' + e.message);
      M = null;
    }
    if (M) {
      const allModIds = [];
      for (const st of c.stages) for (const m of st.modules) allModIds.push(m.id);

      for (const mid of allModIds) {
        const d = M[mid];
        if (!d) { err('E_CONTENT_MISSING', `模块 ${mid} 没有正文内容（会退化成空壳）`, mid); continue; }
        for (const k of ['core', 'body', 'example', 'pitfall']) {
          if (!d[k]) err('E_CONTENT_FIELD', `模块 ${mid} 缺少 ${k}`, mid);
        }
        if (!Array.isArray(d.body) || d.body.length < 2)
          err('E_CONTENT_BODY', `模块 ${mid} 的 body 至少需要 2 段`, mid);
        // 内容密度：防止写一句话凑数
        const len = (d.core || '').length
          + (Array.isArray(d.body) ? d.body.join('').length : 0)
          + (d.example || '').length + (d.pitfall || '').length;
        if (len < 200) err('E_CONTENT_THIN', `模块 ${mid} 内容过少（${len} 字，应 ≥ 200）`, mid);
      }
      // 反向：内容表里不该有课程中不存在的模块
      for (const mid of Object.keys(M)) {
        if (!allModIds.includes(mid)) err('E_CONTENT_ORPHAN', `内容表含未知模块 ${mid}`, mid);
      }
      const total = Object.values(M).reduce((a, d) =>
        a + (d.core || '').length + (d.body || []).join('').length + (d.example || '').length + (d.pitfall || '').length, 0);
      const covered = Object.keys(M).length;
      warn('W_CONTENT_STATS', `正文覆盖 ${covered}/${allModIds.length} 个模块，共 ${total} 字（平均 ${Math.round(total / Math.max(covered, 1))} 字/模块）`);
    }
  }

  // ---------- 徽章定义 ----------
  const badgePath = path.join(ROOT, 'data', 'badges.json');
  if (fs.existsSync(badgePath)) {
    const B = JSON.parse(fs.readFileSync(badgePath, 'utf8'));
    const ids = new Set();
    const VALID_TYPES = new Set(['count', 'percent', 'stage', 'placement']);
    for (const b of B.badges || []) {
      if (ids.has(b.id)) err('E_BADGE_DUP', `徽章 id 重复: ${b.id}`, b.id);
      ids.add(b.id);
      if (!b.name || !b.icon || !b.desc) err('E_BADGE_FIELD', `徽章 ${b.id} 字段缺失`, b.id);
      if (!VALID_TYPES.has(b.type)) err('E_BADGE_TYPE', `徽章 ${b.id} 类型非法: ${b.type}`, b.id);
      if (b.type === 'stage' && !stageMap.has(b.value))
        err('E_BADGE_STAGE', `徽章 ${b.id} 指向不存在的关卡 ${b.value}`, b.id);
    }
  }

  if (CHECK_LINKS) {
    checkLinks(c).then(finish);
    return;
  }
  finish();
}

async function checkLinks(c) {
  const CONCURRENCY = 8;
  const queue = [...c.resources];
  let done = 0;
  const bad = [];

  async function worker() {
    while (queue.length) {
      const r = queue.shift();
      if (!r) break;
      done++;
      try {
        const res = await fetch(r.url, {
          method: 'GET',
          redirect: 'follow',
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; ai-pm-learning-map/1.0 link-check)' },
          signal: AbortSignal.timeout(25000),
        });
        // GitHub blob 页面、站点首页都应 200
        if (res.status !== 200) bad.push({ id: r.id, url: r.url, status: res.status });
      } catch (e) {
        bad.push({ id: r.id, url: r.url, status: 'ERR:' + e.name });
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  for (const b of bad) err('E_LINK', `链接不可达 [${b.status}] ${b.url}`, b.id);
  warn('W_LINK_CHECKED', `已检查 ${done} 条链接，失败 ${bad.length} 条`);
}

function finish() {
  const result = {
    ok: errors.length === 0,
    errors,
    warnings,
    dataPath: path.relative(ROOT, DATA_PATH),
  };
  if (AS_JSON) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const icon = result.ok ? '✅' : '❌';
    console.log(`${icon} 校验 ${result.ok ? '通过' : '失败'} — ${path.relative(ROOT, DATA_PATH)}`);
    if (errors.length) {
      console.log(`\n错误 (${errors.length}):`);
      for (const e of errors) console.log(`  [${e.code}] ${e.msg}${e.where ? ' @' + e.where : ''}`);
    }
    if (warnings.length) {
      console.log(`\n警告 (${warnings.length}):`);
      for (const w of warnings) console.log(`  [${w.code}] ${w.msg}${w.where ? ' @' + w.where : ''}`);
    }
    if (result.ok && !warnings.length) console.log('  结构与引用全部正常。');
  }
  process.exitCode = errors.length ? 1 : 0;
}

main();
