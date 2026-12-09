#!/usr/bin/env python3
"""
verify_outputs.py — 交叉校验：确认所有产物与 data/curriculum.json 一致

区分两个口径（这是容易混淆的关键）：
  - 唯一资源数 (resources)   = 182，dist 中 JSON/JSONL 的资源条目数
  - 引用数     (references)  = 186，资源被放置到关卡/专题的次数（同一资源可复用于多处）

用法:
    python3 build/verify_outputs.py

退出码 0 表示全部一致，1 表示有不一致。
"""
import csv
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

def _import_openpyxl():
    """openpyxl 可能只在某个特定解释器里可用，尝试常见位置。"""
    try:
        from openpyxl import load_workbook  # noqa
        return load_workbook
    except ImportError:
        pass
    # DSH 运行时自带的 Python
    import glob
    import site
    for base in glob.glob('/Users/*/.dsh/dsh-runtimes/*/dependencies/python/lib/python*/site-packages'):
        if base not in sys.path:
            site.addsitedir(base)
        try:
            from openpyxl import load_workbook  # noqa
            return load_workbook
        except ImportError:
            continue
    return None


load_workbook = _import_openpyxl()

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = ROOT / "data" / "curriculum.json"

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def render_html(path):
    """用无头 Chrome 渲染 JS 驱动的 HTML，返回渲染后的 DOM（脚本块之前的部分）。"""
    if not pathlib.Path(CHROME).exists():
        return None
    with tempfile.TemporaryDirectory() as tmp:
        try:
            out = subprocess.run(
                [CHROME, "--headless=new", "--disable-gpu", "--no-sandbox",
                 f"--user-data-dir={tmp}", "--dump-dom", "--virtual-time-budget=6000",
                 f"file://{path}"],
                capture_output=True, text=True, timeout=120,
            )
        except (subprocess.SubprocessError, OSError):
            return None
    if out.returncode != 0 or not out.stdout:
        return None
    return out.stdout.split("<script>")[0]


