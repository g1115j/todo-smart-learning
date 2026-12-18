# -*- coding: utf-8 -*-
"""为《课程设计-个人报告》生成带真实页码的静态目录。

流程：
1. 用本机 Word 打开文档，读取每个一级标题所在页码；
2. 用 python-docx 把原“目录域占位段”替换为 19 条带前导点与右对齐页码的目录条目；
3. 用 Word 导出 PDF，按 PDF 实际页面复核页码；不一致则用新页码重建（最多 3 轮）。
"""
import os
import sys
import tempfile

import docx
from docx.enum.text import WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
import pymupdf
import win32com.client as win32

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_docx import TEMPLATE_TOC_TITLES  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCX = os.path.join(BASE, 'deliverables', '课程设计-个人报告（宫竣涵）.docx')
TMP_PDF = os.path.join(tempfile.gettempdir(), '_verify_toc.pdf')
TITLES = TEMPLATE_TOC_TITLES


def norm(s):
    return ''.join(s.split())


def word_open():
    word = win32.DispatchEx('Word.Application')
    word.Visible = False
    word.DisplayAlerts = 0
    return word


def export_pdf():
    if os.path.exists(TMP_PDF):
        os.remove(TMP_PDF)
    word = word_open()
    try:
        doc = word.Documents.Open(DOCX, ReadOnly=True)
        doc.ExportAsFixedFormat(TMP_PDF, 17)
        doc.Close(False)
    finally:
        word.Quit()


def heading_pages_from_pdf():
    pdf = pymupdf.open(TMP_PDF)
    pages = {}
    for pno in range(pdf.page_count):
        d = pdf[pno].get_text('dict')
        for b in d.get('blocks', []):
            for line in b.get('lines', []):
                spans = line.get('spans', [])
                if not spans:
                    continue
                max_size = max(s['size'] for s in spans)
                text = ''.join(s['text'] for s in spans).strip()
                if max_size >= 15.5 and text:
                    pages.setdefault(norm(text), pno + 1)
    pdf.close()
    return pages


def rebuild(pages):
    d = docx.Document(DOCX)
    paras = d.paragraphs
    idx_title = next(i for i, p in enumerate(paras) if p.text.strip() == '目  录')
    idx_field = None
    for i in range(idx_title + 1, len(paras)):
        if 'fldChar' in paras[i]._p.xml and 'TOC' in paras[i]._p.xml:
            idx_field = i
            break
    if idx_field is None:
        # 已是静态目录：原地更新 19 条目录的页码
        for k, t in enumerate(TITLES):
            page = pages.get(norm(t))
            if page is None:
                raise RuntimeError('未找到标题页码: ' + t)
            p = paras[idx_title + 1 + k]
            if not norm(p.text).startswith(norm(t)):
                raise RuntimeError('静态目录条目与预期不符: ' + repr(p.text))
            runs = p.runs
            if not runs:
                p.add_run('%s\t%s' % (t, page))
            else:
                runs[0].text = '%s\t%s' % (t, page)
                for r in runs[1:]:
                    r._element.getparent().remove(r._element)
        d.save(DOCX)
        return
    anchor = paras[idx_field]
    for t in TITLES:
        page = pages.get(norm(t))
        if page is None:
            raise RuntimeError('未找到标题页码: ' + t)
        np = anchor.insert_paragraph_before()
        pf = np.paragraph_format
        pf.space_before = Pt(0)
        pf.space_after = Pt(4)
        pf.line_spacing = 1.5
        pf.left_indent = Cm(0.25)
        pf.tab_stops.add_tab_stop(Cm(14.4), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
        r = np.add_run('%s\t%s' % (t, page))
        r.font.size = Pt(12)
        r.bold = False
        r.font.color.rgb = RGBColor(0, 0, 0)
        r.font.name = 'Times New Roman'
        r._element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), '宋体')
    el = anchor._p
    el.getparent().remove(el)
    d.save(DOCX)


def main():
    # 首轮直接从当前文档导出 PDF，按标题字号定位页码
    export_pdf()
    pages = heading_pages_from_pdf()
    print('PDF 识别一级标题页码 %d 条' % len(pages))

    for round_no in range(1, 4):
        rebuild(pages)
        export_pdf()
        actual = heading_pages_from_pdf()
        mismatch = []
        for t in TITLES:
            want = pages.get(norm(t))
            got = actual.get(norm(t))
            if want is None or want != got:
                mismatch.append((t, want, got))
        print('round %d: PDF 复核不一致 %d 条' % (round_no, len(mismatch)))
        if not mismatch:
            print('目录页码与 PDF 实际页码一致：')
            for t in TITLES:
                print('  %-32s %s' % (t, actual.get(norm(t))))
            break
        for m in mismatch:
            print('   ', m)
        pages = actual
    else:
        raise SystemExit('3 轮后仍不一致，请手工检查')
    print('DONE')


if __name__ == '__main__':
    main()
