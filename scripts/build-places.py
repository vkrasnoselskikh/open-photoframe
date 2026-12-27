"""Собирает public/places.txt – города мира с русскими названиями для подписи «где снято».

Запуск: build-places.py cities1000.json ne_10m_populated_places.geojson public/places.txt
Источники: GeoNames (CC BY 4.0, через пакет geonamescache) и Natural Earth (общественное достояние).
"""
import collections, json, math, re, sys, unicodedata

LATIN = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюя', 'a b v g d e e zh z i i k l m n o p r s t u f kh ts ch sh shch - y - e yu ya'.replace('-', '').split(' ')))
RUSSIAN = re.compile(r"^[А-ЯЁ][а-яёА-ЯЁ\- .]*$")
# В этих странах составные названия пишут через пробел: Нижний Новгород, Стара Загора.
SPACED = {'RU', 'BY', 'UA', 'KZ', 'KG', 'UZ', 'BG', 'RS', 'MK', 'MD'}

NEARBY_KM = 18

letters = lambda s: ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if c.isalpha())
latin = lambda s: ''.join(LATIN.get(c, c) for c in s.lower() if c.isalpha())
softless = lambda s: re.sub('[ьъ]', '', s)


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        new = [i]
        for j, y in enumerate(b, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j - 1] + (x != y)))
        row = new
    return row[-1] / max(len(a), len(b), 1)


def guess(city):
    """Язык вариантов в GeoNames не указан: берём тот, что по-русски ближе всего к местному имени."""
    found = [a for a in city['alternatenames'] if RUSSIAN.match(a) and not re.search(r' ош$|^(Город|Село) |[а-я][А-Я]', a)]
    # Казань, а не болгарское Казан.
    found = [a for a in found if 'ь' in a or not any(b != a and softless(b) == a and 'ьо' not in b for b in found)]
    name = letters(city['name'])
    def score(a):
        s = distance(letters(latin(a)), name)
        if 'ьо' in a: s += .1
        if re.search('и( |-|$)', a) and any(b == re.sub('и( |-|$)', r'ий\1', a, count=1) for b in found): s += .3
        if re.match('Е', a) and 'Э' + a[1:] in found: s += .1
        if city['countrycode'] in SPACED and 'х' in a and a.replace('х', 'г') in found: s += .3
        if a.count(' ') + a.count('-') != city['name'].count(' ') + city['name'].count('-'): s += .1
        return s, 'ё' not in a, len(a), a
    if not found: return None
    best = min(found, key=score)
    return best if city['countrycode'] in SPACED else best.replace(' ', '-')


def understandable(rows):
    """Место без русского названия не нужно, если рядом есть город с русским: «Дубай», а не «Business Bay»."""
    cells = collections.defaultdict(list)
    cell = lambda c: (int(c['latitude'] // .2), int(c['longitude'] // .2))
    for _, name, c in rows:
        if RUSSIAN.match(name): cells[cell(c)].append(c)
    def close(c):
        y, x = cell(c)
        k = math.cos(math.radians(c['latitude']))
        return any(math.hypot(o['latitude'] - c['latitude'], (o['longitude'] - c['longitude']) * k) * 111 < NEARBY_KM
                   for dy in (-1, 0, 1) for dx in (-2, -1, 0, 1, 2) for o in cells[y + dy, x + dx])
    return [r for r in rows if RUSSIAN.match(r[1]) or not close(r[2])]


def main(cities_path, earth_path, out):
    cities = list(json.load(open(cities_path, encoding='utf8')).values())
    by_country = collections.defaultdict(list)
    for c in cities: by_country[c['countrycode']].append(c)
    checked = {}
    for f in json.load(open(earth_path, encoding='utf8'))['features']:
        p = f['properties']
        if not p.get('NAME_RU'): continue
        ru = re.sub(r'\s*\(.*\)', '', p['NAME_RU'])
        key = letters(p['NAMEASCII'] or p['NAME'])
        near = [c for c in by_country[p['ISO_A2']] if abs(c['latitude'] - p['LATITUDE']) < .2 and abs(c['longitude'] - p['LONGITUDE']) < .3
                and (key == letters(c['name']) or key in map(letters, c['alternatenames']))]
        # В Natural Earth есть ошибки, поэтому имя должно быть известно и GeoNames или хотя бы походить на местное.
        near = [c for c in near if ru in c['alternatenames'] or distance(letters(latin(ru)), letters(c['name'])) < .5 and c['countrycode'] != 'RU']
        if near: checked[max(near, key=lambda c: c['population'])['geonameid']] = ru
    rows = [(c['countrycode'], checked.get(c['geonameid']) or guess(c) or c['name'], c) for c in cities]
    rows = understandable(rows)
    rows.sort(key=lambda r: (r[0], r[2]['geonameid']))
    with open(out, 'w', encoding='utf8') as f:
        f.write('# GeoNames.org, CC BY 4.0; Natural Earth. См. scripts/build-places.py\n')
        f.write('\n'.join(f"{name}\t{cc}\t{c['latitude']:.2f}\t{c['longitude']:.2f}\t{math.ceil(c['population'] / 1000)}" for cc, name, c in rows))
    print(len(rows), 'мест, проверенных названий', len(checked))


main(*sys.argv[1:])
