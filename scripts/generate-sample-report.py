from pathlib import Path

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "assets" / "DJ-Insight-Sample-Classroom-Report.pdf"
FONT_DIR = Path(r"C:\Windows\Fonts")

pdfmetrics.registerFont(TTFont("DJSans", str(FONT_DIR / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("DJSansBold", str(FONT_DIR / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("DJMono", str(FONT_DIR / "consola.ttf")))

INK = HexColor("#1E1E1E")
INK_2 = HexColor("#333333")
MUTE = HexColor("#777777")
BLUE = HexColor("#4974DD")
BLUE_DEEP = HexColor("#1A49BD")
PAPER = HexColor("#F9F9F9")
LINE = HexColor("#DFDFDF")
CORAL = HexColor("#E8553D")
GREEN = HexColor("#2F7D55")

WIDTH, HEIGHT = A4
MARGIN = 50


def text(c, x, y, value, size=10, font="DJSans", color=INK, align="left"):
    c.setFillColor(color)
    c.setFont(font, size)
    if align == "right":
        c.drawRightString(x, y, value)
    elif align == "center":
        c.drawCentredString(x, y, value)
    else:
        c.drawString(x, y, value)


def wrap(c, x, y, value, width, size=10, leading=14, font="DJSans", color=INK):
    words = value.split()
    lines = []
    line = ""
    for word in words:
        candidate = f"{line} {word}".strip()
        if c.stringWidth(candidate, font, size) <= width:
            line = candidate
        else:
            if line:
                lines.append(line)
            line = word
    if line:
        lines.append(line)
    for line_value in lines:
        text(c, x, y, line_value, size, font, color)
        y -= leading
    return y


def header(c, page, section):
    c.setFillColor(INK)
    c.rect(0, HEIGHT - 74, WIDTH, 74, fill=1, stroke=0)
    mark = ImageReader(str(ROOT / "public" / "assets" / "logo" / "mark-color-dark-1024.png"))
    c.drawImage(mark, MARGIN, HEIGHT - 58, width=38, height=38, mask="auto")
    text(c, MARGIN + 48, HEIGHT - 40, "DJ INSIGHT", 16, "DJSansBold", white)
    text(c, MARGIN + 48, HEIGHT - 57, "TSUTAEAI  /  SAMPLE CLASSROOM REPORT", 8, "DJMono", HexColor("#BFD0FF"))
    text(c, WIDTH - MARGIN, HEIGHT - 40, section.upper(), 9, "DJMono", white, "right")
    text(c, WIDTH - MARGIN, HEIGHT - 57, f"{page:02d}", 9, "DJMono", HexColor("#BFD0FF"), "right")


def footer(c, page):
    c.setStrokeColor(LINE)
    c.line(MARGIN, 42, WIDTH - MARGIN, 42)
    text(c, MARGIN, 27, "ILLUSTRATIVE SAMPLE DATA  /  GROUP-LEVEL ONLY", 7, "DJMono", MUTE)
    text(c, WIDTH - MARGIN, 27, f"DJ INSIGHT  ·  {page}", 7, "DJMono", MUTE, "right")


def tag(c, x, y, label, fill=BLUE, color=white):
    c.setFillColor(fill)
    c.roundRect(x, y - 17, c.stringWidth(label.upper(), "DJMono", 8) + 22, 22, 11, fill=1, stroke=0)
    text(c, x + 11, y - 10, label.upper(), 8, "DJMono", color)


def card(c, x, y, w, h, title, body=None, accent=BLUE):
    c.setFillColor(white)
    c.setStrokeColor(LINE)
    c.roundRect(x, y - h, w, h, 12, fill=1, stroke=1)
    c.setFillColor(accent)
    c.roundRect(x, y - h, 5, h, 2.5, fill=1, stroke=0)
    text(c, x + 18, y - 27, title, 10, "DJSansBold", INK)
    if body:
        wrap(c, x + 18, y - 47, body, w - 36, 9, 13, "DJSans", INK_2)


def metric(c, x, y, w, value, label, detail, accent=BLUE):
    c.setFillColor(PAPER)
    c.setStrokeColor(LINE)
    c.roundRect(x, y - 82, w, 82, 10, fill=1, stroke=1)
    text(c, x + 14, y - 28, value, 22, "DJSansBold", accent)
    text(c, x + 14, y - 48, label.upper(), 8, "DJMono", MUTE)
    wrap(c, x + 14, y - 63, detail, w - 28, 8, 11, "DJSans", INK_2)


def page_one(c):
    header(c, 1, "Executive summary")
    y = HEIGHT - 115
    tag(c, MARGIN, y, "Illustrative sample data", BLUE_DEEP)
    y -= 46
    text(c, MARGIN, y, "A 45-minute lecture,", 26, "DJSansBold")
    y -= 34
    text(c, MARGIN, y, "made easy to understand.", 26, "DJSansBold")
    y -= 28
    wrap(c, MARGIN, y, "This report shows how TsutaeAI turns a room's visible reactions into a simple coaching summary. It is group-level, consent-based, and designed to help an instructor improve the next session.", WIDTH - 2 * MARGIN, 11, 16, "DJSans", INK_2)

    y -= 88
    gap = 14
    w = (WIDTH - 2 * MARGIN - 2 * gap) / 3
    metric(c, MARGIN, y, w, "64%", "Average engagement", "Illustrative group average across the full lecture.", BLUE)
    metric(c, MARGIN + w + gap, y, w, "2", "Key moments", "A pacing dip and a slide-specific confusion signal.", CORAL)
    metric(c, MARGIN + 2 * (w + gap), y, w, "0", "Hands raised", "No verbal questions at the closing prompt.", GREEN)

    y -= 118
    card(c, MARGIN, y, WIDTH - 2 * MARGIN, 116, "The simple story",
         "The room stayed engaged at the start, lost attention around minute 23, and showed a stronger confusion signal after Slide 7. The clearest next step is to re-explain that slide with a concrete example and add a check-in earlier.", BLUE)

    y -= 142
    text(c, MARGIN, y, "WHAT THIS REPORT ANSWERS", 9, "DJMono", MUTE)
    y -= 26
    questions = [
        ("When did attention change?", "The strongest pacing dip appears at 23:10."),
        ("Where did confusion cluster?", "The Slide 7 moment at 31:40."),
        ("What should the instructor do next?", "Re-explain, check understanding, and adjust pacing."),
    ]
    q_w = (WIDTH - 2 * MARGIN - 28) / 3
    for i, (title, body) in enumerate(questions):
        x = MARGIN + i * (q_w + 14)
        text(c, x, y, f"0{i + 1}", 18, "DJSansBold", BLUE)
        wrap(c, x, y - 24, title, q_w, 9, 12, "DJSansBold", INK)
        wrap(c, x, y - 60, body, q_w, 8, 12, "DJSans", INK_2)

    footer(c, 1)


def page_two(c):
    header(c, 2, "Engagement timeline")
    y = HEIGHT - 112
    text(c, MARGIN, y, "Engagement over the 45-minute lecture", 20, "DJSansBold")
    y -= 24
    wrap(c, MARGIN, y, "The line below is a simple illustration of the room's aggregate engagement. It is not an individual score.", WIDTH - 2 * MARGIN, 10, 14, "DJSans", INK_2)

    chart_x, chart_y, chart_w, chart_h = MARGIN, 455, WIDTH - 2 * MARGIN, 250
    c.setFillColor(PAPER)
    c.setStrokeColor(LINE)
    c.roundRect(chart_x, chart_y, chart_w, chart_h, 14, fill=1, stroke=1)
    left, bottom = chart_x + 44, chart_y + 38
    right, top = chart_x + chart_w - 24, chart_y + chart_h - 30
    c.setStrokeColor(LINE)
    c.setLineWidth(0.7)
    for pct in (0, 25, 50, 75, 100):
        yy = bottom + (top - bottom) * pct / 100
        c.line(left, yy, right, yy)
        text(c, left - 9, yy - 3, str(pct), 7, "DJMono", MUTE, "right")

    values = [84, 76, 48, 41, 44, 64]
    times = [4.5, 14.25, 23.16, 31.66, 41, 45]
    points = []
    for i, value in enumerate(values):
        px = left + (right - left) * times[i] / 45
        py = bottom + (top - bottom) * value / 100
        points.append((px, py))
    c.setStrokeColor(BLUE)
    c.setLineWidth(3)
    p = c.beginPath()
    p.moveTo(*points[0])
    for point in points[1:]:
        p.lineTo(*point)
    c.drawPath(p, stroke=1, fill=0)
    c.setFillColor(BLUE)
    for px, py in points:
        c.circle(px, py, 4, fill=1, stroke=0)

    for minute in (0, 15, 30, 45):
        px = left + (right - left) * minute / 45
        text(c, px, bottom - 18, f"{minute:02d}:00", 7, "DJMono", MUTE, "center")

    markers = [
        (23.16, "23:10", "Attention dip", CORAL),
        (31.66, "31:40", "Slide 7 confusion", CORAL),
        (41, "41:00", "No hands raised", BLUE_DEEP),
    ]
    for minute, label, desc, color in markers:
        px = left + (right - left) * minute / 45
        c.setStrokeColor(color)
        c.setDash(3, 3)
        c.line(px, bottom, px, top)
        c.setDash()
        text(c, px, top + 13, label, 8, "DJMono", color, "center")
        text(c, px, top + 3, desc, 7, "DJSans", INK_2, "center")

    y = 405
    text(c, MARGIN, y, "THREE MOMENTS THAT MATTER", 9, "DJMono", MUTE)
    moments = [
        ("04:30", "Opening & intro", "Engagement starts strong at 84%.", GREEN),
        ("23:10", "Attention dip", "A sustained drop appears in the middle of the lecture.", CORAL),
        ("31:40", "Confusion after Slide 7", "The strongest friction signal follows a dense formula slide.", CORAL),
    ]
    card_y = 340
    card_w = (WIDTH - 2 * MARGIN - 28) / 3
    for i, (time, title, body, accent) in enumerate(moments):
        x = MARGIN + i * (card_w + 14)
        card(c, x, card_y, card_w, 130, f"{time}  ·  {title}", body, accent)

    footer(c, 2)


def page_three(c):
    header(c, 3, "Insights & actions")
    y = HEIGHT - 112
    text(c, MARGIN, y, "What happened, and what to do next", 20, "DJSansBold")
    y -= 24
    wrap(c, MARGIN, y, "Each insight is written in plain language. The goal is to guide a coaching conversation—not to label a learner.", WIDTH - 2 * MARGIN, 10, 14, "DJSans", INK_2)

    y -= 78
    card(c, MARGIN, y, WIDTH - 2 * MARGIN, 132, "01  /  Attention dip at 23:10",
         "The room's aggregate engagement fell from the earlier baseline. This can be a sign that the explanation pace became too fast or that a segment needed a reset.", CORAL)
    y -= 154
    card(c, MARGIN, y, WIDTH - 2 * MARGIN, 132, "02  /  Confusion after Slide 7",
         "The strongest friction signal appears immediately after the dense formula slide. Brow tension and downward gaze drift rise across the room, while no hands are raised at Q&A.", CORAL)

    y -= 160
    text(c, MARGIN, y, "RECOMMENDED NEXT SESSION", 9, "DJMono", MUTE)
    y -= 32
    actions = [
        ("1", "Re-explain Slide 7", "Use a concrete worked example before moving to the next concept."),
        ("2", "Add a check-in at minute 20", "Ask for a quick poll or one-sentence reflection before the pace changes."),
        ("3", "Repeat the closing prompt", "Give learners 30 seconds to think, then ask for a show of hands."),
    ]
    for i, (number, title, body) in enumerate(actions):
        x = MARGIN
        yy = y - i * 86
        c.setFillColor(BLUE)
        c.circle(x + 17, yy - 8, 17, fill=1, stroke=0)
        text(c, x + 17, yy - 12, number, 10, "DJSansBold", white, "center")
        text(c, x + 46, yy - 1, title, 11, "DJSansBold", INK)
        wrap(c, x + 46, yy - 19, body, WIDTH - MARGIN - x - 46, 9, 13, "DJSans", INK_2)

    footer(c, 3)


def page_four(c):
    header(c, 4, "Privacy & next steps")
    y = HEIGHT - 112
    text(c, MARGIN, y, "A clear boundary for responsible use", 20, "DJSansBold")
    y -= 24
    wrap(c, MARGIN, y, "This sample is intentionally framed around group-level coaching—not individual scoring or surveillance.", WIDTH - 2 * MARGIN, 10, 14, "DJSans", INK_2)

    y -= 78
    privacy = [
        ("GROUP-LEVEL", "The report describes room and cohort patterns, never individual grades."),
        ("CONSENT-BASED", "Use is opt-in and transparent to the group before a pilot begins."),
        ("NO SPEECH STORED", "Conversation content and verbatim transcripts are not retained."),
        ("RELATIVE CHANGES", "Signals are compared within the same session instead of fixed cultural stereotypes."),
    ]
    box_w = (WIDTH - 2 * MARGIN - 14) / 2
    box_h = 112
    for i, (label, body) in enumerate(privacy):
        x = MARGIN + (i % 2) * (box_w + 14)
        yy = y - (i // 2) * (box_h + 14)
        card(c, x, yy, box_w, box_h, label, body, BLUE if i < 2 else GREEN)

    y -= 270
    text(c, MARGIN, y, "READY FOR A 7-DAY PILOT?", 9, "DJMono", MUTE)
    y -= 34
    text(c, MARGIN, y, "One class or one site.", 22, "DJSansBold")
    y -= 30
    wrap(c, MARGIN, y, "Start with one recorded class, training cohort, or customer-facing location. Calibrate to the recording setup, run group-level analysis, and receive an actionable report within one week.", WIDTH - 2 * MARGIN, 10, 15, "DJSans", INK_2)

    y -= 92
    c.setFillColor(INK)
    c.roundRect(MARGIN, y - 78, WIDTH - 2 * MARGIN, 78, 12, fill=1, stroke=0)
    text(c, MARGIN + 22, y - 29, "DISCUSS A PILOT", 9, "DJMono", HexColor("#BFD0FF"))
    text(c, MARGIN + 22, y - 51, "dj-insight.jp  /  Power every decision with human insight.", 11, "DJSansBold", white)

    footer(c, 4)


def generate():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(OUTPUT), pagesize=A4)
    c.setTitle("DJ Insight — Sample Classroom Insight Report")
    c.setAuthor("DJ Insight Co., Ltd.")
    c.setSubject("Illustrative sample classroom insight report")
    c.setCreator("DJ Insight website")
    for page in (page_one, page_two, page_three, page_four):
        page(c)
        c.showPage()
    c.save()
    print(f"Generated {OUTPUT} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    generate()
