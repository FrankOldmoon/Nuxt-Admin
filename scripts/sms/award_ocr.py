"""Read a certificate locally. Requires Tesseract eng/chi_sim/chi_tra and Pillow."""
import io
import json
import re
import subprocess
import sys
from pathlib import Path
from collections import Counter
from datetime import date, datetime
from PIL import Image, ImageOps


def read_image(image, language="eng+chi_sim+chi_tra", mode=6):
    data = io.BytesIO()
    image.save(data, format="PNG")
    result = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", language, "--psm", str(mode)],
        input=data.getvalue(), capture_output=True, check=True, timeout=15,
    )
    text = result.stdout.decode("utf8").strip()
    text = re.sub(r"(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])", "", text)
    return text


def labeled(text, label):
    hits = re.findall(r"^[ |]*(?:" + label + r")[ \t]*[:：][ \t]*([^\n|]+)", text, re.I | re.M)
    values = {x.strip() for x in hits if x.strip()}
    return values.pop() if len(values) == 1 else ""


def iso_date(value):
    value = value.strip().strip(".")
    numeric = re.fullmatch(r"(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?", value)
    if numeric:
        try:
            return date(*map(int, numeric.groups())).isoformat()
        except ValueError:
            return ""
    for fmt in ("%B %d, %Y", "%b %d, %Y", "%d %B %Y", "%d %b %Y"):
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            continue
    return ""


CHINESE_NAME = r"[\u3400-\u9fff·]{2,12}"
NAME_LABEL = r"學生中文全名|学生中文全名|中文姓名|[獲获][獎奖][學学]生(?:姓名)?|得[獎奖]者(?:姓名)?|[學学]生姓名|姓名"
RANK = r"(?:[一二三壹贰貳叁參参特]等[奖獎]?|[榮荣][譽誉]提名|[參参][與与])"


def recipient(text):
    name = labeled(text, NAME_LABEL)
    if re.fullmatch(CHINESE_NAME, name):
        return name
    hits = re.findall(r"^(?:[茲兹](?:[證证]明|授予|[頒颁][發发][予給给]?)\s*)?(" +
                      CHINESE_NAME + r")同[學学][：:，,。 ]*$", text, re.M)
    return hits[0] if len(set(hits)) == 1 else ""


