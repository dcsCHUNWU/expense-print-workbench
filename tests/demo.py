"""Generate fictional test PDFs locally. No real forms, company logos or font files."""
from pathlib import Path
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

out = Path(__file__).resolve().parents[1] / "build" / "demo"
out.mkdir(parents=True, exist_ok=True)
pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))


def sample(key, lines, ticket=False, appendix=False):
    w, h = (560, 320) if ticket else (595, 842)
    sheet = Canvas(str(out / (key + ".pdf")), pagesize=(w, h), invariant=True)
    for block in [lines] + ([["附页", "虚构明细"]] if appendix else []):
        sheet.setFont("STSong-Light", 14)
        for i, line in enumerate(block):
            sheet.drawString(32, h-40-i*30, line)
        sheet.drawString(32, 28, "虚构测试样例 / 无效 / 禁止报销")
        sheet.showPage()
    sheet.save()


sample("01-form", ["费用报销单", "报销人：示例甲", "报销合计：112.00"])
sample("02-proof", ["行程记录", "示例地点甲 到 示例地点乙"])
for i, name in enumerate("ABC"):
    sample(f"0{i+3}-{name}", ["电子发票", f"发票号码：0000000{i+1}",
           "价税合计：34.00", "不含税金额：34.00", "税额：0.00", "税率：免税"],
           ticket=True, appendix=name == "C")
