#!/usr/bin/env python3
"""
build_xlsx.py — 从 data/curriculum.json 生成多工作表 Excel 工作簿

用法:
    python3 build/build_xlsx.py

产物: dist/learning-map.xlsx

工作表:
    总览      学习地图概览与统计
    关卡      6 个能力关卡，含目标与产出
    资源明细  182 条资源，每行带来源/关卡/模块/URL（可筛选）
    横向专题  5 个横向专题的资源
    推荐路线  3 条路线的阶段拆解
    来源      5 个来源仓库信息
"""
import json
import pathlib
import sys

def _ensure_openpyxl():
    """openpyxl 可能只装在特定解释器里，尝试常见位置后仍失败才报错。"""
    try:
        import openpyxl  # noqa
        return
    except ImportError:
        pass
    import glob
    import site
    for base in glob.glob('/Users/*/.dsh/dsh-runtimes/*/dependencies/python/lib/python*/site-packages'):
        if base not in sys.path:
            site.addsitedir(base)
        try:
            import openpyxl  # noqa
            return
        except ImportError:
            continue
    sys.exit("需要 openpyxl：pip install openpyxl")


_ensure_openpyxl()

from openpyxl import Workbook  # noqa: E402
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side  # noqa: E402
from openpyxl.utils import get_column_letter  # noqa: E402
from openpyxl.worksheet.table import Table, TableStyleInfo  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "curriculum.json"
OUT = ROOT / "dist" / "learning-map.xlsx"

C = json.loads(DATA.read_text(encoding="utf-8"))
SRC = {s["id"]: s for s in C["sources"]}
RES = {r["id"]: r for r in C["resources"]}
CONTENT_PATH = ROOT / "data" / "content" / "modules.json"
CONTENT = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))["modules"] if CONTENT_PATH.exists() else {}

# ---------- 样式 ----------
HDR_FILL = PatternFill("solid", fgColor="1F3A5F")
HDR_FONT = Font(color="FFFFFF", bold=True, size=11)
TITLE_FONT = Font(bold=True, size=16, color="1F3A5F")
SUB_FONT = Font(size=10, color="666666")
SECTION_FONT = Font(bold=True, size=12, color="1F3A5F")
THIN = Side(style="thin", color="D9D9D9")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="center")

SOURCE_TINT = {
    "xue": "E8EAFD",
    "wei": "E6F4EA",
    "ku": "FEF3E0",
    "ce": "FDE8F3",
    "xuan": "E3F6F8",
}


def style_header(ws, row=1, ncols=None):
    ncols = ncols or ws.max_column
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.alignment = CENTER
        cell.border = BORDER


def autosize(ws, widths):
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w


def add_table(ws, name, style="TableStyleMedium2"):
    ref = f"A1:{get_column_letter(ws.max_column)}{ws.max_row}"
    tab = Table(displayName=name, ref=ref)
    tab.tableStyleInfo = TableStyleInfo(
        name=style, showRowStripes=True, showColumnStripes=False
    )
    ws.add_table(tab)


wb = Workbook()

# ============================================================
# 1. 总览
# ============================================================
ws = wb.active
ws.title = "总览"
ws.sheet_view.showGridLines = False

ws["A1"] = C["meta"]["title"]
ws["A1"].font = TITLE_FONT
ws["A2"] = C["meta"]["subtitle"]
ws["A2"].font = SUB_FONT
ws["A3"] = f"版本 {C['meta']['version']}  ·  数据核验日 {C['meta']['verifiedAt']}  ·  schema {C['meta']['schemaVersion']}"
ws["A3"].font = SUB_FONT

r = 5
ws.cell(row=r, column=1, value=C["meta"]["description"]).alignment = WRAP
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
ws.row_dimensions[r].height = 32

r = 7
ws.cell(row=r, column=1, value="数据规模").font = SECTION_FONT
stats = C["meta"]["stats"]
rows = [
    ("来源仓库", stats["sources"], "个"),
    ("能力关卡", stats["stages"], "个"),
    ("学习模块", stats["modules"], "个"),
    ("资源链接", stats["resources"], "条（全部实测可达）"),
    ("横向专题", stats["crossCutting"], "个"),
    ("推荐路线", stats["routes"], "条"),
]
r = 8
for label, val, unit in rows:
    ws.cell(row=r, column=1, value=label).font = Font(bold=True)
    ws.cell(row=r, column=2, value=val).alignment = CENTER
    ws.cell(row=r, column=3, value=unit).font = SUB_FONT
    r += 1

