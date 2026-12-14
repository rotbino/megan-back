#!/usr/bin/env python3
"""تولید taxonomy-units.generated.ts — واحد فروش غالب هر گرهٔ v2.

منبع: scripts/data/categories.json (درخت پاسکال با unit/min هر دسته) +
      src/admin/ads-report/buskol-map.generated.ts (id پاسکال → کلید v2).

قواعد:
  ۱) هر گره v2 = اکثریتِ واحد دسته‌های پاسکالِ نگاشت‌شده به آن
     (۳۲ گره متناقض با شمارِ اکثریت حل می‌شوند)؛
  ۲) گره بدون نگاشت مستقیم → واحد جد (پیشوند آخرین نقطه)؛
  ۳) ریشهٔ بی‌نگاشت → پیش‌فرض ریشه (ROOT_DEFAULT)؛

اجرا از ریشهٔ ریپو: python3 scripts/gen-units.py
"""
import json, re
from collections import defaultdict, Counter
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
cats = json.load(open(BASE / 'scripts/data/categories.json'))
buskol_src = (BASE / 'src/admin/ads-report/buskol-map.generated.ts').read_text()
buskol = {int(m.group(1)): m.group(2)
          for m in re.finditer(r"(\d+): '([a-z0-9.\-]+)'", buskol_src)}

# کلیدهای گره واقعی درخت v2 — فقط آنهایی که با ۱۵ ریشه شروع می‌شوند
ROOTS = ['agri', 'apparel', 'automotive', 'chemicals', 'construction', 'food',
         'health', 'home', 'inputs', 'livestock', 'machinery', 'metals',
         'packaging', 'sports', 'tools']
src = (BASE / 'src/admin/ads-report/taxonomy-v2.ts').read_text()
# é برای food.ingredients.ardé (کلید غیر ASCII یکتا)
allkeys = set(re.findall(r"key: '([a-z0-9\-\.é]+)'", src))
keys = {k for k in allkeys if k.split('.')[0] in ROOTS}

ROOT_DEFAULT = {
    'agri': 'کیلوگرم', 'apparel': 'عدد', 'automotive': 'عدد', 'chemicals': 'کیلوگرم',
    'construction': 'عدد', 'food': 'کیلوگرم', 'health': 'عدد', 'home': 'عدد',
    'inputs': 'کیلوگرم', 'livestock': 'کیلوگرم', 'machinery': 'دستگاه', 'metals': 'کیلوگرم',
    'packaging': 'عدد', 'sports': 'عدد', 'tools': 'عدد',
}

v2units = defaultdict(Counter)
for c in cats:
    k = buskol.get(c['id'])
    if k:
        v2units[k][c['unit']] += 1
unit_by_key = {k: cnt.most_common(1)[0][0] for k, cnt in v2units.items()}

# ۲) ارث جد برای گره‌های بی‌نگاشت مستقیم
resolved = dict(unit_by_key)
changed = True
while changed:
    changed = False
    for k in keys:
        if k not in resolved and '.' in k:
            p = k.rsplit('.', 1)[0]
            if p in resolved:
                resolved[k] = resolved[p]
                changed = True

# ۳) پیش‌فرض ریشه برای بقیه
for k in sorted(keys):
    if k not in resolved:
        resolved[k] = ROOT_DEFAULT[k.split('.')[0]]

lines = [f"  '{k}': '{resolved[k]}'," for k in sorted(resolved) if k in keys]
out = (
    "/** واحد فروش غالب هر گرهٔ تاکسونومی v2 — تولیدشده از categories.json\n"
    " *  پاسکال: اکثریتِ واحدِ دسته‌های نگاشت‌شده به هر گره (۳۲ گرهٔ متناقض با\n"
    " *  شمارِ اکثریت حل شده)؛ گره‌های بی‌نگاشت از جد و بعد پیش‌فرض ریشه.\n"
    " *  بازتولید: python3 scripts/gen-units.py — دست‌نویسی ممنوع. */\n"
    "export const TAXONOMY_UNIT_BY_KEY: Readonly<Record<string, string>> = {\n"
    + '\n'.join(lines) + '\n};\n'
)
(BASE / 'src/admin/ads-report/taxonomy-units.generated.ts').write_text(out)
print(f'✓ {len(lines)} کلید نوشته شد')
