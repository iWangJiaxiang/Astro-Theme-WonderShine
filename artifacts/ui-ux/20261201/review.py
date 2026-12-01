"""Build the offline review from downloaded CI images using Python 3 and libcairo."""
import ctypes as c
from ctypes.util import find_library
import hashlib
from html import escape
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parent
stages = ('before', 'prototype', 'after')
lib = c.CDLL(find_library('cairo') or 'libcairo.so.2')


def cairo(name, returns, *args):
    fn = getattr(lib, 'cairo_' + name)
    fn.argtypes = args
    fn.restype = returns
    return fn


ptr = c.c_void_p
read_png = cairo('image_surface_create_from_png', ptr, c.c_char_p)
width = cairo('image_surface_get_width', c.c_int, ptr)
height = cairo('image_surface_get_height', c.c_int, ptr)
stride = cairo('image_surface_get_stride', c.c_int, ptr)
data = cairo('image_surface_get_data', ptr, ptr)
status = cairo('surface_status', c.c_int, ptr)
destroy = cairo('surface_destroy', None, ptr)


def read_pixels(path):
    surface = read_png(bytes(path))
    try:
        if status(surface):
            raise ValueError(f'Cannot decode {path}')
        size = (width(surface), height(surface))
        pixels = c.string_at(data(surface), stride(surface) * size[1])
        if len(set(pixels[::68])) < 4:
            raise ValueError(f'Empty or nearly uniform image {path}')
        return size, pixels
    finally:
        destroy(surface)


def compare(first, second):
    size, pixels = first
    if size != second[0]:
        return {'sizeChanged': True}
    different = 0
    changed_rows = []
    for top in range(size[1]):
        start, end = top * size[0] * 4, (top + 1) * size[0] * 4
        a, b = pixels[start:end], second[1][start:end]
        if a == b:
            continue
        changed_rows.append(top)
        # Count a pixel once even when several color channels changed.
        x = int.from_bytes(a, 'little') ^ int.from_bytes(b, 'little')
        x |= x >> 16
        x |= x >> 8
        different += sum(bool(value) for value in x.to_bytes(len(a), 'little')[::4])
    return {'pixels': different, 'total': size[0] * size[1],
            'yRange': [changed_rows[0], changed_rows[-1]] if changed_rows else []}


def issue(name):
    if 'guide-persistent-git' in name:
        return 'UX-05'
    if name.startswith('keyboard-'):
        return 'UX-01' if '-skip.' in name else 'UX-03' if '-invalid.' in name else 'UX-02'
    if any(word in name for word in ('empty', 'no-match', 'recover')) and any(word in name for word in ('library', 'thread', 'topic')):
        return 'UX-04'
    return ''


reports, files = {}, {}
for stage in stages:
    directory = root / stage
    info = {}
    for prefix in ('', 'extra/'):
        directory = root / stage / prefix
        if prefix and not directory.exists():
            continue
        report = json.loads((directory / 'report.json').read_text())
        reports[stage + ('-extra' if prefix else '')] = report
        for row in report['records']:
            for key in ['file', 'full']:
                info[prefix + row[key]] = row
            for exposure in row.get('exposures', []):
                info[prefix + exposure['file']] = row
        for record in directory.glob('keyboard-*.json'):
            for row in json.loads(record.read_text())['samples']:
                info[prefix + row['file']] = row
        zoom = directory / 'zoom/report.json'
        if zoom.exists():
            for row in json.loads(zoom.read_text())['rows']:
                info[prefix + 'zoom/' + row['file']] = dict(row, role='owner',
                    viewport=[row['width'], row['height']])
    files[stage] = info

rows, problems = [], []
for stage, report in reports.items():
    problems.extend([stage + ': ' + str(err) for err in report['errors']])
    problems.extend([stage + ': ' + str(r['file']) + ' ' + str(r['issues']) for r in report['records'] if r['issues']])