r += 1
ws.cell(row=r, column=1, value="学习关卡").font = SECTION_FONT
r += 1
hdr = ["序号", "关卡", "时间", "分水岭", "目标能力", "模块数", "资源数"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=r, column=i, value=h)
style_header(ws, row=r, ncols=len(hdr))
hdr_row = r
r += 1
for s in C["stages"]:
    nres = sum(len(m["resources"]) for m in s["modules"])
    ws.cell(row=r, column=1, value=s["order"]).alignment = CENTER
    ws.cell(row=r, column=2, value=s["title"]).font = Font(bold=True)
    ws.cell(row=r, column=3, value=s["duration"])
    ws.cell(row=r, column=4, value="是" if s["key"] else "").alignment = CENTER
    ws.cell(row=r, column=5, value=s["goal"]).alignment = WRAP
    ws.cell(row=r, column=6, value=len(s["modules"])).alignment = CENTER
    ws.cell(row=r, column=7, value=nres).alignment = CENTER
    for c in range(1, 8):
        ws.cell(row=r, column=c).border = BORDER
    r += 1

autosize(ws, [6, 14, 16, 8, 60, 8, 8])

# ============================================================
# 2. 关卡
# ============================================================
ws = wb.create_sheet("关卡")
hdr = ["序号", "关卡", "时间", "分水岭", "目标能力", "备注", "模块明细"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=1, column=i, value=h)
style_header(ws)
r = 2
for s in C["stages"]:
    ws.cell(row=r, column=1, value=s["order"]).alignment = CENTER
    ws.cell(row=r, column=2, value=s["title"]).font = Font(bold=True)
    ws.cell(row=r, column=3, value=s["duration"])
    ws.cell(row=r, column=4, value="◆" if s["key"] else "").alignment = CENTER
    ws.cell(row=r, column=5, value=s["goal"]).alignment = WRAP
    ws.cell(row=r, column=6, value=s.get("note") or "").alignment = WRAP
    mods = "\n".join(f"{s['order']}.{m['order']} {m['title']}" for m in s["modules"])
    ws.cell(row=r, column=7, value=mods).alignment = WRAP
    ws.row_dimensions[r].height = max(48, 14 * len(s["modules"]))
    r += 1
autosize(ws, [6, 12, 16, 8, 42, 40, 40])
add_table(ws, "Stages")

# ============================================================
# 3. 资源明细（核心表）
# ============================================================
ws = wb.create_sheet("资源明细")
hdr = ["资源ID", "来源", "仓库", "定位", "标签", "类型", "所属", "模块", "URL"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=1, column=i, value=h)
style_header(ws)
r = 2
for s in C["stages"]:
    for m in s["modules"]:
        for rr in m["resources"]:
            res = RES[rr["resourceId"]]
            src = SRC[res["sourceId"]]
            vals = [
                res["id"], src["abbr"], src["repo"], src["roleLabel"], rr["label"], res["type"],
                f"{s['order']}. {s['title']}", m["title"], res["url"],
            ]
            for c, v in enumerate(vals, start=1):
                cell = ws.cell(row=r, column=c, value=v)
                cell.border = BORDER
                if c == 9:
                    cell.font = Font(color="0563C1", underline="single")
                    cell.hyperlink = res["url"]
            ws.cell(row=r, column=1).fill = PatternFill("solid", fgColor=SOURCE_TINT.get(res["sourceId"], "FFFFFF"))
            r += 1
for x in C["crossCutting"]:
    for it in x["items"]:
        res = RES[it["resourceId"]]
        src = SRC[res["sourceId"]]
        vals = [
            res["id"], src["abbr"], src["repo"], src["roleLabel"], it["label"], res["type"],
            f"横向 {x['mark']}", x["title"], res["url"],
        ]
        for c, v in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = BORDER
            if c == 9:
                cell.font = Font(color="0563C1", underline="single")
                cell.hyperlink = res["url"]
        ws.cell(row=r, column=1).fill = PatternFill("solid", fgColor=SOURCE_TINT.get(res["sourceId"], "FFFFFF"))
        r += 1
