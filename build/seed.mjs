import fs from 'node:fs';
import path from 'node:path';

// seed.mjs 有两种用途：
//   1. 首次初始化：从 /tmp/raw.json（早期 HTML 抽取的中间产物）生成 data/curriculum.json
//   2. 仅更新 meta：当 data/curriculum.json 已存在时，保留现有内容，只刷新 meta 字段
// 档 2 让脚本可重复运行，不再依赖一次性的中间文件。
const DATA_PATH = 'data/curriculum.json';
const RAW_PATH = '/tmp/raw.json';

const hasData = fs.existsSync(DATA_PATH);
const existing = hasData ? JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')) : null;

let DATA, CROSS;
if (existing) {
  // 从现有数据还原 DATA / CROSS 形状，保证后续逻辑一致
  DATA = existing.stages.map(s => ({
    k: String(s.order), num: s.num, title: s.title, tag: s.tag, key: s.key,
    goal: s.goal, note: s.note,
    mods: s.modules.map(m => ({
      nm: m.title, note: m.note,
      src: m.resources.map(rr => {
        const res = existing.resources.find(x => x.id === rr.resourceId);
        return [res.sourceId, rr.label, res.url];
      }),
    })),
  }));
  CROSS = existing.crossCutting.map(c => ({
    mk: c.mark, t: c.title,
    items: c.items.map(it => {
      const res = existing.resources.find(x => x.id === it.resourceId);
      return [it.label, res.sourceId, res.url];
    }),
  }));
} else {
  if (!fs.existsSync(RAW_PATH)) {
    console.error('❌ 既没有 data/curriculum.json，也没有 /tmp/raw.json，无法初始化。');
    console.error('   seed.mjs 仅用于首次搭建；日常维护请直接编辑 data/curriculum.json。');
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(RAW_PATH, 'utf8'));
  DATA = raw.DATA;
  CROSS = raw.CROSS;
}

const SOURCE_ROLES = {
  xue:  {abbr:'学', name:'learn-ai', repo:'itshen/learn-ai', site:'https://xueai.app',
         size:'454 课时 / 23 篇章', count:'454 课时', updated:'2026-10-23', license:'AGPL-3.0',
         role:'course', roleLabel:'课程 · 讲原理',
         summary:'唯一成体系的课程，交互式幻灯片，覆盖从大模型原理到 Agent Harness 工程'},
  wei:  {abbr:'维', name:'AIPM-Wiki', repo:'archlizheng/AIPM-Wiki', site:null,
         size:'215 篇', count:'215 篇', updated:'2026-11-06', license:'CC BY-NC-SA 4.0',
         role:'methodology', roleLabel:'方法论 · 讲得清',
         summary:'唯一的中文原创方法论与面试题库，一手信源核验，结构统一'},
  ku:   {abbr:'库', name:'AIPM', repo:'AI-PM-Wiki/AIPM', site:'https://aipm.ac',
         size:'844 篇', count:'844 篇', updated:'2026-11-23', license:'未声明',
         role:'encyclopedia', roleLabel:'百科 · 查得全',
         summary:'广度型百科，覆盖岗位、行业、技术通识与书籍原文'},
  ce:   {abbr:'册', name:'playbook', repo:'yaowenhu-pm/ai-product-playbook', site:'https://yaowenhu-pm.github.io/ai-product-playbook/',
         size:'14 章 + 5 工具 + 2 案例', count:'21 篇', updated:'2026-11-01', license:'MIT',
         role:'practice', roleLabel:'实践 · 做得对',
         summary:'在岗实践手册，讲可靠性、成本、采纳与责任边界'},
  xuan: {abbr:'选', name:'awesome-aipm', repo:'jiaxuan-tao/awesome-ai-product-manager', site:null,
         size:'68 篇笔记 + 40 个项目', count:'108 篇', updated:'2026-11-24', license:'未声明',
         role:'frontier', roleLabel:'前沿 · 跟得上',
         summary:'前沿工具地图，覆盖 Agent、MCP、Skill 与开源项目拆解'},
};

