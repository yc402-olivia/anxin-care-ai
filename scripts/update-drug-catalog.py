"""Run python3 scripts/update-drug-catalog.py to refresh the bundled name index."""
import csv, io, json, re, subprocess, tempfile, unicodedata, zipfile
from pathlib import Path
from collections import defaultdict
from decimal import Decimal

sources = {
    '36': 'https://data.fda.gov.tw/opendata/exportDataList.do?method=ExportData&InfoId=36&logType=2',
    '43': 'https://data.fda.gov.tw/opendata/exportDataList.do?method=ExportData&InfoId=43&logType=2',
    'ndc.zip': 'https://www.accessdata.fda.gov/cder/ndctext.zip',
}
dates, records, oversized = {}, {}, set()

def rows(key):
    us = key == 'ndc.zip'
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / key
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '180', sources[key], '-o', path], check=True)
        with zipfile.ZipFile(path) as z:
            info = z.getinfo('product.txt') if us else z.infolist()[0]
            dates[key] = '%04d-%02d-%02d' % info.date_time[:3]
            with io.TextIOWrapper(z.open(info), encoding='cp1252' if us else 'utf-8-sig', newline='') as f:
                yield from csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE) if us else csv.DictReader(f)

def clean(s):
    s = ' '.join(unicodedata.normalize('NFKC', s).split())
    return s if re.search(r'[^\W\d_]', s) else ''

def add(kind, name, alt='', group=0, code=''):
    name, alt = clean(name), clean(alt)
    if not name or len(name.encode('utf-16-le')) > 1024:
        name, alt = alt, name
    if not name or len(name.encode('utf-16-le')) > 1024:
        if alt or name:
            oversized.add((name,alt))
        return
    if alt.lower() == name.lower():
        alt = ''
    key = (name.lower(), alt.lower(), group)
    if key not in records or kind < records[key][2]:
        records[key] = (name,alt,kind,group,code)


# Only group complete, quantitative active ingredient lists. Keep the
# denominator and release characteristics. Do not infer clinical equivalence.
groups = {}
def formula(parts, form):
    if not parts or not form:
        return 0, ''
    key, labels = [], []
    for ingredient, amount, unit, basis in parts:
        ingredient, unit = clean(ingredient).upper(), clean(unit)
        amount = amount.strip()
        if not ingredient or not unit or not basis or not re.fullmatch(r'\d*\.?\d+', amount) or Decimal(amount)<=0:
            return 0, ''
        amount = format(Decimal(amount).normalize(), 'f')
        if unit.endswith('/1'):
            basis='PER UNIT'
            unit=unit[:-2]
        key.append((ingredient,amount,unit.upper() if unit.lower() in ('mg','g','mcg') else unit,basis))
        labels.append(amount+' '+re.sub(r'^([^/]+)/\.',r'\1/0.',unit))
    release = tuple(re.findall(r'緩釋|持續|長效|腸溶|控釋|速放|EXTENDED RELEASE|DELAYED RELEASE|SUSTAINED RELEASE|CONTROLLED RELEASE',form.upper()))
    return groups.setdefault((tuple(sorted(key)),release),len(groups)+1), ' + '.join(labels)

prescriptions = defaultdict(list)
for r in rows('43'):
    add(0,r['成分名稱'])
    basis=clean(r['處方標示']).upper().rstrip(': ')
    if basis in ('EACH TABLET CONTAINS','EACH CAPSULE CONTAINS'):
        basis='PER UNIT'
    prescriptions[r['許可證字號']].append((r['成分名稱'],r['含量'],r['含量單位'],basis))

for r in rows('36'):
    if r['許可證種類'] not in ('衛生材料','體外試劑','硬空膠囊'):
        parts=prescriptions.get(r['許可證字號'],[])
        listed=[clean(i).upper() for i in r['主成分略述'].split(';;') if clean(i)]
        group=0
        if sorted(listed)==sorted(clean(p[0]).upper() for p in parts):
            group,strength=formula(parts,r['劑型'])
        name = clean(r['中文品名'])
        if group and name and len(parts)==1 and parts[0][3]=='PER UNIT' and not re.search(r'\d|毫克|公絲|微克|公克', name):
            name+=' '+strength
        add(3 if r['註銷狀態'].strip() else 1, name, r['英文品名'],group,r['許可證字號'])

for r in rows('ndc.zip'):
    brand=clean(r['PROPRIETARYNAME']+' '+r['PROPRIETARYNAMESUFFIX'])
    generic=clean(r['NONPROPRIETARYNAME'])
    ingredients, amounts, units = [[v.strip() for v in r[k].split(';')] for k in
        ('SUBSTANCENAME','ACTIVE_NUMERATOR_STRENGTH','ACTIVE_INGRED_UNIT')]
    group, strength = 0, ''
    if len(ingredients)==len(amounts)==len(units):
        group,strength=formula([(i,a,u,'NDC') for i,a,u in zip(ingredients,amounts,units)],r['DOSAGEFORMNAME'])
    for label in (brand,generic):
        if not label:
            continue
        full=label+' '+strength if strength else label
        if len(full.encode('utf-16-le'))>1024:
            add(2,label)
        else:
            add(2,full,group=group,code=r['PRODUCTNDC'])
    for ingredient in ingredients:
        add(0,ingredient)

# Disambiguate identical displayed names backed by distinct quantitative formulas.
variants=defaultdict(set)
for name,alt,kind,group,code in records.values():
    if group:
        variants[name.lower()].add(group)
output=[]
for name,alt,kind,group,code in records.values():
    if group and len(variants[name.lower()])>1:
        qualified=f'{name} · {code}'
        if len(qualified.encode('utf-16-le'))<=1024:
            name=qualified
    output.append((name,alt,kind,group))

data = dict(attribution='食品藥物管理署 全部藥品許可證資料集 https://data.gov.tw/dataset/9122 及藥品詳細處方成分資料集 https://data.gov.tw/dataset/9121 政府資料開放授權條款第1版 https://data.gov.tw/license 。另含 US FDA NDC Directory。經篩選、正規化、去重及排序。',
            sources=sources, dates=dates, skippedOver512=len(oversized),
            rows=sorted(output, key=lambda r:(r[2],len(r[0]),r[0])))
if len(records)<100000 or len(dates)!=3:
    raise ValueError('Unexpected source size')
print(dates, len(records), 'rows;', len(oversized), 'over length limit')
(Path(__file__).resolve().parents[1]/'app/care/drug-catalog.json').write_text(
    json.dumps(data, ensure_ascii=False, separators=(',',':')), encoding='utf8')