for name in sorted(set.union(*(set(info) for info in files.values()))):
    row = {'file': name, 'issue': issue(name), 'stages': {}}
    decoded = {}
    for stage in stages:
        meta = files[stage].get(name)
        if not meta:
            problems.append(f'{stage}/{name} missing')
            continue
        path = root / stage / name
        decoded[stage] = read_pixels(path)
        size = decoded[stage][0]
        viewport = meta['viewport']
        factor = meta.get('dpr', 1) if '/zoom/' in name else 1
        if abs(size[0] - viewport[0] * factor) > 1 or (not name.endswith('-full.png') and abs(size[1] - viewport[1] * factor) > 1):
            problems.append(f'{stage}/{name} image {size} does not match {viewport}')
        row['stages'][stage] = {k: meta.get(k) for k in ('name', 'url', 'role', 'lang', 'theme', 'viewport', 'pointer', 'heading')}
        row['stages'][stage].update(size=size, sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    for first, second in [('before', 'after'), ('prototype', 'after')]:
        if first in decoded and second in decoded:
            row[first + 'Diff'] = compare(decoded[first], decoded[second])
    rows.append(row)

def description(result):
    if not result:
        return '缺图'
    if result.get('sizeChanged'):
        return '图像尺寸改变'
    if result['pixels'] == 0:
        return '像素相同'
    return f"{result['pixels']:,} 像素变化 ({100 * result['pixels']/result['total']:.2f}%)"

titles = ['基线', '原型', '实施后']
html = ['''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio Web 界面复核</title>
<style>*{box-sizing:border-box}body{margin:auto;max-width:1500px;padding:1.5rem;font:16px/1.55 system-ui,sans-serif;background:#f7f9fe;color:#212832}input{font:inherit;padding:.5rem;width:min(100%,28rem)}article{border-top:1px solid #bac2d3;padding:1rem 0}h2{font-size:1.12rem;overflow-wrap:anywhere}figure{margin:0;min-width:0}img{display:block;max-height:60vh;max-width:100%;object-fit:contain;object-position:top left}section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}small{display:block}a{color:#293d91}@media(max-width:700px){section{grid-template-columns:1fr}}</style>
<h1>WonderShine Studio Web 界面复核</h1><p><a href="README.md">验收、复跑和回退</a> · <a href="regression.md">远程回归</a> · <a href="guide.patch">Git 指南差异</a> · <a href="issues.md">问题、影响及验收条件</a> · <a href="prototype.patch">React/CSS 原型差异</a> · <a href="results.json">逐图结果</a> · <a href="../../../plan/studio-ux-20261201/coverage.md">页面与状态分母</a></p>
<label>按页面、尺寸或问题编号筛选 <input id="filter" type="search" placeholder="例如 workspace、390 或 UX-02"></label>''']
html.append(f'<p>共 {len(rows)} 组三阶段图像。{len(problems)} 项采集或几何异常。点击图片查看原始尺寸。</p>')
for row in rows:
    name = row['file']
    sample = next(iter(row['stages'].values()))
    html.append(f'<article><h2>{escape(name)} · {escape(row["issue"])}</h2>')
    html.append(f'<small>{escape(str(sample.get("role")))} · {escape(str(sample.get("heading") or sample["name"]))} · 基线至实施：{description(row.get("beforeDiff"))} · 原型至实施：{description(row.get("prototypeDiff"))}</small><section>')
    for stage, title in zip(stages, titles):
        if stage in row['stages']:
            url = f'{stage}/{escape(name, quote=True)}'
            html.append(f'<figure><figcaption>{title}</figcaption><a href="{url}"><img loading="lazy" src="{url}" alt="{title} {escape(name)}"></a></figure>')
    html.append('</section></article>')
html.append('''<script>document.querySelector('#filter').addEventListener('input',e=>{const q=e.target.value.trim().toLowerCase();for(const article of document.querySelectorAll('article'))article.hidden=!article.querySelector('h2').textContent.toLowerCase().includes(q)})</script></html>''')
(root / 'index.html').write_text('\n'.join(html))
(root / 'results.json').write_text(json.dumps({'commits': {s:r['commit'] for s,r in reports.items()}, 'problems': problems, 'rows': rows}, ensure_ascii=False, indent=2))
print(f'{len(rows)} image comparisons, {len(problems)} evidence problems.')
if problems:
    print('\n'.join(problems[:25]), file=sys.stderr)
    sys.exit(1)
