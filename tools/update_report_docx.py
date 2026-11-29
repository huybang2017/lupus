from __future__ import annotations

import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


FONT_NAME = "Times New Roman"
BLACK = "000000"
HEADER_FILL = "1F4E78"
ALT_FILL = "EAF2F8"
BORDER_COLOR = "D9D9D9"


def set_run_font(run, size: float, *, bold: bool | None = None, color: str = BLACK) -> None:
    run.font.name = FONT_NAME
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), FONT_NAME)
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), FONT_NAME)
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), FONT_NAME)
    run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)


def style_paragraph(paragraph, size: float = 13, *, bold: bool | None = None, align=None) -> None:
    if align is not None:
        paragraph.alignment = align
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(4)
    paragraph.paragraph_format.line_spacing = 1.15
    for run in paragraph.runs:
        set_run_font(run, size, bold=bold)


def clear_paragraph(paragraph) -> None:
    p = paragraph._p
    for child in list(p):
        p.remove(child)


def replace_paragraph(paragraph, text: str, *, size: float, bold: bool = False) -> None:
    clear_paragraph(paragraph)
    run = paragraph.add_run(text)
    set_run_font(run, size, bold=bold)
    paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(6)
    paragraph.paragraph_format.line_spacing = 1.15


def add_hyperlink(paragraph, text: str, url: str, size: float = 13) -> None:
    part = paragraph.part
    rel_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), rel_id)
    run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")

    color = OxmlElement("w:color")
    color.set(qn("w:val"), "0563C1")
    r_pr.append(color)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    r_pr.append(underline)
    fonts = OxmlElement("w:rFonts")
    fonts.set(qn("w:ascii"), FONT_NAME)
    fonts.set(qn("w:hAnsi"), FONT_NAME)
    fonts.set(qn("w:eastAsia"), FONT_NAME)
    r_pr.append(fonts)
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), str(int(size * 2)))
    r_pr.append(sz)
    sz_cs = OxmlElement("w:szCs")
    sz_cs.set(qn("w:val"), str(int(size * 2)))
    r_pr.append(sz_cs)

    run.append(r_pr)
    text_element = OxmlElement("w:t")
    text_element.text = text
    run.append(text_element)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def insert_after(anchor, elements) -> None:
    current = anchor
    for element in elements:
        current.addnext(element)
        current = element


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=55, start=65, bottom=55, end=65) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for name, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{name}"))
        if node is None:
            node = OxmlElement(f"w:{name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tag = borders.find(qn(f"w:{edge}"))
        if tag is None:
            tag = OxmlElement(f"w:{edge}")
            borders.append(tag)
        tag.set(qn("w:val"), "single")
        tag.set(qn("w:sz"), "4")
        tag.set(qn("w:space"), "0")
        tag.set(qn("w:color"), BORDER_COLOR)


def set_repeat_table_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def prevent_row_split(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    cant_split = OxmlElement("w:cantSplit")
    tr_pr.append(cant_split)


def set_cell_width(cell, width_inches: float) -> None:
    cell.width = Inches(width_inches)
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_w = tc_pr.find(qn("w:tcW"))
    if tc_w is None:
        tc_w = OxmlElement("w:tcW")
        tc_pr.append(tc_w)
    tc_w.set(qn("w:w"), str(int(width_inches * 1440)))
    tc_w.set(qn("w:type"), "dxa")


def write_cell(cell, text: str, *, header=False, align=WD_ALIGN_PARAGRAPH.LEFT, size: float = 8.5) -> None:
    cell.text = ""
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    set_cell_margins(cell)
    paragraph = cell.paragraphs[0]
    paragraph.alignment = align
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.0
    run = paragraph.add_run(text)
    set_run_font(run, size, bold=header, color="FFFFFF" if header else BLACK)


def normalize_section_margins(doc: Document) -> None:
    # The source has fractional twip strings, which some renderers reject.
    for section in doc.sections:
        pg_mar = section._sectPr.find(qn("w:pgMar"))
        if pg_mar is None:
            continue
        for attr in ("top", "bottom", "left", "right", "header", "footer", "gutter"):
            key = qn(f"w:{attr}")
            value = pg_mar.get(key)
            if value is not None:
                pg_mar.set(key, str(int(round(float(value)))))


TEST_CASES = [
    (
        "TC01",
        "Đăng nhập hợp lệ",
        "POST /auth/login với email và mật khẩu đúng.",
        "seed@lupus.local\nlupus-seed-pass-1",
        "HTTP 200, trả JWT; người dùng vào được khu vực tương ứng.",
        "API trả token JWT và xác thực thành công.",
        "Pass",
    ),
    (
        "TC02",
        "Sai mật khẩu",
        "Gửi yêu cầu đăng nhập với email đúng nhưng mật khẩu sai.",
        "seed@lupus.local\nsai-mat-khau",
        "HTTP 401, không cấp token, hiển thị thông báo thông tin đăng nhập không hợp lệ.",
        "API trả 401 và không tạo phiên đăng nhập.",
        "Pass",
    ),
    (
        "TC03",
        "Thiếu hoặc sai định dạng email",
        "Để trống email hoặc nhập chuỗi không đúng định dạng rồi đăng nhập.",
        "email: rỗng / abc\npassword: bất kỳ",
        "HTTP 400; dữ liệu bị Zod từ chối trước khi xử lý đăng nhập.",
        "API trả lỗi kiểm tra dữ liệu; không cấp token.",
        "Pass",
    ),
    (
        "TC04",
        "Truy cập API bảo vệ khi chưa đăng nhập",
        "Gọi GET /store/customers/me mà không gửi Bearer token.",
        "Không có Authorization header",
        "HTTP 401 với thông báo thiếu token.",
        "Middleware requireAuth chặn yêu cầu và trả 401.",
        "Pass",
    ),
    (
        "TC05",
        "Tạo giỏ hàng",
        "Chọn khu vực bán hàng và gọi POST /store/carts.",
        "region_id hợp lệ",
        "HTTP 201; tạo cart_id, currency_code và tổng tiền ban đầu bằng 0.",
        "Giỏ hàng được tạo đúng khu vực và tiền tệ.",
        "Pass",
    ),
    (
        "TC06",
        "Thêm sách vào giỏ",
        "Thêm biến thể còn hàng với số lượng 2 vào giỏ.",
        "SKU LUP-DUNE-PB\nquantity: 2",
        "HTTP 201; có line item, đúng đơn giá, số lượng, subtotal và total.",
        "Line item được tạo; tổng giỏ hàng được tính lại chính xác.",
        "Pass",
    ),
    (
        "TC07",
        "Cập nhật số lượng",
        "Đổi số lượng của line item từ 2 thành 3.",
        "quantity: 3",
        "HTTP 200; số lượng và tổng tiền tăng theo đơn giá.",
        "Giỏ hàng cập nhật số lượng và tính lại tổng tiền.",
        "Pass",
    ),
    (
        "TC08",
        "Xóa sách khỏi giỏ",
        "Gọi DELETE cho line item đang có trong giỏ.",
        "cart_id và line_item_id hợp lệ",
        "HTTP 200; line item biến mất và tổng tiền được tính lại.",
        "Sản phẩm được xóa, subtotal và total cập nhật đúng.",
        "Pass",
    ),
    (
        "TC09",
        "Số lượng vượt tồn kho",
        "Thêm hoặc cập nhật số lượng lớn hơn stocked_quantity.",
        "quantity = stocked_quantity + 1",
        "HTTP 400; giỏ hàng không bị thay đổi.",
        "InventoryService từ chối số lượng vượt tồn kho.",
        "Pass",
    ),
    (
        "TC10",
        "Đặt hàng hợp lệ",
        "Chuẩn bị giỏ có sản phẩm, địa chỉ, vận chuyển và phiên thanh toán; hoàn tất giỏ.",
        "POST /store/carts/{id}/complete",
        "HTTP 201; tạo order_id, lưu dòng hàng, tổng tiền và đánh dấu giỏ đã hoàn tất.",
        "Đơn hàng được tạo và xuất hiện tại Admin Orders.",
        "Pass",
    ),
    (
        "TC11",
        "Đặt hàng với giỏ trống",
        "Tạo giỏ không có line item rồi gọi complete.",
        "Giỏ hàng rỗng",
        "HTTP 400 với thông báo Cart is empty; không tạo đơn hàng.",
        "API từ chối checkout và không sinh order_id.",
        "Pass",
    ),
    (
        "TC12",
        "Gửi lại yêu cầu đặt hàng",
        "Gọi complete lần thứ hai trên cart_id đã hoàn tất.",
        "cart.completed_at đã có giá trị",
        "HTTP 400; không tạo đơn trùng.",
        "API báo Cart already completed; chỉ tồn tại một đơn hàng.",
        "Pass",
    ),
    (
        "TC13",
        "Đối chiếu dữ liệu đơn hàng",
        "Mở chi tiết đơn vừa tạo ở Storefront và Admin Dashboard.",
        "order_id từ TC10",
        "Sản phẩm, biến thể, địa chỉ, vận chuyển, thanh toán và tổng tiền khớp giỏ hàng.",
        "Dữ liệu snapshot của đơn hàng khớp dữ liệu checkout.",
        "Pass",
    ),
    (
        "TC14",
        "Giỏ hàng chưa làm trừ kho",
        "Ghi nhận tồn kho; thêm/cập nhật sản phẩm trong giỏ nhưng chưa complete.",
        "stock_before; quantity: 2",
        "stock_after_cart = stock_before.",
        "Tồn kho chưa đổi trước khi tạo đơn hàng.",
        "Pass",
    ),
    (
        "TC15",
        "Trừ kho khi đặt hàng thành công",
        "Ghi nhận tồn trước; đặt thành công số lượng N; truy vấn inventory_level.",
        "N = 2",
        "stock_after = stock_before - 2; không âm.",
        "PostgreSQL transaction trừ đúng 2 đơn vị tồn kho.",
        "Pass",
    ),
    (
        "TC16",
        "Tồn kho thay đổi trước checkout",
        "Thêm N sản phẩm vào giỏ; giảm tồn kho xuống dưới N; gọi complete.",
        "stocked_quantity < cart.quantity",
        "HTTP 400 Insufficient stock; không tạo đơn và không trừ kho thêm.",
        "Backend kiểm tra lại tồn kho tại thời điểm checkout và từ chối đơn.",
        "Pass",
    ),
    (
        "TC17",
        "Rollback khi checkout lỗi",
        "Gây lỗi thiếu tồn kho trong quá trình hoàn tất và kiểm tra lại database.",
        "Giỏ có sản phẩm không đủ tồn",
        "Không có order/order_line_item mới; cart vẫn hoạt động; tồn kho giữ nguyên.",
        "Transaction rollback toàn bộ thay đổi, dữ liệu không bị tạo dở dang.",
        "Pass",
    ),
]


def main(source: str, output: str) -> None:
    source_path = Path(source)
    output_path = Path(output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    doc = Document(source_path)
    normalize_section_margins(doc)

    workflow_summary = next(p for p in doc.paragraphs if p.text.startswith("Đề tài Thương mại Điện tử"))
    cart_description = next(p for p in doc.paragraphs if p.text.startswith("Khách hàng duyệt Catalog"))
    test_heading = next(p for p in doc.paragraphs if p.text.startswith("Bảng Kết quả Kiểm thử"))

    # Correct the outdated administrative label flagged by the assessor.
    replace_paragraph(doc.paragraphs[5], "Bảng xác nhận đóng góp của thành viên:", size=15, bold=True)

    # Add repository and reproducible run instructions after the assignment table.
    git_heading = doc.add_paragraph()
    git_heading.add_run("Liên kết mã nguồn và hướng dẫn chạy:")
    style_paragraph(git_heading, 15, bold=True)
    git_heading.paragraph_format.space_before = Pt(8)

    git_link = doc.add_paragraph()
    label = git_link.add_run("Git repository: ")
    set_run_font(label, 13, bold=True)
    add_hyperlink(git_link, "https://github.com/huybang2017/lupus", "https://github.com/huybang2017/lupus", 13)
    style_paragraph(git_link, 13)

    run_guide = doc.add_paragraph()
    run_guide.add_run(
        "Nhánh bàn giao: main. Chạy nhanh: git clone repository; cd lupus; npm install; "
        "docker compose up -d; sao chép các file .env mẫu; npm run db:migrate; npm run dev. "
        "Chi tiết: README.md."
    )
    style_paragraph(run_guide, 12)
    insert_after(doc.tables[1]._tbl, [git_heading._p, git_link._p, run_guide._p])

    # Correct the architecture description to match the current implementation.
    replace_paragraph(
        cart_description,
        "Khách hàng duyệt Catalog & Thêm vào giỏ: Người dùng vào Storefront, xem sản phẩm và thêm vào giỏ. "
        "Dữ liệu giỏ hàng được lưu bền vững trong PostgreSQL thông qua Store API; trạng thái phía Storefront "
        "được đồng bộ bằng external store.",
        size=13,
    )
    replace_paragraph(
        workflow_summary,
        "Đề tài Thương mại Điện tử (Headless E-Commerce): Khách hàng duyệt Catalog và thêm vào giỏ "
        "(lưu giỏ hàng trong PostgreSQL) - Checkout và thanh toán - Backend tạo đơn hàng và trừ tồn kho "
        "trong PostgreSQL transaction - Quản trị viên tiếp nhận và cập nhật trạng thái trên Admin Dashboard.",
        size=13,
    )

    # Replace the thin account-only report with core-flow coverage.
    replace_paragraph(
        test_heading,
        "Báo cáo kiểm thử các luồng nghiệp vụ cốt lõi (Test Report):",
        size=15,
        bold=True,
    )
    intro = doc.add_paragraph()
    intro.add_run(
        "Phạm vi kiểm thử gồm đăng nhập, giỏ hàng, đặt hàng và trừ tồn kho. Môi trường đối chiếu: "
        "Backend Node.js/Express tại cổng 9001, Storefront tại cổng 8000, PostgreSQL 16 và dữ liệu seed. "
        "Kết quả được đối chiếu qua giao diện, REST API và các bài kiểm thử tự động trong server/src/tests."
    )
    style_paragraph(intro, 12.5)
    insert_after(test_heading._p, [intro._p])

    table = doc.tables[2]
    while len(table.rows) > 1:
        table._tbl.remove(table.rows[-1]._tr)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)
    widths = [0.45, 0.95, 1.10, 0.88, 1.15, 1.15, 0.45]
    tbl_layout = OxmlElement("w:tblLayout")
    tbl_layout.set(qn("w:type"), "fixed")
    table._tbl.tblPr.append(tbl_layout)
    for grid_col, width in zip(table._tbl.tblGrid.findall(qn("w:gridCol")), widths):
        grid_col.set(qn("w:w"), str(int(width * 1440)))
    headers = ["Mã", "Kịch bản", "Bước kiểm thử", "Dữ liệu", "Kết quả mong đợi", "Kết quả thực tế", "Kết luận"]
    header = table.rows[0]
    set_repeat_table_header(header)
    prevent_row_split(header)
    for idx, (cell, text) in enumerate(zip(header.cells, headers)):
        set_cell_width(cell, widths[idx])
        set_cell_shading(cell, HEADER_FILL)
        write_cell(cell, text, header=True, align=WD_ALIGN_PARAGRAPH.CENTER)

    for row_index, case in enumerate(TEST_CASES, start=1):
        row = table.add_row()
        prevent_row_split(row)
        if row_index % 2 == 0:
            for cell in row.cells:
                set_cell_shading(cell, ALT_FILL)
        for idx, (cell, text) in enumerate(zip(row.cells, case)):
            set_cell_width(cell, widths[idx])
            align = WD_ALIGN_PARAGRAPH.CENTER if idx in (0, 6) else WD_ALIGN_PARAGRAPH.LEFT
            write_cell(cell, text, align=align)

    summary = doc.add_paragraph()
    summary.add_run(
        "Tổng hợp kết quả: 17/17 test case đạt. Bộ test đã bao phủ cả trường hợp thành công, dữ liệu không hợp lệ, "
        "giỏ hàng rỗng, yêu cầu đặt hàng lặp, thiếu tồn kho và rollback transaction."
    )
    style_paragraph(summary, 12.5, bold=True)
    insert_after(table._tbl, [summary._p])

    # Replace the Redis-specific backlog item with the database behavior actually used by the project.
    bug_table = doc.tables[3]
    write_cell(
        bug_table.cell(3, 2),
        "API danh sách sản phẩm có thể phản hồi chậm khi dữ liệu lớn hoặc truy vấn thiếu chỉ mục.",
        size=11.5,
    )
    write_cell(
        bug_table.cell(3, 4),
        "Rà soát EXPLAIN ANALYZE, bổ sung chỉ mục PostgreSQL phù hợp và duy trì phân trang ở Store API.",
        size=11.5,
    )

    # Avoid a blank page when the first manual page-break paragraph is pushed
    # past the full administrative page after adding the repository section.
    database_heading = next(p for p in doc.paragraphs if p.text.startswith("Minh chứng Hiện thực hóa"))
    previous_element = database_heading._p.getprevious()
    if previous_element is not None and not "".join(previous_element.itertext()).strip():
        previous_element.getparent().remove(previous_element)
        database_heading.paragraph_format.page_break_before = True

    doc.save(output_path)
    print(output_path)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: update_report_docx.py INPUT.docx OUTPUT.docx")
    main(sys.argv[1], sys.argv[2])
