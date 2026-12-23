"""重新產生標題字型：jf open 粉圓（SIL OFL 1.1）裡這個網站用得到的字。

整套字型 4.7 MB，網站只帶標題、按鈕、專案名稱和便條上的那幾百個字。
改了那些字之後，如果有字變成別的字型，就重跑一次：

    py -m pip install fonttools brotli
    py tools/subset-font.py 路徑/jf-openhuninn-2.1.ttf

完整的字型在 https://github.com/justfont/open-huninn-font 。
授權規定改過的版本不能沿用原本的名字，所以這一份叫 Cream Round。
"""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/fonts/cream-round.woff2'
NAME = 'Cream Round'


class Titles(HTMLParser):
    """只收用標題字型的地方：h1–h3、按鈕、class 有 btn 的連結"""
    depth = 0
    text = ''

    def handle_starttag(self, tag, attrs):
        if tag in ('br', 'i', 'img', 'input', 'meta', 'link'):
            return
        if self.depth or tag in ('h1', 'h2', 'h3', 'button', 'b') or 'btn' in (dict(attrs).get('class') or ''):
            self.depth += 1

    def handle_endtag(self, tag):
        if self.depth and tag != 'i':
            self.depth -= 1

    def handle_data(self, data):
        if self.depth:
            self.text += data


if len(sys.argv) != 2:
    sys.exit(__doc__)
read = lambda name: (ROOT / name).read_text('utf-8')

page = Titles()
page.feed(read('index.html') + read('404.html'))
names = ''.join(n.get('title', '') for n in json.loads(read('data/notes.json'))['repos'].values())
strings = ''.join(re.findall(r"'[^'\n]*'|`[^`]*`", re.sub(r'(?m)(^|\s)//\s.*$', '', read('assets/js/main.js') + read('assets/js/cream/toppings.js') + read('assets/js/cream/stops.js'))))
chars = {c for c in page.text + names + strings if ord(c) > 0x2E00 or c in '，。、；：「」『』！？（）…—～·'} | {chr(c) for c in range(0x20, 0x7F)}

options = subset.Options()
options.flavor = 'woff2'
options.name_IDs = ['*']  # 留著版權和授權的資訊
options.drop_tables += ['meta']
options.notdef_outline = True
font = subset.load_font(sys.argv[1], options)
have = set(font.getBestCmap())
missing = sorted(c for c in chars if ord(c) not in have)
sub = subset.Subsetter(options)
sub.populate(unicodes=[ord(c) for c in chars])
sub.subset(font)
for record in font['name'].names:  # 換名字
    if record.nameID in (1, 3, 4, 16):
        record.string = NAME
    elif record.nameID == 6:
        record.string = NAME.replace(' ', '-')
OUT.parent.mkdir(parents=True, exist_ok=True)
subset.save_font(font, str(OUT), options)
print(f'{OUT.relative_to(ROOT)}  {OUT.stat().st_size / 1024:.1f} KB，{len(chars) - len(missing)} 個字')
if missing:
    print('字型裡沒有（會用系統字型）：', ''.join(missing))
