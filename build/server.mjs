#!/usr/bin/env node
/**
 * server.mjs — 零依赖只读 API 服务
 *
 * 用法:
 *   node build/server.mjs                 默认 http://127.0.0.1:8787
 *   node build/server.mjs --port 9000
 *   node build/server.mjs --host 0.0.0.0  允许局域网访问（移动端调试用）
 *
 * 端点:
 *   GET /                          学习地图 HTML（dist/index.html）
 *   GET /api/meta                  元信息与统计
 *   GET /api/sources               来源列表
 *   GET /api/stages                全部关卡（含模块与资源）
 *   GET /api/stages/:order         单个关卡（0-5）
 *   GET /api/cross-cutting         横向专题
 *   GET /api/routes                推荐路线
 *   GET /api/resources             全部资源
 *   GET /api/resources?source=xue  按来源过滤
 *   GET /api/resources?q=评测       关键词搜索（标签/模块/关卡）
 *   GET /api/search?q=评测          同上，语义更明确的别名
 *   GET /api/curriculum            完整数据集
 *   GET /learning-map.md           Markdown
 *   GET /resources.csv             CSV（带 BOM）
 *   GET /map.mmd                   Mermaid
 *   GET /map.opml                  OPML
 *   GET /health                    健康检查
 *
 * 所有端点支持 CORS，便于其他前端/移动端直接消费。
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DATA_PATH = path.join(ROOT, 'data', 'curriculum.json');

const argv = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const PORT = Number(getArg('--port', 8787));
const HOST = getArg('--host', '127.0.0.1');

const C = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const SRC = Object.fromEntries(C.sources.map(s => [s.id, s]));
const RES = Object.fromEntries(C.resources.map(r => [r.id, r]));

/** 把资源展开成带上下文的扁平对象，便于检索与客户端渲染 */
function flattenResources() {
  const out = [];
  for (const s of C.stages) {
    for (const m of s.modules) {
      for (const rr of m.resources) {
        const r = RES[rr.resourceId];
        out.push({
          id: r.id, label: rr.label, url: r.url, type: r.type,
          source: { id: r.sourceId, abbr: SRC[r.sourceId].abbr, name: SRC[r.sourceId].name, repo: SRC[r.sourceId].repo },
          context: { kind: 'stage', stageOrder: s.order, stage: s.title, module: m.title, moduleId: m.id },
        });
      }
    }
  }
  for (const c of C.crossCutting) {
    for (const it of c.items) {
      const r = RES[it.resourceId];
      out.push({
        id: r.id, label: it.label, url: r.url, type: r.type,
        source: { id: r.sourceId, abbr: SRC[r.sourceId].abbr, name: SRC[r.sourceId].name, repo: SRC[r.sourceId].repo },
        context: { kind: 'cross', crossMark: c.mark, cross: c.title, crossId: c.id },
      });
    }
  }
  return out;
}
const FLAT = flattenResources();

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'content-type': type,
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,OPTIONS',
    'cache-control': 'no-cache',
    ...extra,
  });
  res.end(payload);
}

function readDist(name) {
  const p = path.join(DIST, name);
  return fs.existsSync(p) ? fs.readFileSync(p) : null;
}

const STATIC_TYPES = {
  'index.html': 'text/html; charset=utf-8',
  'learning-map.md': 'text/markdown; charset=utf-8',
  'resources.csv': 'text/csv; charset=utf-8',
  'stages.csv': 'text/csv; charset=utf-8',
  'map.mmd': 'text/plain; charset=utf-8',
  'map.opml': 'application/xml; charset=utf-8',
  'curriculum.json': 'application/json; charset=utf-8',
  'curriculum.min.json': 'application/json; charset=utf-8',
  'resources.jsonl': 'application/x-ndjson; charset=utf-8',
};

