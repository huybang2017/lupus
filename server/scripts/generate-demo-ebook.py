from __future__ import annotations

import shutil
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A5
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


ROOT = Path(__file__).resolve().parents[2]
OUTPUT_PDF = ROOT / "output" / "pdf" / "the-great-gatsby-demo.pdf"
PRIVATE_DIR = ROOT / "server" / "private" / "ebooks"
PRIVATE_PDF = PRIVATE_DIR / "the-great-gatsby-demo.pdf"
PRIVATE_EPUB = PRIVATE_DIR / "the-great-gatsby-demo.epub"

NAVY = HexColor("#0D2330")
INK = HexColor("#14262E")
GOLD = HexColor("#C99A3D")
PALE_GOLD = HexColor("#E8D4A4")
CREAM = HexColor("#F4EFE4")
GREEN = HexColor("#24524A")
MUTED = HexColor("#6D706C")


def register_fonts() -> None:
    regular = Path("C:/Windows/Fonts/arial.ttf")
    bold = Path("C:/Windows/Fonts/arialbd.ttf")
    if regular.exists() and bold.exists():
        pdfmetrics.registerFont(TTFont("DemoSans", str(regular)))
        pdfmetrics.registerFont(TTFont("DemoSans-Bold", str(bold)))
    else:
        pdfmetrics.registerFont(TTFont("DemoSans", "DejaVuSans.ttf"))
        pdfmetrics.registerFont(TTFont("DemoSans-Bold", "DejaVuSans-Bold.ttf"))


def draw_deco_frame(c: canvas.Canvas, inset: float = 10 * mm) -> None:
    width, height = A5
    c.setStrokeColor(GOLD)
    c.setLineWidth(0.8)
    c.rect(inset, inset, width - 2 * inset, height - 2 * inset)
    c.setLineWidth(0.25)
    c.rect(inset + 2.2 * mm, inset + 2.2 * mm, width - 2 * (inset + 2.2 * mm), height - 2 * (inset + 2.2 * mm))
    for x, y, sx, sy in [
        (inset, inset, 1, 1),
        (width - inset, inset, -1, 1),
        (inset, height - inset, 1, -1),
        (width - inset, height - inset, -1, -1),
    ]:
        c.line(x, y, x + sx * 12 * mm, y)
        c.line(x, y, x, y + sy * 12 * mm)
        c.line(x + sx * 2.5 * mm, y + sy * 2.5 * mm, x + sx * 10 * mm, y + sy * 10 * mm)


def draw_header(c: canvas.Canvas, section: str, page_no: int) -> None:
    width, height = A5
    c.setFillColor(CREAM)
    c.rect(0, 0, width, height, fill=1, stroke=0)
    c.setFillColor(NAVY)
    c.rect(0, height - 18 * mm, width, 18 * mm, fill=1, stroke=0)
    c.setFillColor(GOLD)
    c.rect(0, height - 18.8 * mm, width, 0.8 * mm, fill=1, stroke=0)
    c.setFont("DemoSans-Bold", 8)
    c.setFillColor(PALE_GOLD)
    c.drawString(14 * mm, height - 11.5 * mm, "THE GREAT GATSBY · BẢN DEMO")
    c.setFont("DemoSans", 7)
    c.drawRightString(width - 14 * mm, height - 11.5 * mm, section.upper())
    c.setFillColor(MUTED)
    c.setFont("DemoSans", 7)
    c.drawCentredString(width / 2, 8 * mm, str(page_no))


def paragraph(c: canvas.Canvas, text: str, x: float, y: float, w: float, style: ParagraphStyle) -> float:
    p = Paragraph(text, style)
    _, h = p.wrap(w, 240 * mm)
    p.drawOn(c, x, y - h)
    return y - h


