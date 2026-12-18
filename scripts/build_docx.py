# -*- coding: utf-8 -*-
"""将 docs/ 下的 Markdown 文档转换为 .docx，并按《【模板】课程设计-个人报告.docx》的目录
生成 19 份独立文档与 1 份整合报告。

统一要求：所有文字为黑色；表格为普通黑色线条表格（Table Grid + 显式黑色边框）。
"""
import io
import os
import re
import sys

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'deliverables')
BLACK = RGBColor(0, 0, 0)

# (章节号, 模板目录中的章节标题, md 源文件, 独立 docx 文件名)
CHAPTERS = [
    ('01', '团队成员与角色分工表', 'docs/03-团队角色与分工表.md', '01-团队成员与角色分工表.docx'),
    ('02', '项目立项文档', 'docs/00-项目立项文档（草案）.md', '02-项目立项文档.docx'),
    ('03', '项目招标书', 'docs/startup/03-项目招标书.md', '03-项目招标书.docx'),
    ('04', '项目投标书', 'docs/startup/04-项目投标书.md', '04-项目投标书.docx'),
    ('05', '软件开发（委托）合同', 'docs/startup/02-软件开发委托合同.md', '05-软件开发（委托）合同.docx'),
    ('06', '项目章程', 'docs/startup/01-项目章程.md', '06-项目章程.docx'),
    ('07', '干系人登记表', 'docs/plan/06-干系人登记表.md', '07-干系人登记表.docx'),
    ('08', '需求规格说明书', 'docs/02-需求规格说明书.md', '08-需求规格说明书.docx'),
    ('09', '项目范围说明书', 'docs/01-项目范围说明书.md', '09-项目范围说明书.docx'),
    ('10', 'WBS任务工作表', 'docs/plan/07-WBS任务工作表.md', '10-WBS任务工作表.docx'),
    ('11', '成本计划说明书—方法1', 'docs/plan/08-成本计划说明书-方法1.md', '11-成本计划说明书—方法1.docx'),
    ('12', '成本计划说明书—方法2', 'docs/plan/09-成本计划说明书-方法2.md', '12-成本计划说明书—方法2.docx'),
    ('13', '进度计划书说明书', 'docs/plan/05-项目进度计划.md', '13-进度计划书说明书.docx'),
    ('14', '质量计划说明书', 'docs/plan/10-质量计划说明书.md', '14-质量计划说明书.docx'),
    ('15', '配置管理计划', 'docs/plan/11-配置管理计划.md', '15-配置管理计划.docx'),
    ('16', '风险管理计划', 'docs/plan/12-风险管理计划.md', '16-风险管理计划.docx'),
    ('17', '项目集成计划', 'docs/plan/13-项目集成计划.md', '17-项目集成计划.docx'),
    ('18', '项目数据采集与分析方案', 'docs/plan/14-项目数据采集与分析方案.md', '18-项目数据采集与分析方案.docx'),
    ('19', '核心计划执行控制方案', 'docs/plan/15-核心计划执行控制方案.md', '19-核心计划执行控制方案.docx'),
]

TEMPLATE_TOC_TITLES = [
    '1. 团队成员与角色分工表', '2. 项目立项文档', '3. 项目招标书', '4. 项目投标书',
    '5. 软件开发（委托）合同', '6. 项目章程', '7. 干系人登记表', '8. 需求规格说明书',
    '9. 项目范围说明书', '10. WBS任务工作表', '11. 成本计划说明书—方法1',
    '12. 成本计划说明书—方法2', '13. 进度计划书说明书', '14. 质量计划说明书',
    '15. 配置管理计划', '16. 风险管理计划', '17. 项目集成计划',
    '18. 项目数据采集与分析方案', '19. 核心计划执行控制方案',
]


# ---------------------------------------------------------------- 基础样式

def set_run_font(run, size=10.5, bold=False, mono=False, cn='宋体'):
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = BLACK
    run.font.name = 'Consolas' if mono else 'Times New Roman'
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), 'Consolas' if mono else cn)


def add_runs(par, text, size=10.5, bold=False, cn='宋体', force_bold=False):
    """解析 **加粗** 与 `行内代码`，全部使用黑色字体。"""
    parts = re.split(r'(\*\*.+?\*\*|`[^`]+`)', text)
    for part in parts:
        if not part:
            continue
        b = bold or force_bold
        mono = False
        if len(part) > 4 and part.startswith('**') and part.endswith('**'):
            part = part[2:-2]
            b = True
        elif len(part) > 2 and part.startswith('`') and part.endswith('`'):
            part = part[1:-1]
            mono = True
        r = par.add_run(part)
        set_run_font(r, size=size, bold=b, mono=mono, cn=cn)


