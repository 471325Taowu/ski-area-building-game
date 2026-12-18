"""Write src/02a_sitedata.js from baked_*.json (made by bake.py) and META below.
Sites already in 02a_sitedata.js that have no baked file here are kept as they are,
so a new site can be added without re-baking the others."""
import json, os, glob
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', '02a_sitedata.js')
META = {
 'cb':   dict(seed=910001, name='Crested Butte', region='Elk Mountains, Colorado', tl=3480, blurb='A lone pyramid peak rising out of a wide valley, with steep rocky faces up top and long cruising flanks below.', summit=['Crested Butte', 3707]),
 'alta': dict(seed=910002, name='Alta', region='Wasatch Range, Utah', tl=3080, blurb='The head of Little Cottonwood Canyon: steep north-facing bowls, chutes and ridges above a narrow canyon floor.', summit=None),
 'mam':  dict(seed=910003, name='Mammoth Mountain', region='Sierra Nevada, California', tl=2960, blurb='A broad volcanic dome with an open, treeless summit ridge and wide forested shoulders.', summit=['Mammoth Mountain', 3369]),
 'kitz': dict(seed=910004, name='Hahnenkamm', region='Kitzbühel Alps, Austria', tl=1850, blurb='A forested Alpine ridge above a valley town, with ribs, gullies and pastures dropping 1,000 m to the valley.', summit=None),
 'hood': dict(seed=910005, name='Mount Hood, south side', region='Cascade Range, Oregon', tl=1880, blurb='Long, even slopes on the flank of a glaciated volcano, cut by deep canyons, with the summit cone towering above.', summit=None),
 'taos': dict(seed=910006, name='Taos', region='Sangre de Cristo Mountains, New Mexico', tl=3560, blurb='A high, steep ridge above a tight valley, with dense forest on the lower faces and open alpine terrain on top.', summit=None),
 'jh':   dict(seed=910007, name='Rendezvous Mountain', region='Teton Range, Wyoming', tl=2950, blurb='Big, steep bowls and rocky couloirs falling east from a high Teton ridge, with the Grand Teton on the skyline to the north.', summit=None),
 'bsky': dict(seed=910008, name='Lone Peak', region='Madison Range, Montana', tl=2900, blurb='A lone rock pyramid with a steep summit face, ringed by open bowls and long forested ridges. Room for a tram to the top.', summit=['Lone Peak', 3403]),
 'stan': dict(seed=910009, name='Valluga', region='Arlberg, Austria', tl=2000, blurb='Treeless high-Alpine terrain under a rocky summit: wide bowls, cols and ridges, all above the treeline.', summit=['Valluga', 2811]),
 'nis':  dict(seed=910010, name='Niseko Annupuri', region='Hokkaido, Japan', tl=1000, blurb='A rounded volcano near the sea, famous for deep powder: gentle open summit, then birch and pine glades below.', summit=['Annupuri', 1308]),
}
ORDER = list(META)
import bake
have = {}
if os.path.exists(OUT):
    for line in open(OUT, encoding='utf-8'):
        line = line.strip()
        if line.startswith('{'): o = json.loads(line.rstrip(',')); have[o['id']] = o
for f in sorted(glob.glob(os.path.join(HERE, 'baked_*.json'))):
    for k, s in json.load(open(f)).items():
        m = META[k]; b = bake.SITES[k]
        have[k] = dict(id=k, seed=m['seed'], name=m['name'], region=m['region'], tl=m['tl'], blurb=m['blurb'], summit=m['summit'], lat=b['lat'], lon=b['lon'], bear=b['bear'],
                       q=s['q'], ib=s['ib'], oq=s['oq'], ob=s['ob'], on=s['on'], om=s['om'], ostep=s['ostep'], oR=s['oR'], inner=s['inner'], outer=s['outer'])
for k, o in have.items():  # keep names and blurbs in step with META
    for f in ('seed', 'name', 'region', 'tl', 'blurb', 'summit'): o[f] = META[k][f]
out = ['// ---------- real mountains: elevation data baked from public terrain tiles ----------',
       '// Each site: a 3.6 x 2.7 km window (7.5 m grid) turned so the fall line runs down the screen,',
       '// plus the real surrounding country on a 100 m grid. Heights are planar-predicted residuals, deflated.',
       'const SITES = [']
for k in ORDER:
    if k in have: out.append(' ' + json.dumps(have[k], ensure_ascii=False, separators=(',', ':')) + ',')
out.append('];')
open(OUT, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('ok', [k for k in ORDER if k in have])
