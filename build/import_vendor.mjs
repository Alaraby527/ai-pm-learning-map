/**
 * import_vendor.mjs — 把 vendor/ 下两个自有仓库导入为 data/vendor/*.json
 *
 *   vendor/aipm-learning-assistant  (TS 数据文件，Node ≥23.6 可直接 import 剥离类型)
 *   vendor/ai-pm-methodology-notes  (Markdown 笔记)
 *
 * 幂等：每次全量重写输出。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VA = path.join(ROOT, 'vendor', 'aipm-learning-assistant', 'src', 'data');
const VN = path.join(ROOT, 'vendor', 'ai-pm-methodology-notes');
const OUT = path.join(ROOT, 'data', 'vendor');
fs.mkdirSync(OUT, { recursive: true });

const load = f => import(pathToFileURL(path.join(VA, f)).href);
const write = (name, obj) => {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2) + '\n');
  return name;
};

const wiki = (await load('wiki-docs.ts')).WIKI_DOCS;
const plan = await load('study-plan.ts');
const assess = await load('self-assessment.ts');
const iq = (await load('interview-questions.ts')).INTERVIEW_QUESTIONS;
const ia = (await load('interview-answers.ts')).INTERVIEW_ANSWERS;
const ie = (await load('interview-experiences.ts')).INTERVIEW_EXPERIENCES;
const cards = (await load('knowledge-cards.ts')).KNOWLEDGE_CARDS;
const kmap = (await load('knowledge-map.ts')).KNOWLEDGE_MAP;
const prin = await load('principles.ts');

const titleOf = md => (md.match(/^#\s+(.+)$/m) || [])[1]?.trim() || null;

const wikiDocs = Object.entries(wiki).map(([p, md]) => ({
  path: p,
  section: p.split('/')[0],
  title: titleOf(md) || p,
  chars: md.length,
  markdown: md,
}));
const written = [];
written.push(write('wiki.json', {
  meta: {
    source: 'archlizheng/AIPM-Wiki（经 Alaraby527/aipm-learning-assistant 内置）',
    url: 'https://github.com/archlizheng/AIPM-Wiki',
    license: 'CC BY-NC-SA 4.0',
    count: wikiDocs.length,
  },
  docs: wikiDocs,
}));

written.push(write('study-plan.json', {
  meta: { source: 'Alaraby527/aipm-learning-assistant', weeks: plan.STUDY_PLAN_DATA.length, tasks: plan.TOTAL_TASKS },
  weeks: plan.STUDY_PLAN_DATA,
  deliverables: plan.PHASE1_DELIVERABLES,
}));
written.push(write('self-assessment.json', {
  meta: { source: 'Alaraby527/aipm-learning-assistant' },
  dimensions: assess.CAPABILITY_DIMENSIONS,
  questions: assess.ASSESSMENT_QUESTIONS,
  dimensionComments: assess.DIMENSION_COMMENTS,
  llmLevels: assess.LLM_LEVELS,
  portfolio: assess.PORTFOLIO_CHECKLIST,
}));
const ansById = Object.fromEntries(ia.map(a => [a.questionId, a]));
written.push(write('interview.json', {
  meta: { source: 'Alaraby527/aipm-learning-assistant', questions: iq.length },
  principles: prin.MOCK_PRINCIPLES,
  questions: iq.map(q => ({ ...q, answer: ansById[q.id] || null })),
  experiences: ie,
}));
written.push(write('knowledge.json', {
  meta: { source: 'Alaraby527/aipm-learning-assistant' },
  cards,
  map: kmap,
  resources: prin.MOCK_RESOURCES,
}));

const notes = fs.readdirSync(VN)
  .filter(f => f.endsWith('.md') && f !== 'README.md')
  .sort()
  .map(f => {
    const md = fs.readFileSync(path.join(VN, f), 'utf8');
    return { file: f, title: titleOf(md) || f.replace(/\.md$/, ''), chars: md.length, markdown: md };
  });
written.push(write('notes.json', {
  meta: { source: 'Alaraby527/ai-pm-methodology-notes', url: 'https://github.com/Alaraby527/ai-pm-methodology-notes', count: notes.length },
  notes,
}));

const missingAns = iq.filter(q => !ansById[q.id]).map(q => q.id);
console.log('✅ 已导入 → data/vendor/');
for (const f of written) console.log(`   ${String(fs.statSync(path.join(OUT, f)).size).padStart(9)} B  ${f}`);
console.log(`   知识库 ${wikiDocs.length} 篇 · 笔记 ${notes.length} 篇 · 12 周 ${plan.TOTAL_TASKS} 任务`);
console.log(`   面试题 ${iq.length}（缺答案 ${missingAns.length}${missingAns.length ? ': ' + missingAns.join(',') : ''}）· 自测 ${assess.ASSESSMENT_QUESTIONS.length} 题 · 知识卡 ${cards.length}`);