def configure_styles(doc):
    st = doc.styles['Normal']
    st.font.name = 'Times New Roman'
    st.font.size = Pt(10.5)
    st.font.color.rgb = BLACK
    st.element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), '宋体')
    st.paragraph_format.space_after = Pt(4)
    st.paragraph_format.line_spacing = 1.25

    sizes = {1: 16, 2: 14, 3: 12, 4: 10.5}
    for lvl in (1, 2, 3, 4):
        try:
            h = doc.styles['Heading %d' % lvl]
        except KeyError:
            continue
        h.font.name = 'Times New Roman'
        h.font.size = Pt(sizes[lvl])
        h.font.bold = True
        h.font.color.rgb = BLACK
        h.element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), '黑体')
        h.paragraph_format.space_before = Pt(10 if lvl > 1 else 14)
        h.paragraph_format.space_after = Pt(5)


def setup_section(section):
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.left_margin = Cm(3.17)
    section.right_margin = Cm(3.17)
    section.top_margin = Cm(2.54)
    section.bottom_margin = Cm(2.54)


def add_page_number(section):
    p = section.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    set_run_font(run, size=9)
    f1 = OxmlElement('w:fldChar'); f1.set(qn('w:fldCharType'), 'begin')
    it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve'); it.text = 'PAGE'
    f2 = OxmlElement('w:fldChar'); f2.set(qn('w:fldCharType'), 'end')
    run._r.append(f1); run._r.append(it); run._r.append(f2)


def heading(doc, text, level):
    p = doc.add_heading('', level=level)
    r = p.add_run(text.replace('**', ''))
    set_run_font(r, size={1: 16, 2: 14, 3: 12, 4: 10.5}[level], bold=True, cn='黑体')
    return p


def set_table_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr
    borders = OxmlElement('w:tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        el = OxmlElement('w:' + edge)
        el.set(qn('w:val'), 'single')
        el.set(qn('w:sz'), '4')
        el.set(qn('w:space'), '0')
        el.set(qn('w:color'), '000000')
        borders.append(el)
    tblPr.append(borders)


def set_repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    el = OxmlElement('w:tblHeader')
    el.set(qn('w:val'), 'true')
    trPr.append(el)


def add_table(doc, rows):
    ncols = max(len(r) for r in rows)
    size = 7.0 if ncols >= 9 else (8.0 if ncols >= 7 else 9.0)
    t = doc.add_table(rows=len(rows), cols=ncols)
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = True
    set_table_borders(t)
    for i, row in enumerate(rows):
        if i == 0:
            set_repeat_header(t.rows[0])
        for j in range(ncols):
            txt = row[j] if j < len(row) else ''
            cell = t.cell(i, j)
            cell.text = ''
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(1)
            p.paragraph_format.space_after = Pt(1)
            p.paragraph_format.line_spacing = 1.0
            add_runs(p, txt, size=size, bold=(i == 0))
    doc.add_paragraph()
    return t


# ---------------------------------------------------------------- Markdown 解析

def is_sep_row(cells):
    return all(re.match(r'^:?-{2,}:?$', c.strip()) for c in cells if c.strip() != '') and len(cells) > 0


def parse_blocks(text):
    lines = text.replace('\r\n', '\n').split('\n')
    blocks = []
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i]
        stripped = line.strip()
        # 代码块
        if stripped.startswith('```'):
            code = []
            i += 1
            while i < n and not lines[i].strip().startswith('```'):
                code.append(lines[i])
                i += 1
            i += 1
            blocks.append(('code', code))
            continue
        # 表格
        if stripped.startswith('|') and stripped.count('|') >= 2:
            rows = []
            while i < n and lines[i].strip().startswith('|'):
                cells = [c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not is_sep_row(cells):
                    rows.append(cells)
                i += 1
            if rows:
                blocks.append(('table', rows))
            continue
        # 标题
        m = re.match(r'^(#{1,4})\s+(.*)$', stripped)
        if m:
            blocks.append(('h', len(m.group(1)), m.group(2).strip()))
            i += 1
            continue
        # 水平线
        if re.match(r'^-{3,}$', stripped) or re.match(r'^\*{3,}$', stripped):
            i += 1
            continue
        # 引用
        if stripped.startswith('>'):
            q = []
            while i < n and lines[i].strip().startswith('>'):
                q.append(lines[i].strip().lstrip('>').strip())
                i += 1
            blocks.append(('quote', ' '.join(x for x in q if x)))
            continue
        # 列表
        if re.match(r'^(\d+\.|-|\*)\s+', stripped):
            items = []
            while i < n and lines[i].strip() and re.match(r'^(\d+\.|-|\*)\s+', lines[i].strip()):
                items.append(lines[i].strip())
                i += 1
            blocks.append(('list', items))
            continue
        # 空行
        if not stripped:
            i += 1
            continue
        # 普通段落（合并连续非空行）
        buf = [stripped]
        i += 1
        while i < n and lines[i].strip() and not re.match(r'^(#{1,4}\s|\||>|```|\d+\.\s|-{3,})', lines[i].strip()):
            buf.append(lines[i].strip())
            i += 1
        blocks.append(('p', ' '.join(buf)))
    return blocks


def render_blocks(doc, blocks, base_level=1, skip_first_title=True, title=None, title_size=16):
    first = True
    for b in blocks:
        kind = b[0]
        payload = b[1] if len(b) == 2 else (b[1], b[2])
        if kind == 'h':
            lvl, text = payload[0], payload[1]
            if lvl == 1 and first:
                first = False
                if skip_first_title:
                    continue
                p = doc.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p.paragraph_format.space_after = Pt(10)
                r = p.add_run(text)
                set_run_font(r, size=title_size, bold=True, cn='黑体')
                continue
            target = lvl - 1 + base_level if lvl >= 2 else base_level
            heading(doc, text, max(1, min(4, target)))
        elif kind == 'table':
            add_table(doc, payload)
        elif kind == 'code':
            for ln in payload:
                p = doc.add_paragraph()
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.line_spacing = 1.0
                p.paragraph_format.left_indent = Cm(0.4)
                r = p.add_run(ln if ln else ' ')
                set_run_font(r, size=8.5, mono=True)
            doc.add_paragraph()
        elif kind == 'quote':
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.6)
            p.paragraph_format.space_before = Pt(2)
            add_runs(p, payload, size=10)
        elif kind == 'list':
            for item in payload:
                text = re.sub(r'^(-|\*)\s+', '• ', item)
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.74)
                p.paragraph_format.first_line_indent = Cm(-0.37)
                p.paragraph_format.space_after = Pt(2)
                add_runs(p, text, size=10.5)
        elif kind == 'p':
            p = doc.add_paragraph()
            add_runs(p, payload, size=10.5)