const routes = [
  ['GET', /^\/health$/, () => ({ status: 'ok', version: C.meta.version, resources: C.resources.length })],

  ['GET', /^\/api\/meta$/, () => C.meta],

  ['GET', /^\/api\/sources$/, () => C.sources],

  ['GET', /^\/api\/stages$/, () => C.stages],

  ['GET', /^\/api\/stages\/(\d+)$/, (m) => {
    const st = C.stages.find(s => s.order === Number(m[1]));
    return st || [404, { error: 'not_found', message: `没有第 ${m[1]} 关` }];
  }],

  ['GET', /^\/api\/cross-cutting$/, () => C.crossCutting],

  ['GET', /^\/api\/routes$/, () => C.routes],

  ['GET', /^\/api\/curriculum$/, () => C],

  ['GET', /^\/api\/resources$/, (m, q) => {
    let list = FLAT;
    const src = q.get('source');
    if (src) {
      if (!SRC[src]) return [400, { error: 'bad_source', message: `未知来源 ${src}`, valid: Object.keys(SRC) }];
      list = list.filter(r => r.source.id === src);
    }
    const kindRaw = q.get('kind');
    if (kindRaw) list = list.filter(r => r.context.kind === kindRaw);
    const stageRaw = q.get('stage');
    if (stageRaw) list = list.filter(r => r.context.kind === 'stage' && String(r.context.stageOrder) === stageRaw);
    const typeRaw = q.get('type');
    if (typeRaw) list = list.filter(r => r.type === typeRaw);
    const kw = q.get('q');
    if (kw) {
      const k = kw.toLowerCase();
      list = list.filter(r =>
        r.label.toLowerCase().includes(k) ||
        r.url.toLowerCase().includes(k) ||
        (r.context.module || '').toLowerCase().includes(k) ||
        (r.context.stage || '').toLowerCase().includes(k) ||
        (r.context.cross || '').toLowerCase().includes(k));
    }
    return { total: list.length, items: list };
  }],

  ['GET', /^\/api\/search$/, (m, q) => {
    const kw = (q.get('q') || '').trim();
    if (!kw) return [400, { error: 'missing_q', message: '请提供 ?q=关键词' }];
    const k = kw.toLowerCase();
    const hits = FLAT.filter(r =>
      r.label.toLowerCase().includes(k) ||
      (r.context.module || '').toLowerCase().includes(k) ||
      (r.context.stage || '').toLowerCase().includes(k) ||
      (r.context.cross || '').toLowerCase().includes(k));
    return { query: kw, total: hits.length, items: hits };
  }],
];

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '');

  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(u.pathname);

  // 静态产物
  const staticName = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  if (STATIC_TYPES[staticName]) {
    const buf = readDist(staticName);
    if (buf) return send(res, 200, buf, STATIC_TYPES[staticName]);
    return send(res, 503, { error: 'not_built', message: '请先运行 node build/build.mjs 生成 dist/' });
  }

  // 资料库静态页：只允许 dist/library 之内的 .html / .css，防止路径穿越
  if (pathname === '/library' || pathname.startsWith('/library/')) {
    const LIB = path.join(DIST, 'library');
    let rel = pathname.slice('/library'.length).replace(/^\/+/, '') || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const abs = path.resolve(LIB, rel);
    const ext = path.extname(abs);
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8' };
    if (!abs.startsWith(LIB + path.sep) || !types[ext]) return send(res, 404, { error: 'not_found' });
    if (!fs.existsSync(abs)) return send(res, 404, { error: 'not_found', message: `资料库没有 ${rel}` });
    return send(res, 200, fs.readFileSync(abs), types[ext]);
  }

  // API
  for (const [method, re, handler] of routes) {
    if (req.method !== method) continue;
    const m = pathname.match(re);
    if (!m) continue;
    try {
      const out = handler(m, u.searchParams);
      if (Array.isArray(out) && typeof out[0] === 'number') return send(res, out[0], out[1]);
      return send(res, 200, out);
    } catch (e) {
      return send(res, 500, { error: 'internal', message: e.message });
    }
  }

  send(res, 404, {
    error: 'not_found',
    message: `没有这个端点: ${pathname}`,
    endpoints: ['/api/meta', '/api/sources', '/api/stages', '/api/stages/:order', '/api/cross-cutting',
      '/api/routes', '/api/resources', '/api/search?q=', '/api/curriculum', '/health'],
  });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`❌ 端口 ${PORT} 已被占用。`);
    console.error(`   换一个端口: node build/server.mjs --port ${PORT + 1}`);
    console.error(`   或查看占用者: lsof -nP -iTCP:${PORT} -sTCP:LISTEN`);
  } else {
    console.error('❌ 服务启动失败:', e.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`🌐 学习地图服务已启动`);
  console.log(`   本机     http://${HOST}:${PORT}/`);
  console.log(`   API      http://${HOST}:${PORT}/api/meta`);
  console.log(`   搜索示例 http://${HOST}:${PORT}/api/search?q=评测`);
  console.log(`   数据     ${C.meta.stats.sources} 来源 · ${C.meta.stats.stages} 关卡 · ${C.meta.stats.resources} 资源`);
  if (HOST === '0.0.0.0') {
    console.log(`   局域网   请用本机内网 IP 访问，便于手机端调试`);
  }
});
