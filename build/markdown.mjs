/**
 * markdown.mjs — 零依赖 Markdown → HTML（覆盖知识库实际用到的语法）
 *
 * 支持：ATX 标题、段落、有序/无序列表（含嵌套缩进）、GFM 表格、围栏代码、
 * 引用、分隔线、图片、链接、行内代码、粗体、斜体、删除线。
 * 所有文本先转义，再套标记，因此 Markdown 里的原始 HTML 不会被执行。
 *
 * opts.link(href) 可改写链接（用于把仓库内相对 .md 链接指向站内页面）。
 */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

function safeUrl(u) {
  const t = String(u).trim();
  if (/^(javascript|data|vbscript):/i.test(t)) return '#';
  return t;
}

export function inline(src, opts = {}) {
  // 先抽出行内代码，避免其中的符号被当成标记
  const codes = [];
  let s = String(src).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  // 图片 / 链接（文本已转义，URL 中的 &amp; 需还原后再转义）
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, alt, url) => {
    const raw = url.replace(/&amp;/g, '&');
    const src = opts.image ? opts.image(raw) : raw;
    return `<img src="${esc(safeUrl(src))}" alt="${alt}" loading="lazy">`;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, text, url) => {
    const raw = url.replace(/&amp;/g, '&');
    const href = opts.link ? opts.link(raw) : raw;
    const ext = /^https?:/i.test(href);
    return `<a href="${esc(safeUrl(href))}"${ext ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`;
  });
  s = s.replace(/(^|[\s(（])(https?:\/\/[^\s<)）]+)/g, (_, p, u) =>
    `${p}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
  return s;
}

const isTableSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

export function slugify(t) {
  return String(t).toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

/** 返回 { html, toc }，toc 为 h2/h3 目录 */
export function markdown(md, opts = {}) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const toc = [];
  const used = new Set();
  let i = 0;
  const il = t => inline(t, opts);

  function list(start) {
    // 收集同一列表块（允许缩进子项与续行）
    const baseIndent = lines[start].match(listRe)[1].length;
    const ordered = /\d/.test(lines[start].match(listRe)[2]);
    const items = [];
    let j = start;
    while (j < lines.length) {
      const l = lines[j];
      const m = l.match(listRe);
      if (m && m[1].length === baseIndent) { items.push([m[3]]); j++; continue; }
      if (l.trim() === '') {
        const nx = lines[j + 1];
        if (nx && (nx.match(listRe)?.[1].length >= baseIndent || /^\s{2,}\S/.test(nx))) { j++; continue; }
        break;
      }
      if (/^\s+\S/.test(l) && items.length) { items[items.length - 1].push(l.slice(Math.min(baseIndent + 2, l.search(/\S/)))); j++; continue; }
      break;
    }
    const html = items.map(([first, ...rest]) => {
      const sub = rest.length ? markdown(rest.join('\n'), opts).html : '';
      const task = first.match(/^\[( |x|X)\]\s+(.*)$/);
      const body = task ? `<input type="checkbox" disabled${task[1] !== ' ' ? ' checked' : ''}> ${il(task[2])}` : il(first);
      return `<li>${body}${sub}</li>`;
    }).join('');
    return [ordered ? `<ol>${html}</ol>` : `<ul>${html}</ul>`, j];
  }

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const fence = line.match(/^\s*(```|~~~)\s*([\w+-]*)/);
    if (fence) {
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code${fence[2] ? ` data-lang="${esc(fence[2])}"` : ''}>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const lv = h[1].length;
      const text = il(h[2]);
      let id = slugify(h[2]) || 'h';
      while (used.has(id)) id += '-';
      used.add(id);
      if (lv === 2 || lv === 3) toc.push({ level: lv, id, text: h[2].replace(/[*`]/g, '') });
      out.push(`<h${lv} id="${esc(id)}">${text}</h${lv}>`);
      i++; continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue; }

    if (/^\s*>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${markdown(buf.join('\n'), opts).html}</blockquote>`);
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map(c => c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : '');
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') rows.push(splitRow(lines[i++]));
      const td = (tag, c, k) => `<${tag}${aligns[k] ? ` style="text-align:${aligns[k]}"` : ''}>${il(c)}</${tag}>`;
      out.push(`<div class="tbl"><table><thead><tr>${head.map((c, k) => td('th', c, k)).join('')}</tr></thead>`
        + `<tbody>${rows.map(r => `<tr>${head.map((_, k) => td('td', r[k] ?? '', k)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }

    if (listRe.test(line)) { const [html, j] = list(i); out.push(html); i = j; continue; }

    // 段落：直到空行或其它块开始
    const buf = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,6}\s|\s*```|\s*~~~|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i])
      && !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))) buf.push(lines[i++].trim());
    out.push(`<p>${buf.map(il).join('<br>')}</p>`);
  }
  return { html: out.join('\n'), toc };
}