autosize(ws, [10, 8, 34, 16, 26, 12, 20, 26, 80])
add_table(ws, "Resources")
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:I{ws.max_row}"

# ============================================================
# 3.5 教学内容（核心表）
# ============================================================
ws = wb.create_sheet("教学内容")
hdr = ["关卡", "模块ID", "模块", "核心结论", "正文要点", "具体例子", "常见误区"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=1, column=i, value=h)
style_header(ws)
r = 2
for s_ in C["stages"]:
    for m in s_["modules"]:
        c = CONTENT.get(m["id"])
        if not c:
            continue
        body = "\n\n".join(c.get("body", []))
        vals = [
            f'{s_["order"]}. {s_["title"]}', m["id"], m["title"],
            c.get("core", ""), body, c.get("example", ""), c.get("pitfall", ""),
        ]
        for col, v in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=col, value=v)
            cell.border = BORDER
            cell.alignment = WRAP
        ws.row_dimensions[r].height = 88
        r += 1
autosize(ws, [14, 12, 22, 42, 62, 42, 32])
add_table(ws, "Content")
ws.freeze_panes = "A2"

# ============================================================
# 4. 横向专题
# ============================================================
ws = wb.create_sheet("横向专题")
hdr = ["编号", "专题", "序号", "标签", "来源", "URL"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=1, column=i, value=h)
style_header(ws)
r = 2
for x in C["crossCutting"]:
    for j, it in enumerate(x["items"], start=1):
        res = RES[it["resourceId"]]
        src = SRC[res["sourceId"]]
        vals = [x["mark"], x["title"], j, it["label"], src["abbr"], res["url"]]
        for c, v in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = BORDER
            if c == 6:
                cell.font = Font(color="0563C1", underline="single")
                cell.hyperlink = res["url"]
        r += 1
autosize(ws, [8, 28, 6, 30, 8, 80])
add_table(ws, "CrossCutting")

# ============================================================
# 5. 推荐路线
# ============================================================
ws = wb.create_sheet("推荐路线")
hdr = ["路线", "副标题", "适用人群", "阶段", "内容", "产出"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=1, column=i, value=h)
style_header(ws)
r = 2
for rt in C["routes"]:
    first = True
    for w in rt["weeks"]:
        vals = [
            rt["title"] if first else "",
            rt["subtitle"] if first else "",
            (rt.get("audience") or "") if first else "",
            w["label"], w["content"], w.get("output") or "",
        ]
        for c, v in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = BORDER
            cell.alignment = WRAP
        r += 1
        first = False
    if rt.get("caution"):
        ws.cell(row=r, column=5, value="⚠ " + rt["caution"]).font = Font(color="B45309", size=9)
        ws.merge_cells(start_row=r, start_column=5, end_row=r, end_column=6)
        r += 1
autosize(ws, [14, 20, 24, 26, 40, 30])
add_table(ws, "Routes")

# ============================================================
# 6. 来源
# ============================================================
ws = wb.create_sheet("来源")
hdr = ["标记", "名称", "仓库", "规模", "更新", "协议", "定位", "说明", "站点"]
for i, h in enumerate(hdr, start=1):
    ws.cell(row=1, column=i, value=h)
style_header(ws)
r = 2
for s in C["sources"]:
    vals = [s["abbr"], s["name"], s["repo"], s["size"], s["updated"], s["license"],
            s["roleLabel"], s["summary"], s.get("site") or ""]
    for c, v in enumerate(vals, start=1):
        cell = ws.cell(row=r, column=c, value=v)
        cell.border = BORDER
        cell.alignment = WRAP
    ws.cell(row=r, column=1).fill = PatternFill("solid", fgColor=SOURCE_TINT.get(s["id"], "FFFFFF"))
    if s.get("site"):
        ws.cell(row=r, column=9).hyperlink = s["site"]
        ws.cell(row=r, column=9).font = Font(color="0563C1", underline="single")
    ws.row_dimensions[r].height = 34
    r += 1
autosize(ws, [8, 14, 34, 22, 12, 18, 18, 44, 34])
add_table(ws, "Sources")

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)
print(f"✅ 已生成 {OUT.relative_to(ROOT)}")
print(f"   {len(wb.sheetnames)} 个工作表: {', '.join(wb.sheetnames)}")
print(f"   {OUT.stat().st_size} 字节 · {C['meta']['stats']['resources']} 条资源")