function inferType(url){
  if (url.includes('xueai.app/slides/')) return 'slide';
  if (/\/tree\//.test(url)) return 'collection';
  if (/github\.com\/[^/]+\/[^/]+\/blob\//.test(url)) return 'doc';
  if (url.startsWith('https://aipm.ac')) return 'wiki';
  return 'page';
}

let rn = 0;
const resources = [];
const rid = (sourceId, url) => {
  const found = resources.find(r => r.sourceId===sourceId && r.url===url);
  if (found) return found.id;
  const id = 'res-' + String(++rn).padStart(3,'0');
  resources.push({id, sourceId, url, type: inferType(url), verified:true, checkStatus:200});
  return id;
};

// 地图布局：蜈蚣形路径，每关一个节点。x/y 为百分比坐标，curve 控制连线的弧向。
const MAP_LAYOUT = [
  { order: 0, x: 9, y: 66, curve: 'up' },
  { order: 1, x: 26, y: 34, curve: 'up' },
  { order: 2, x: 43, y: 66, curve: 'down' },
  { order: 3, x: 60, y: 34, curve: 'up' },
  { order: 4, x: 76, y: 66, curve: 'down' },
  { order: 5, x: 91, y: 34, curve: 'up' },
];

const stages = DATA.map((s,i) => {
  const order = Number(s.k);
  const layout = MAP_LAYOUT.find(m => m.order === order) || { x: 10 + i * 16, y: 50, curve: 'up' };
  return {
    id: 'stage-' + s.k,
    order,
    num: s.num,
    title: s.title,
    tag: s.tag,
    duration: s.tag,
    key: !!s.key,
    goal: s.goal,
    note: s.note || null,
    map: { x: layout.x, y: layout.y, curve: layout.curve },
    // 解锁规则：第 0 关默认解锁，其余需前一关完成。
    // waivable 表示可由水平测试判定为「可跳过」。
    unlock: {
      requires: order === 0 ? [] : ['stage-' + (order - 1)],
      waivable: true,
    },
    modules: s.mods.map((m,j) => ({
      id: `mod-${s.k}-${j+1}`,
      order: j+1,
      title: m.nm,
      note: m.note || null,
      resources: m.src.map(([sourceId,label,url]) => {
        const id = rid(sourceId,url);
        return {resourceId:id, label};
      })
    }))
  };
});

const crossCutting = CROSS.map((c,i) => ({
  id: 'cross-' + c.mk.toLowerCase(),
  order: i+1,
  mark: c.mk,
  title: c.t,
  items: c.items.map(([label,sourceId,url]) => {
    const id = rid(sourceId,url);
    return {resourceId:id, label};
  })
}));

// fill resource labels (first occurrence wins)
for (const st of stages) for (const m of st.modules) for (const r of m.resources){
  const res = resources.find(x=>x.id===r.resourceId); if(!res.label) res.label = r.label;
}
for (const c of crossCutting) for (const it of c.items){
  const res = resources.find(x=>x.id===it.resourceId); if(!res.label) res.label = it.label;
}

const routes = [
  {id:'route-4w', title:'四周速通', subtitle:'赶面试 / 时间极少', audience:'需要在 1 个月内面试',
   caution:'跳过第 4 关与横向 C。面试能过，上手会吃力。',
   weeks:[
     {week:1, label:'第 1 周', content:'第 0 关 + 第 1 关模块 1.1 / 1.2 / 1.5', output:'能画链路图、能讲幻觉四应对', refs:['stage-0','mod-1-1','mod-1-2','mod-1-5']},
     {week:2, label:'第 2 周', content:'第 2 关模块 2.1 / 2.2 / 2.3', output:'一份 30 条评测集 + 一份 AI PRD', refs:['mod-2-1','mod-2-2','mod-2-3']},
     {week:3, label:'第 3 周', content:'第 3 关模块 3.1 / 3.5 / 3.6', output:'能讲可靠性与权限设计', refs:['mod-3-1','mod-3-5','mod-3-6']},
     {week:4, label:'第 4 周', content:'第 5 关全部', output:'四类题各 20 道 + 3 个项目故事', refs:['stage-5']},
   ]},
  {id:'route-12w', title:'十二周系统', subtitle:'推荐，零基础转行', audience:'零基础或跨行转岗',
   caution:'W8 末和 W11 末各做一次完整复述，讲不清就回炉。',
   weeks:[
     {week:1, label:'W1 定位', content:'第 0 关，选方向，能力自评', output:'明确目标岗位与短板', refs:['stage-0']},
     {week:'2-5', label:'W2–W5 技术认知', content:'第 1 关全部 + 横向 A 成本基础', output:'能画链路、能算账', refs:['stage-1','cross-a']},
     {week:'6-8', label:'W6–W8 产品定义', content:'第 2 关，产出完整文档包（关键期）', output:'需求分析 + 评测集 + PRD + 成本模型', refs:['stage-2']},
     {week:'9-11', label:'W9–W11 生产交付', content:'第 3 关 + 内部服务助手四课（必做）', output:'四份自洽文档', refs:['stage-3','mod-3-8']},
     {week:12, label:'W12 体验手艺', content:'第 4 关核心模块 + 补第 5 关材料', output:'AI 味儿自查清单 + 信任曲线', refs:['stage-4','stage-5']},
   ]},
  {id:'route-pro', title:'在职进阶', subtitle:'已在岗，缺方法论', audience:'已在 AI 产品岗，需补短板',
   caution:null,
   weeks:[
     {week:1, label:'写不好 PRD / 定义不了验收', content:'第 2 关模块 2.2、2.3', output:'可评审的评测集与 PRD', refs:['mod-2-2','mod-2-3']},
     {week:2, label:'项目总在 demo 到生产之间崩', content:'第 3 关模块 3.5、3.6、3.7 + 册·可靠性', output:'可靠性清单与权限矩阵', refs:['mod-3-5','mod-3-6','mod-3-7']},
     {week:3, label:'产品做出来没人用', content:'第 4 关全部 + 册·采纳度量', output:'信任曲线与采纳指标', refs:['stage-4']},
     {week:4, label:'成本失控', content:'横向 A 全部', output:'成本模型与三个降本杠杆', refs:['cross-a']},
     {week:5, label:'要做 Agent 平台', content:'第 3 关 + 横向 C', output:'平台选型与治理方案', refs:['stage-3','cross-c']},
   ]},
];

const prevMeta = existing?.meta || {};
const curriculum = {
  meta: {
    id:'ai-pm-learning-map',
    title:'AI 产品经理学习地图',
    subtitle:'5 个中文开源仓库融合重组的能力路线',
    version:'1.0.0',
    schemaVersion:'1.0',
    language:'zh-CN',
    verifiedAt: prevMeta.verifiedAt || '2026-11-24',
    generator:'seed.mjs',
    description:'按能力阶段而非仓库目录重组的中文 AI 产品经理学习路线，含 6 个能力关卡、5 个横向专题、3 条推荐路线，支持端到端的学习进度追踪。',
    progressModel:'module',  // 进度以模块为最小完成单位
    features:['progress-tracking','multi-format-export','readonly-api','cli'],
    stats:{}
  },
  sources: Object.entries(SOURCE_ROLES).map(([id,v]) => ({
    id, ...v,
    url: 'https://github.com/' + v.repo
  })),
  stages,
  crossCutting,
  routes,
  resources
};

const refCount = stages.reduce((a,s)=>a+s.modules.reduce((b,m)=>b+m.resources.length,0),0)
  + crossCutting.reduce((a,c)=>a+c.items.length,0);

curriculum.meta.stats = {
  stages: stages.length,
  modules: stages.reduce((a,s)=>a+s.modules.length,0),
  crossCutting: crossCutting.length,
  routes: routes.length,
  resources: resources.length,   // 唯一 URL 数
  references: refCount,          // 引用/放置数（同一资源可出现在多处）
  sources: curriculum.sources.length,
};

fs.mkdirSync('data',{recursive:true});
fs.writeFileSync('data/curriculum.json', JSON.stringify(curriculum,null,2)+'\n');
console.log('stages',curriculum.meta.stats.stages,'modules',curriculum.meta.stats.modules,'resources',curriculum.meta.stats.resources);
