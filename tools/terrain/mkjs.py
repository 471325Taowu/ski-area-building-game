import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'baked_cb_alta_mam_kitz_hood_taos.json')))
META = {
 'cb':   dict(seed=910001, name='Crested Butte', region='Elk Mountains, Colorado', tl=3480, blurb='A lone pyramid peak rising out of a wide valley, with steep rocky faces up top and long cruising flanks below.', summit=['Crested Butte', 3707]),
 'alta': dict(seed=910002, name='Alta', region='Wasatch Range, Utah', tl=3080, blurb='The head of Little Cottonwood Canyon: steep north-facing bowls, chutes and ridges above a narrow canyon floor.', summit=None),
 'mam':  dict(seed=910003, name='Mammoth Mountain', region='Sierra Nevada, California', tl=2960, blurb='A broad volcanic dome with an open, treeless summit ridge and wide forested shoulders.', summit=['Mammoth Mountain', 3369]),
 'kitz': dict(seed=910004, name='Hahnenkamm', region='Kitzbühel Alps, Austria', tl=1850, blurb='A forested Alpine ridge above a valley town, with ribs, gullies and pastures dropping 1,000 m to the valley.', summit=None),
 'hood': dict(seed=910005, name='Mount Hood, south side', region='Cascade Range, Oregon', tl=1880, blurb='Long, even slopes on the flank of a glaciated volcano, cut by deep canyons, with the summit cone towering above.', summit=None),
 'taos': dict(seed=910006, name='Taos', region='Sangre de Cristo Mountains, New Mexico', tl=3560, blurb='A high, steep ridge above a tight valley, with dense forest on the lower faces and open alpine terrain on top.', summit=None),
}
import bake
out = ['// ---------- real mountains: elevation data baked from public terrain tiles ----------',
       '// Each site: a 3.6 x 2.7 km window (7.5 m grid) turned so the fall line runs down the screen,',
       '// plus the real surrounding country on a 100 m grid. Heights are planar-predicted residuals, deflated.',
       'const SITES = [']
for k, s in D.items():
    m = META[k]; b = bake.SITES[k]
    o = dict(id=k, seed=m['seed'], name=m['name'], region=m['region'], tl=m['tl'], blurb=m['blurb'], summit=m['summit'], lat=b['lat'], lon=b['lon'], bear=b['bear'],
             q=s['q'], ib=s['ib'], oq=s['oq'], ob=s['ob'], on=s['on'], om=s['om'], ostep=s['ostep'], oR=s['oR'], inner=s['inner'], outer=s['outer'])
    out.append(' ' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + ',')
out.append('];')
open(os.path.join(HERE, '..', '..', 'src', '02a_sitedata.js'), 'w').write('\n'.join(out) + '\n')
print('ok')