def create_pdf() -> None:
    OUTPUT_PDF.parent.mkdir(parents=True, exist_ok=True)
    PRIVATE_DIR.mkdir(parents=True, exist_ok=True)
    register_fonts()
    c = canvas.Canvas(str(OUTPUT_PDF), pagesize=A5, pageCompression=1)
    c.setTitle("The Great Gatsby — Bản e-book demo")
    c.setAuthor("F. Scott Fitzgerald · Demo biên soạn cho Lupus Books")
    c.setSubject("Tệp minh họa nghiệp vụ bán sách điện tử")
    width, height = A5

    # Cover — an original Art Deco composition, not a reproduction of a published cover.
    c.setFillColor(NAVY)
    c.rect(0, 0, width, height, fill=1, stroke=0)
    draw_deco_frame(c, 9 * mm)
    c.setFillColor(GOLD)
    c.saveState()
    c.translate(width / 2, height * 0.66)
    for radius in (30, 23, 16):
        c.circle(0, 0, radius, fill=0, stroke=1)
    c.setLineWidth(0.7)
    for dx in (-42, -30, -18, 18, 30, 42):
        c.line(0, -2, dx, 38)
        c.line(0, 2, dx, -38)
    c.restoreState()
    c.setFont("DemoSans", 8)
    c.setFillColor(PALE_GOLD)
    c.drawCentredString(width / 2, height - 31 * mm, "LUPUS BOOKS · DIGITAL EDITION")
    c.setFillColor(CREAM)
    c.setFont("DemoSans-Bold", 24)
    c.drawCentredString(width / 2, height * 0.46, "THE GREAT")
    c.drawCentredString(width / 2, height * 0.46 - 10 * mm, "GATSBY")
    c.setFillColor(GOLD)
    c.setFont("DemoSans", 11)
    c.drawCentredString(width / 2, height * 0.46 - 23 * mm, "F. SCOTT FITZGERALD")
    c.setFillColor(GREEN)
    c.roundRect(width / 2 - 38 * mm, 30 * mm, 76 * mm, 14 * mm, 2 * mm, fill=1, stroke=0)
    c.setFillColor(CREAM)
    c.setFont("DemoSans-Bold", 8)
    c.drawCentredString(width / 2, 38 * mm, "BẢN DEMO · KHÔNG PHẢI TOÀN VĂN")
    c.setFont("DemoSans", 7)
    c.drawCentredString(width / 2, 33.5 * mm, "PDF + EPUB · dùng thử nghiệp vụ cửa hàng")
    c.showPage()

    body = ParagraphStyle("body", fontName="DemoSans", fontSize=9, leading=14, textColor=INK, alignment=TA_JUSTIFY)
    body_left = ParagraphStyle("body-left", parent=body, alignment=TA_LEFT)
    h1 = ParagraphStyle("h1", fontName="DemoSans-Bold", fontSize=19, leading=23, textColor=NAVY, spaceAfter=10)
    eyebrow = ParagraphStyle("eyebrow", fontName="DemoSans-Bold", fontSize=8, leading=11, textColor=GREEN)
    quote = ParagraphStyle("quote", fontName="DemoSans", fontSize=11, leading=17, textColor=GREEN, leftIndent=7 * mm, rightIndent=7 * mm)

    draw_header(c, "Thông tin ấn bản", 2)
    y = height - 33 * mm
    y = paragraph(c, "MỘT TỆP MINH HỌA CÓ CHỦ ĐÍCH", 14 * mm, y, width - 28 * mm, eyebrow) - 4 * mm
    y = paragraph(c, "Về bản e-book demo", 14 * mm, y, width - 28 * mm, h1) - 2 * mm
    notice = (
        "<b>Đây không phải bản toàn văn của The Great Gatsby.</b> Tệp này được tạo riêng để thử nghiệm "
        "quy trình bán sách điện tử: thanh toán, cấp quyền sở hữu, tải PDF/EPUB và gửi đường dẫn qua email. "
        "Nội dung tiếng Việt bên trong là phần giới thiệu và đoạn văn mẫu nguyên bản do hệ thống biên soạn."
    )
    y = paragraph(c, notice, 14 * mm, y, width - 28 * mm, body) - 8 * mm
    c.setFillColor(NAVY)
    c.roundRect(14 * mm, y - 43 * mm, width - 28 * mm, 42 * mm, 2 * mm, fill=1, stroke=0)
    c.setFillColor(PALE_GOLD)
    c.setFont("DemoSans-Bold", 8)
    c.drawString(21 * mm, y - 10 * mm, "THÔNG TIN THƯ MỤC")
    c.setFillColor(CREAM)
    c.setFont("DemoSans", 8)
    rows = [
        "Tác phẩm: The Great Gatsby",
        "Tác giả: F. Scott Fitzgerald",
        "Định dạng demo: PDF, EPUB 3",
        "Ngôn ngữ nội dung mẫu: Tiếng Việt",
        "Nhà bán lẻ demo: Lupus Books",
    ]
    for idx, row in enumerate(rows):
        c.drawString(21 * mm, y - (17 + idx * 5) * mm, row)
    c.showPage()

    draw_header(c, "Giới thiệu", 3)
    y = height - 33 * mm
    y = paragraph(c, "ÁNH ĐÈN BÊN KIA VỊNH", 14 * mm, y, width - 28 * mm, eyebrow) - 4 * mm
    y = paragraph(c, "Một giấc mơ khoác áo hào nhoáng", 14 * mm, y, width - 28 * mm, h1) - 3 * mm
    synopsis = (
        "The Great Gatsby đưa người đọc đến vùng Long Island trong thập niên 1920, nơi những bữa tiệc rực rỡ "
        "che giấu các khoảng trống khó gọi tên. Qua lời kể của Nick Carraway, hình bóng Jay Gatsby hiện ra như "
        "một người đàn ông đã biến hy vọng thành cả một thế giới — rồi cố giữ thế giới ấy đứng yên trước thời gian."
        "<br/><br/>"
        "Tác phẩm thường được nhớ đến bởi không khí Jazz Age, nhưng sức nặng của nó nằm ở câu hỏi gần gũi hơn: "
        "ta sẵn sàng đánh đổi bao nhiêu cho một quá khứ lý tưởng? Ánh sáng xanh ở cuối bến tàu vì thế vừa là một "
        "điểm đến, vừa là khoảng cách không bao giờ biến mất."
    )
    y = paragraph(c, synopsis, 14 * mm, y, width - 28 * mm, body) - 10 * mm
    c.setStrokeColor(GOLD)
    c.setLineWidth(1.2)
    c.line(24 * mm, y, width - 24 * mm, y)
    y -= 8 * mm
    paragraph(c, "“Không phải mọi ánh đèn trong đêm đều chỉ đường; có ánh đèn nhắc ta về điều mình vẫn đang đuổi theo.”", 14 * mm, y, width - 28 * mm, quote)
    c.showPage()

    draw_header(c, "Đoạn đọc thử", 4)
    y = height - 33 * mm
    y = paragraph(c, "NỘI DUNG MẪU NGUYÊN BẢN", 14 * mm, y, width - 28 * mm, eyebrow) - 4 * mm
    y = paragraph(c, "Đêm bên vịnh", 14 * mm, y, width - 28 * mm, h1) - 2 * mm
    sample = (
        "Đêm ấy, mặt nước giữ lại những dải sáng dài từ các ngôi nhà bên bờ. Âm nhạc đã ngừng từ lâu, nhưng khu vườn "
        "vẫn còn mùi cỏ ướt và cam vừa bóc. Một chiếc ly rỗng nằm nghiêng trên bậc đá, phản chiếu vầng trăng thành một "
        "mảnh bạc nhỏ.<br/><br/>"
        "Ở cuối cầu tàu, người đàn ông đứng im. Bộ vest sẫm khiến ông gần như tan vào bóng tối, chỉ còn bàn tay đặt trên "
        "lan can là rõ ràng. Phía đối diện, một chấm xanh mỏng manh chớp qua màn sương. Ông không bước tới; khoảng cách "
        "trước mặt không đo bằng mặt nước.<br/><br/>"
        "Tôi nghĩ đến những căn phòng vừa đầy tiếng cười. Khi cửa đóng, sự im lặng trở lại nhanh đến mức người ta có thể "
        "ngờ rằng bữa tiệc chưa từng xảy ra. Nhưng ông vẫn ở đó, chăm chú như thể chỉ cần nhìn đủ lâu, quá khứ sẽ tìm "
        "được đường quay về."
    )
    paragraph(c, sample, 14 * mm, y, width - 28 * mm, body)
    c.showPage()

    draw_header(c, "Hướng dẫn sử dụng", 5)
    y = height - 33 * mm
    y = paragraph(c, "QUYỀN SỞ HỮU SỐ", 14 * mm, y, width - 28 * mm, eyebrow) - 4 * mm
    y = paragraph(c, "Sách luôn ở trong thư viện của bạn", 14 * mm, y, width - 28 * mm, h1) - 2 * mm
    instructions = (
        "Sau khi thanh toán được xác nhận, hệ thống thêm sách vào mục <b>Thư viện của tôi</b> trong tài khoản mua hàng. "
        "Bạn có thể tải lại PDF hoặc EPUB tại đó. Email xác nhận chỉ chứa đường dẫn về thư viện, không đính kèm file lớn."
        "<br/><br/>"
        "Đường dẫn tải được bảo vệ: máy chủ kiểm tra tài khoản và quyền sở hữu trước khi gửi file, đồng thời lưu nhật ký "
        "tải để hỗ trợ khách hàng. Nếu đơn hàng được hoàn tiền toàn bộ hoặc bị hủy, quyền truy cập có thể bị thu hồi theo chính sách cửa hàng."
    )
    y = paragraph(c, instructions, 14 * mm, y, width - 28 * mm, body_left) - 10 * mm
    c.setFillColor(GREEN)
    c.roundRect(14 * mm, y - 31 * mm, width - 28 * mm, 31 * mm, 2 * mm, fill=1, stroke=0)
    c.setFillColor(CREAM)
    c.setFont("DemoSans-Bold", 10)
    c.drawString(21 * mm, y - 10 * mm, "ĐỊNH DẠNG CÓ SẴN")
    c.setFont("DemoSans", 9)
    c.drawString(21 * mm, y - 18 * mm, "PDF · đọc trên trình duyệt và thiết bị phổ thông")
    c.drawString(21 * mm, y - 24 * mm, "EPUB · tối ưu cho ứng dụng đọc sách")
    c.showPage()
    c.save()
    shutil.copy2(OUTPUT_PDF, PRIVATE_PDF)