# ---------------------------------------------------------------- 文档生成

def new_doc():
    doc = Document()
    setup_section(doc.sections[0])
    configure_styles(doc)
    add_page_number(doc.sections[0])
    return doc


def read_md(rel):
    with io.open(os.path.join(BASE, rel), encoding='utf-8') as f:
        return f.read()


def build_standalone():
    os.makedirs(OUT, exist_ok=True)
    results = []
    for num, title, rel, fname in CHAPTERS:
        doc = new_doc()
        blocks = parse_blocks(read_md(rel))
        render_blocks(doc, blocks, base_level=1, skip_first_title=False, title_size=18)
        doc.save(os.path.join(OUT, fname))
        results.append((fname, len(blocks)))
    return results


def add_cover(doc):
    def line(text, size, bold=True, space_before=0, space_after=0, align=WD_ALIGN_PARAGRAPH.CENTER):
        p = doc.add_paragraph()
        p.alignment = align
        p.paragraph_format.space_before = Pt(space_before)
        p.paragraph_format.space_after = Pt(space_after)
        r = p.add_run(text)
        set_run_font(r, size=size, bold=bold, cn='宋体')
        return p

    line('', 150)
    line('课 程 设 计', 26, space_after=24)
    line('项目名称：TODO 智能学习分析系统', 20, space_after=6)
    line('（个人报告）', 26, space_after=60)
    for label in ('课程名称：      软件项目管理              ',
                  '组    号：                                ',
                  '专业班级：                                ',
                  '学    号：                                ',
                  '姓    名：      宫竣涵                    '):
        line(label, 16, space_after=10, align=WD_ALIGN_PARAGRAPH.LEFT)
    line('', 90)
    line('2026—2027学年  第1学期', 14, space_after=0)


def add_toc(doc):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(12)
    r = p.add_run('目  录')
    set_run_font(r, size=14, bold=True)

    p = doc.add_paragraph()
    run = p.add_run()
    set_run_font(run, size=10.5)
    b = OxmlElement('w:fldChar'); b.set(qn('w:fldCharType'), 'begin'); b.set(qn('w:dirty'), 'true')
    it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve')
    it.text = 'TOC \\o "1-3" \\h \\z \\u'
    sp = OxmlElement('w:fldChar'); sp.set(qn('w:fldCharType'), 'separate')
    t = OxmlElement('w:t')
    t.text = '（目录为自动生成域：在 Word 中右键此处，选择“更新域”→ 更新整个目录）'
    e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), 'end')
    for el in (b, it, sp, t, e):
        run._r.append(el)


def build_report():
    doc = new_doc()
    add_cover(doc)
    doc.add_page_break()
    add_toc(doc)
    doc.add_page_break()

    for idx, (num, title, rel, fname) in enumerate(CHAPTERS):
        en = chr(ord('A') + idx)  # 占位，不使用
        blocks = parse_blocks(read_md(rel))
        # 章标题使用模板目录中的完整标题
        heading(doc, TEMPLATE_TOC_TITLES[idx], 1)
        render_blocks(doc, blocks, base_level=2, skip_first_title=True)
        if idx != len(CHAPTERS) - 1:
            doc.add_page_break()
    out = os.path.join(OUT, '课程设计-个人报告（宫竣涵）.docx')
    doc.save(out)
    return out


def main():
    res = build_standalone()
    for fname, n in res:
        print('OK', fname)
    out = build_report()
    print('REPORT', out)


if __name__ == '__main__':
    main()