def extract(image, table):
    text = read_image(image)
    is_trophy = table == "schoolTrophies"
    award = labeled(text, r"award(?: name)?|ranking|prize|獎項|奖项|名次|[獲获]得名次")
    competition = labeled(text, r"event(?: name)?|competition(?: name)?|活動名稱|活动名称|比[賽赛]名[稱称]")
    name = labeled(text, r"student(?:'s)? (?:full )?name|name of student|(?:full )?english name|(?:award )?recipient|name|英文姓名|學生英文全名|学生英文全名")
    cname = recipient(text)
    if not name:
        # Certificates often put the recipient on the line directly after the dedication.
        match = re.search(
            r"(?im)^[ \t]*(?:this (?:certificate|award) is (?:proudly )?(?:presented|awarded) to|"
            r"(?:presented|awarded) to|this is to certify that)[ \t]*[:：]?[ \t]*(?:\n[ \t]*)?"
            r"([A-Za-z][A-Za-z ,.’'\-]{1,74})[ \t]*$", text,
        )
        if match:
            name = match[1].strip()
    if not cname and re.fullmatch(r"[\u3400-\u9fff·]{2,12}", name):
        cname, name = name, ""
    when = iso_date(labeled(text, r"date|result date|award date|date of issue|日期|時間|时间|比賽日期|比赛日期|公布日期"))
    card = labeled(text, r"student card (?:no\.?|number)|學[生籍]證編號|学生证编号|學號|学号")
    if not award:
        matches = re.findall(r"^(?:Distinction|Merit|Honou?rable Mention|Gold Medal|Silver Medal|Bronze Medal|First Prize|Second Prize|Third Prize)(?:[ \t]*\([^\n)]{1,45}\))?[ \t]*$|^(?:[一二三壹贰貳叁參特]等[奖獎]?|金[獎奖]|銀獎|银奖|铜奖|銅獎)$", text, re.M | re.I)
        if len(set(matches)) == 1:
            award = matches[0].strip()
    if not competition:
        title = re.search(r"^NATIONAL OLYMPIAD IN ARTIFICIAL INTELLIGENCE\s*\n(NOAI\s+\d{4}\s+CHINA\s*FINALS)", text, re.I | re.M)
        if title:
            competition = "National Olympiad in Artificial Intelligence · " + re.sub(r"CHINA\s*FINALS", "China Finals", title[1], flags=re.I)
    caicp_title = r"CAICP\s*人工智能能力[认認][证證]活[动動]"
    title = re.search(caicp_title, text)
    if 'CAICP' in text and image.height > image.width:
        image = image.copy()
        image.thumbnail((2000, 2000))
        if not title:
            box = tuple(round(v * n) for v, n in zip((.12, .05, .88, .23), image.size * 2))
            header = image.crop(box).getchannel('R').point(lambda p: 255 if p > 140 else 0)
            title = re.search(caicp_title, read_image(header, "chi_tra+chi_sim+eng"))
    if title and image.height > image.width:
        competition = competition or title[0]
        # These two centred lines are isolated from the decorated background on this layout.
        def centre(top, bottom, height=32):
            box = (round(image.width*.22), round(image.height*top), round(image.width*.78), round(image.height*bottom))
            grey = image.crop(box).getchannel('R')
            ink = grey.point(lambda p: 255 if p < 100 else 0).getbbox()
            if not ink:
                return grey
            line = grey.crop(ink)
            return ImageOps.expand(line.resize((max(1, round(line.width*height/line.height)), height),
                                                Image.Resampling.LANCZOS), 12, 255)

        if not cname and not name:
            line = centre(.396, .474)
            names = [read_image(line, lang, 7) for lang in ("chi_tra", "chi_sim")]
            chinese = [v for v in names if re.fullmatch(CHINESE_NAME, v)]
            if chinese:
                variants = json.loads((Path(__file__).resolve().parents[2] /
                    "modules/sms/server/chineseNameVariants.json").read_text(encoding="utf8"))
                fold = str.maketrans(variants["traditional"], variants["simplified"])
                if len(chinese) < 2 or chinese[0].translate(fold) != chinese[1].translate(fold):
                    large = centre(.396, .474, 64)
                    chinese.extend(v for lang in ("chi_tra", "chi_sim")
                                   if re.fullmatch(CHINESE_NAME, v := read_image(large, lang, 7)))
                votes = Counter(v.translate(fold) for v in chinese)
                if len(votes) > 1 and list(votes.values()).count(max(votes.values())) > 1:
                    # At smaller input resolutions both models can repeat different readings.
                    # Try a compact line before discarding an otherwise stable name.
                    compact = centre(.396, .474, 24)
                    for language in ("chi_tra", "chi_sim"):
                        reading = read_image(compact, language, 7)
                        if re.fullmatch(CHINESE_NAME, reading):
                            chinese.append(reading)
                            votes[reading.translate(fold)] += 1
                best, count = votes.most_common(1)[0]
                if count >= 2 and list(votes.values()).count(count) == 1:
                    cname = next(v for v in chinese if v.translate(fold) == best)
            elif re.search(r"[a-zA-Z]", names[1]):
                english = read_image(line, "eng", 7)
                if re.fullmatch(r"[A-Za-z][A-Za-z .,’'-]{1,75}", english):
                    name = english
        if not award:
            for height in (32, 48):
                line = centre(.655, .748, height)
                for language in ("chi_tra", "chi_sim"):
                    result = read_image(line, language, 7)
                    if re.fullmatch(RANK, result):
                        award = result
                        break
                if award:
                    break
    elif re.search(r"[\u3400-\u9fff]", text) and (not award or (not is_trophy and not cname and not name)):
        # Sparse certificate layouts and isolated short lines can disappear in block mode.
        for scale in (.8, .65):
            scaled = image.resize((max(1, round(image.width*scale)), max(1, round(image.height*scale))),
                                  Image.Resampling.BICUBIC)
            traditional = read_image(scaled, "chi_tra", 6)
            cname = cname or recipient(traditional)
            award = award or labeled(traditional, r"獎項|名次|獲得名次")
            competition = competition or labeled(traditional, r"活動名稱|比賽名稱")
            if award and (is_trophy or cname or name):
                break
    if is_trophy:
        fields = dict(trophy=labeled(text, r"trophy(?: name)?|獎杯名稱|奖杯名称"),
                      ranking=award, awardDate=when, location=labeled(text,r"(?:current )?location|[現现]?存放位置"))
    else:
        fields = dict(englishName=name if re.fullmatch(r"[A-Za-z][A-Za-z .,’'-]{1,75}", name) else "",
                      chineseName=cname if re.fullmatch(r"[\u3400-\u9fff·]{2,12}", cname) else "",
                      cardNumber=card if re.fullmatch(r"202\d{5}", card) else "",
                      className=labeled(text, r"class|班[級级]"), teacher=labeled(text, r"teacher(?:-in-charge)?|指[導导]老[師师]"),
                      competition=competition, award=award, resultDate=when,
                      organiser=labeled(text, r"organi[sz]er|organi[sz]ed by|主[辦办](?:[單单]位|[機机][構构]|方)|[舉举][辦办][機机][構构]"))
    return {k:v for k,v in fields.items() if v}


if __name__ == "__main__":
    with Image.open(sys.argv[1]) as original:
        if original.format not in ("JPEG","PNG","WEBP") or original.width * original.height > 24000000:
            raise ValueError("Unsupported image")
        image = ImageOps.exif_transpose(original).convert("RGB")
        image.thumbnail((2400,2400))
        print(json.dumps(extract(image, sys.argv[2]), ensure_ascii=True))