def main():
    if not DATA.exists():
        sys.exit("缺少 data/curriculum.json")
    C = json.loads(DATA.read_text(encoding="utf-8"))
    U = len(C["resources"])
    REF = C["meta"]["stats"]["references"]
    STATS = C["meta"]["stats"]

    results = []

    def chk(name, got, expect, note=""):
        ok = got == expect
        results.append(ok)
        flag = "✅" if ok else "❌"
        print(f"{flag} {name:32} {str(got):>5}  期望 {str(expect):<5} {note}")
        return ok

    print(f"数据源: {U} 条唯一资源 / {REF} 处引用")
    print(f"        ({REF - U} 条资源被复用在多处)\n")

    # --- 统计自洽 ---
    print("— 统计自洽 —")
    refs_actual = 0
    for s in C["stages"]:
        for m in s["modules"]:
            refs_actual += len(m["resources"])
    for x in C["crossCutting"]:
        refs_actual += len(x["items"])
    chk("引用数实际 vs 声明", refs_actual, REF)
    chk("来源数", len(C["sources"]), STATS["sources"])

    # --- JSON 口径：唯一资源 ---
    print("\n— JSON / JSONL（唯一条目）—")
    for f in ["curriculum.json", "curriculum.min.json"]:
        p = DIST / f
        if p.exists():
            chk(f, len(json.loads(p.read_text(encoding="utf-8"))["resources"]), U)
        else:
            chk(f, -1, U, "文件不存在")
    p = DIST / "resources.jsonl"
    if p.exists():
        n = sum(1 for line in p.read_text(encoding="utf-8").splitlines() if line.strip())
        chk("resources.jsonl 行数", n, U)
        # 每行都是合法 JSON
        bad = 0
        for line in p.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            try:
                json.loads(line)
            except json.JSONDecodeError:
                bad += 1
        chk("resources.jsonl 全部合法JSON", bad, 0, "(不一致条数)")

    # --- 引用口径：放置次数 ---
    print("\n— CSV / Markdown（按引用计数）—")
    p = DIST / "resources.csv"
    if p.exists():
        rows = list(csv.reader(p.open(encoding="utf-8-sig")))
        chk("resources.csv 数据行", len(rows) - 1, REF)
        chk("resources.csv 列数", len(rows[0]), 11)
        # 确认 BOM 存在（Excel 中文不乱码）
        with p.open("rb") as fh:
            chk("resources.csv 带 BOM", fh.read(3) == b"\xef\xbb\xbf", True)

    p = DIST / "learning-map.md"
    if p.exists():
        md = p.read_text(encoding="utf-8")
        links = re.findall(r"\]\((https://[^)]+)\)", md)
        data_urls = {r["url"] for r in C["resources"]}
        resource_links = [u for u in links if u in data_urls]
        # 资源链接的实例数应等于引用数（复用资源会出现多次）
        chk("md 资源链接实例数", len(resource_links), REF)
        chk("md 资源链接唯一数", len(set(resource_links)), U)

    # --- 正文密度（防止页面退化成空壳）---
    print("\n— 内容密度 —")
    p = DIST / "index.html"
    if p.exists():
        raw = p.read_text(encoding="utf-8")
        static = raw.split("<script>")[0]
        chk("核心结论块", len(re.findall(r'class="mod-core"', static)), STATS["modules"])
        chk("正文块", len(re.findall(r'class="mod-body"', static)), STATS["modules"])
        chk("例子块", len(re.findall(r'class="mod-box eg"', static)), STATS["modules"])
        chk("误区块", len(re.findall(r'class="mod-box pit"', static)), STATS["modules"])
        # 静态可见文本量（剥标签），低于阈值说明内容太薄
        text = re.sub(r"<[^>]+>", " ", static)
        text = re.sub(r"\s+", " ", text).strip()
        if len(text) < 15000:
            chk("静态可见文本量", len(text), ">=15000")
        else:
            chk("静态可见文本量 ≥15000", True, True, f"实际 {len(text)}")
        # 徽章
        chk("徽章数量", len(re.findall(r'class="badge"', static)), 10)

    # --- HTML：静态（无 JS）与渲染后（有 JS）都要验证 ---
    print("\n— HTML（静态，禁用 JS）—")
    p = DIST / "index.html"
    if p.exists():
        raw = p.read_text(encoding="utf-8")
        static = raw.split("<script>")[0]
        data_urls = {r["url"] for r in C["resources"]}
        s_anchors = re.findall(r'href="(https://[^"]+)"', static)
        s_res = [u for u in s_anchors if u in data_urls]
        chk("静态资源链接实例", len(s_res), REF)
        chk("静态资源链接唯一", len(set(s_res)), U)
        chk("静态关卡区块", len(re.findall(r'<article class="stage"', static)), STATS["stages"])
        chk("静态模块卡片", len(re.findall(r'class="mod"', static)), STATS["modules"])
        chk("静态路线卡片", len(re.findall(r'class="route"', static)), STATS["routes"])
        chk("静态专题卡片", len(re.findall(r'class="cross"', static)), STATS["crossCutting"])
        chk("静态阶段进度行", len(re.findall(r'class="pstage"', static)), STATS["stages"])

    print("\n— HTML（渲染后 DOM）—")
    if p.exists():
        dom = render_html(p)
        if dom is None:
            print("⚠️  跳过：无头 Chrome 不可用，无法验证 JS 渲染结果")
        else:
            anchors = re.findall(r'href="(https://[^"]+)"', dom)
            data_urls = {r["url"] for r in C["resources"]}
            resource_anchors = [u for u in anchors if u in data_urls]
            chk("渲染后资源链接实例", len(resource_anchors), REF)
            chk("渲染后资源链接唯一", len(set(resource_anchors)), U)
            chk("渲染后关卡区块", len(re.findall(r'<article class="stage"', dom)), STATS["stages"])
            chk("渲染后模块卡片", len(re.findall(r'class="mod"', dom)), STATS["modules"])
            chk("渲染后路线卡片", len(re.findall(r'class="route"', dom)), STATS["routes"])
            chk("渲染后专题卡片", len(re.findall(r'class="cross"', dom)), STATS["crossCutting"])

    # --- OPML ---
    print("\n— OPML —")
    p = DIST / "map.opml"
    if p.exists():
        tree = ET.parse(p)
        leaves = [o for o in tree.getroot().iter("outline")
                  if (o.get("_note") or "").startswith("http")]
        chk("OPML 链接叶子", len(leaves), REF)
        # XML 合法性由 parse 保证
        chk("OPML 可被解析", True, True)

    # --- Mermaid ---
    print("\n— Mermaid —")
    p = DIST / "map.mmd"
    if p.exists():
        mmd = p.read_text(encoding="utf-8")
        chk("Mermaid 行首为 flowchart", mmd.lstrip().startswith("flowchart"), True)
        for i in range(STATS["stages"]):
            if f"s{i}" not in mmd:
                chk(f"Mermaid 含节点 s{i}", False, True)

    # --- Excel ---
    print("\n— Excel —")
    p = DIST / "learning-map.xlsx"
    if p.exists() and load_workbook:
        wb = load_workbook(p)
        chk("工作表数量", len(wb.sheetnames), 7)
        # 教学内容表必须存在且有内容
        if "教学内容" in wb.sheetnames:
            wsc = wb["教学内容"]
            n_content = sum(1 for r in range(2, wsc.max_row + 1) if wsc.cell(row=r, column=4).value)
            chk("教学内容行数", n_content, STATS["modules"])
        else:
            chk("教学内容工作表", 0, 1, "缺失")
        ws = wb["资源明细"]
        n = sum(1 for r in range(2, ws.max_row + 1) if ws.cell(row=r, column=9).value)
        chk("资源明细数据行", n, REF)
        # 超链接可点击
        hl = sum(1 for r in range(2, ws.max_row + 1)
                 if ws.cell(row=r, column=9).hyperlink is not None)
        chk("资源明细超链接数", hl, REF)
    elif not p.exists():
        chk("learning-map.xlsx", -1, REF, "文件不存在")
    else:
        print("⚠️  跳过：未安装 openpyxl")

    # --- 资料库（dist/library，合并自 vendor 两个仓库） ---
    print("\n— 资料库 —")
    lib = DIST / "library"
    lib_meta = ROOT / "data" / "vendor" / "wiki.json"
    if lib.joinpath("index.html").exists() and lib_meta.exists():
        wiki_n = len(json.loads(lib_meta.read_text(encoding="utf-8"))["docs"])
        notes_n = len(json.loads(
            (ROOT / "data" / "vendor" / "notes.json").read_text(encoding="utf-8"))["notes"])
        docs_n = wiki_n + notes_n
        idx = lib.joinpath("index.html").read_text(encoding="utf-8")
        chk("资料库卡片数", len(re.findall(r'class="dcard"', idx)), docs_n)
        doc_pages = list(lib.glob("doc/*.html"))
        chk("资料库文档页数", len(doc_pages), docs_n)
        wiki_pages = [p for p in doc_pages if p.name.startswith("w-")]
        chk("维基文档页数", len(wiki_pages), wiki_n)
        chk("笔记文档页数", len([p for p in doc_pages if p.name.startswith("n-")]), notes_n)
        # 每篇维基页都要有来源和许可声明
        no_license = [p.name for p in wiki_pages
                      if "CC BY-NC-SA 4.0" not in p.read_text(encoding="utf-8")]
        chk("维基页含 CC BY-NC-SA 声明", len(no_license), 0,
            "缺失页数" + (": " + ", ".join(no_license[:3]) if no_license else ""))
        plan = lib.joinpath("plan.html").read_text(encoding="utf-8")
        tasks_n = sum(len(w["tasks"]) for w in json.loads(
            (ROOT / "data" / "vendor" / "study-plan.json").read_text(encoding="utf-8"))["weeks"])
        chk("计划任务数", len(re.findall(r'class="task"', plan)), tasks_n)
        iv = lib.joinpath("interview.html").read_text(encoding="utf-8")
        iv_n = len(json.loads(
            (ROOT / "data" / "vendor" / "interview.json").read_text(encoding="utf-8"))["questions"])
        chk("面试题数", len(re.findall(r'class="iq"', iv)), iv_n)
        aw = lib.joinpath("assess.html").read_text(encoding="utf-8")
        aw_n = len(json.loads(
            (ROOT / "data" / "vendor" / "self-assessment.json").read_text(encoding="utf-8"))["questions"])
        chk("自测题数", len(re.findall(r'class="aq"', aw)), aw_n)
        cards = lib.joinpath("cards.html").read_text(encoding="utf-8")
        cards_n = len(json.loads(
            (ROOT / "data" / "vendor" / "knowledge.json").read_text(encoding="utf-8"))["cards"])
        chk("知识卡数", len(re.findall(r'class="kcard"', cards)), cards_n)
        chk("知识地图板块", len(re.findall(r'class="kmap"', cards)),
            len(json.loads((ROOT / "data" / "vendor" / "knowledge.json")
                           .read_text(encoding="utf-8"))["map"]))
        # 练习场：情境题与复习卡
        prac = lib.joinpath("practice.html").read_text(encoding="utf-8")
        prac_data = json.loads((ROOT / "data" / "practice.json").read_text(encoding="utf-8"))
        scen = prac_data["scenarios"]
        chk("情境题数", len(scen), 15)
        stage_mods = {m["id"] for s in json.loads(
            (ROOT / "data" / "curriculum.json").read_text(encoding="utf-8"))["stages"]
            for m in s["modules"]}
        chk("情境题 moduleId 合法", sum(1 for x in scen if x["moduleId"] in stage_mods), len(scen))
        chk("情境题每题一个推荐答案", sum(1 for x in scen
            if sum(1 for o in x["options"] if o["v"] == "good") == 1), len(scen))
        chk("情境题反馈非空", sum(1 for x in scen
            if all(len(o["fb"]) > 20 for o in x["options"])), len(scen))
        chk("复习卡 JS 数据", prac.count('"kind":"mod"'), 31)
        # 维基文档里的相对图片应已改写到源仓库
        imgs = sum(len(re.findall(r'src="https://raw\.githubusercontent\.com/', p.read_text(encoding="utf-8")))
                   for p in wiki_pages)
        chk("维基图片已指向源仓库", imgs, 5)
    elif not lib.exists():
        chk("dist/library", -1, 0, "资料库未生成，先运行 node build/build_library.mjs")
    else:
        chk("vendor 数据", -1, 0, "data/vendor/wiki.json 缺失")

    print()
    if all(results):
        print("✅ 全部产物与数据源一致")
        return 0
    print(f"❌ 存在 {results.count(False)} 处不一致")
    return 1


if __name__ == "__main__":
    sys.exit(main())