def xhtml(title: str, body: str) -> str:
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="vi" lang="vi">
<head><meta charset="UTF-8"/><title>{escape(title)}</title><link rel="stylesheet" type="text/css" href="styles.css"/></head>
<body>{body}</body></html>'''


def create_epub() -> None:
    title = "The Great Gatsby — Bản demo"
    cover_svg = '''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800" viewBox="0 0 1200 1800">
<rect width="1200" height="1800" fill="#0D2330"/><rect x="75" y="75" width="1050" height="1650" fill="none" stroke="#C99A3D" stroke-width="8"/>
<circle cx="600" cy="570" r="190" fill="none" stroke="#C99A3D" stroke-width="8"/><circle cx="600" cy="570" r="125" fill="none" stroke="#C99A3D" stroke-width="5"/>
<text x="600" y="950" text-anchor="middle" fill="#F4EFE4" font-family="Georgia" font-size="120" font-weight="bold">THE GREAT</text>
<text x="600" y="1090" text-anchor="middle" fill="#F4EFE4" font-family="Georgia" font-size="120" font-weight="bold">GATSBY</text>
<text x="600" y="1210" text-anchor="middle" fill="#C99A3D" font-family="Arial" font-size="48">F. SCOTT FITZGERALD</text>
<rect x="250" y="1420" width="700" height="120" rx="20" fill="#24524A"/><text x="600" y="1495" text-anchor="middle" fill="#F4EFE4" font-family="Arial" font-size="38" font-weight="bold">BẢN DEMO · KHÔNG PHẢI TOÀN VĂN</text>
</svg>'''
    styles = '''body{font-family:Georgia,serif;line-height:1.65;color:#14262e;margin:8%;background:#f4efe4}h1,h2{color:#0d2330}h1{font-size:2em}p{text-align:justify}.eyebrow{color:#24524a;font-family:Arial,sans-serif;font-weight:bold;letter-spacing:.1em}.notice{border-left:.35em solid #c99a3d;padding:1em;background:#fff}.formats{background:#24524a;color:#fff;padding:1.2em}a{color:#24524a}'''
    intro = xhtml(title, '''<p class="eyebrow">LUPUS BOOKS · DIGITAL EDITION</p><h1>The Great Gatsby</h1><h2>F. Scott Fitzgerald</h2><div class="notice"><strong>Bản demo — không phải toàn văn.</strong> Tệp này dùng để thử nghiệm quy trình thanh toán, cấp quyền và tải sách điện tử. Nội dung tiếng Việt là phần giới thiệu và đoạn mẫu nguyên bản do hệ thống biên soạn.</div>''')
    overview = xhtml("Giới thiệu", '''<p class="eyebrow">ÁNH ĐÈN BÊN KIA VỊNH</p><h1>Một giấc mơ khoác áo hào nhoáng</h1><p><em>The Great Gatsby</em> đưa người đọc đến vùng Long Island trong thập niên 1920, nơi những bữa tiệc rực rỡ che giấu các khoảng trống khó gọi tên. Qua lời kể của Nick Carraway, hình bóng Jay Gatsby hiện ra như một người đàn ông đã biến hy vọng thành cả một thế giới — rồi cố giữ thế giới ấy đứng yên trước thời gian.</p><p>Tác phẩm thường được nhớ đến bởi không khí Jazz Age, nhưng sức nặng của nó nằm ở câu hỏi gần gũi hơn: ta sẵn sàng đánh đổi bao nhiêu cho một quá khứ lý tưởng?</p>''')
    sample = xhtml("Đoạn đọc thử", '''<p class="eyebrow">NỘI DUNG MẪU NGUYÊN BẢN</p><h1>Đêm bên vịnh</h1><p>Đêm ấy, mặt nước giữ lại những dải sáng dài từ các ngôi nhà bên bờ. Âm nhạc đã ngừng từ lâu, nhưng khu vườn vẫn còn mùi cỏ ướt và cam vừa bóc.</p><p>Ở cuối cầu tàu, người đàn ông đứng im. Phía đối diện, một chấm xanh mỏng manh chớp qua màn sương. Ông không bước tới; khoảng cách trước mặt không đo bằng mặt nước.</p><p>Tôi nghĩ đến những căn phòng vừa đầy tiếng cười. Khi cửa đóng, sự im lặng trở lại nhanh đến mức người ta có thể ngờ rằng bữa tiệc chưa từng xảy ra. Nhưng ông vẫn ở đó, chăm chú như thể chỉ cần nhìn đủ lâu, quá khứ sẽ tìm được đường quay về.</p>''')
    usage = xhtml("Hướng dẫn", '''<p class="eyebrow">QUYỀN SỞ HỮU SỐ</p><h1>Sách luôn ở trong thư viện của bạn</h1><p>Sau khi thanh toán được xác nhận, hệ thống thêm sách vào mục <strong>Thư viện của tôi</strong>. Email chỉ chứa đường dẫn an toàn về thư viện, không đính kèm file lớn.</p><div class="formats"><strong>Định dạng có sẵn</strong><br/>PDF · đọc trên trình duyệt và thiết bị phổ thông<br/>EPUB · tối ưu cho ứng dụng đọc sách</div>''')
    nav = xhtml("Mục lục", '''<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><h1>Mục lục</h1><ol><li><a href="intro.xhtml">Thông tin ấn bản</a></li><li><a href="overview.xhtml">Giới thiệu</a></li><li><a href="sample.xhtml">Đoạn đọc thử</a></li><li><a href="usage.xhtml">Hướng dẫn sử dụng</a></li></ol></nav>''')
    opf = f'''<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="vi">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:lupus:gatsby-demo</dc:identifier><dc:title>{title}</dc:title><dc:creator>F. Scott Fitzgerald</dc:creator><dc:language>vi</dc:language><dc:publisher>Lupus Books Demo</dc:publisher><meta property="dcterms:modified">2026-11-07T00:00:00Z</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/><item id="intro" href="intro.xhtml" media-type="application/xhtml+xml"/><item id="overview" href="overview.xhtml" media-type="application/xhtml+xml"/><item id="sample" href="sample.xhtml" media-type="application/xhtml+xml"/><item id="usage" href="usage.xhtml" media-type="application/xhtml+xml"/><item id="css" href="styles.css" media-type="text/css"/></manifest>
<spine><itemref idref="intro"/><itemref idref="overview"/><itemref idref="sample"/><itemref idref="usage"/></spine></package>'''
    container = '''<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'''
    with zipfile.ZipFile(PRIVATE_EPUB, "w") as archive:
        archive.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        archive.writestr("META-INF/container.xml", container)
        archive.writestr("OEBPS/content.opf", opf)
        archive.writestr("OEBPS/nav.xhtml", nav)
        archive.writestr("OEBPS/cover.svg", cover_svg)
        archive.writestr("OEBPS/styles.css", styles)
        archive.writestr("OEBPS/intro.xhtml", intro)
        archive.writestr("OEBPS/overview.xhtml", overview)
        archive.writestr("OEBPS/sample.xhtml", sample)
        archive.writestr("OEBPS/usage.xhtml", usage)


if __name__ == "__main__":
    create_pdf()
    create_epub()
    print(OUTPUT_PDF)
    print(PRIVATE_EPUB)
