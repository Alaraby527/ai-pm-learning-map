#!/usr/bin/env node
/**
 * report.mjs — 生成 Markdown 维护报告
 *
 * 用法:
 *   node build/report.mjs              输出到 stdout
 *   node build/report.mjs --out FILE   写入文件
 *   node build/report.mjs --links      包含链接可达性检查
 *
 * 用途：定期人工复核、Issue 自动创建、周报。
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const OUT = (() => { const i = args.indexOf('--out'); return i >= 0 ? args[i + 1] : null; })();
const LINKS = args.includes('--links');

const C = JSON.parse(fs.readFileSync(new URL('../data/curriculum.json', import.meta.url), 'utf8'));
const SRC = Object.fromEntries(C.sources.map(s => [s.id, s]));

const L = [];
const p = (s = '') => L.push(s);

p(`# 学习地图数据健康报告`);
p();
p(`生成时间：${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`);
p(`数据核验日：${C.meta.verifiedAt}`);
p(`schema 版本：${C.meta.schemaVersion} · 数据版本：${C.meta.version}`);
p();

p('## 规模');
p();
p('| 指标 | 数值 |');
p('|---|---|');
p(`| 来源仓库 | ${C.meta.stats.sources} |`);
p(`| 能力关卡 | ${C.meta.stats.stages} |`);
p(`| 学习模块 | ${C.meta.stats.modules} |`);
p(`| 横向专题 | ${C.meta.stats.crossCutting} |`);
p(`| 推荐路线 | ${C.meta.stats.routes} |`);
p(`| 唯一资源 | ${C.meta.stats.resources} |`);
p(`| 资源引用 | ${C.meta.stats.references} |`);
p(`| 复用资源 | ${C.meta.stats.references - C.meta.stats.resources} |`);
p();

p('## 来源分布');
p();
const bySrc = {};
for (const s of C.stages) for (const m of s.modules) for (const rr of m.resources) {
  const sid = C.resources.find(r => r.id === rr.resourceId)?.sourceId;
  if (sid) bySrc[sid] = (bySrc[sid] || 0) + 1;
}
for (const x of C.crossCutting) for (const it of x.items) {
  const sid = C.resources.find(r => r.id === it.resourceId)?.sourceId;
  if (sid) bySrc[sid] = (bySrc[sid] || 0) + 1;
}
p('| 标记 | 仓库 | 引用数 | 最后更新 | 协议 |');
p('|---|---|---|---|---|');
for (const s of C.sources) {
  p(`| ${s.abbr} | ${s.repo} | ${bySrc[s.id] || 0} | ${s.updated} | ${s.license} |`);
}
p();

// 过期预警：来源更新距今
p('## 时效预警');
p();
const now = new Date();
const days = d => Math.round((now - new Date(d)) / 86400000);
let stale = false;
for (const s of C.sources) {
  const since = days(s.updated);
  if (since > 90) {
    p(`- ⚠️ **${s.abbr} ${s.name}** 已 ${since} 天未更新（最后 ${s.updated}），建议复核该来源的资源是否仍有效`);
    stale = true;
  }
}
const sinceVerified = days(C.meta.verifiedAt);
if (sinceVerified > 60) {
  p(`- ⚠️ **整体链接核验**已过去 ${sinceVerified} 天（${C.meta.verifiedAt}），建议运行 \`npm run validate:links\` 并更新 verifiedAt`);
  stale = true;
}
if (!stale) p('- ✅ 所有来源在 90 天内均有更新，整体核验在 60 天内');
p();

if (LINKS) {
  p('## 链接可达性');
  p();
  const bad = [];
  const CONC = 8;
  const queue = [...C.resources];
  let done = 0;
  await Promise.all(Array.from({ length: CONC }, async () => {
    while (queue.length) {
      const r = queue.shift();
      if (!r) break;
      done++;
      try {
        const res = await fetch(r.url, {
          redirect: 'follow',
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; ai-pm-learning-map report)' },
          signal: AbortSignal.timeout(25000),
        });
        if (res.status !== 200) bad.push({ ...r, status: res.status });
      } catch (e) {
        bad.push({ ...r, status: 'ERR:' + e.name });
      }
    }
  }));
  p(`检查 ${done} 条链接，**失效 ${bad.length} 条**。`);
  p();
  if (bad.length) {
    p('| ID | 来源 | 标签 | 状态 | URL |');
    p('|---|---|---|---|---|');
    for (const b of bad) p(`| ${b.id} | ${SRC[b.sourceId].abbr} | ${b.label} | ${b.status} | ${b.url} |`);
  } else {
    p('✅ 全部可达');
  }
  p();
}

p('## 维护动作');
p();
p('```bash');
p('npm run validate:links    # 校验全部链接');
p('npm run build:all         # 重新生成产物');
p('npm test                  # 数据 + 产物双重校验');
p('node build/report.mjs --links --out report.md   # 生成本报告');
p('```');
p();

const text = L.join('\n');
if (OUT) {
  fs.writeFileSync(OUT, text);
  console.error(`已写入 ${OUT}`);
} else {
  console.log(text);
}
