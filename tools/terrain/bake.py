import sys, math, zlib, json, base64, numpy as np
from PIL import Image
from dem import *
W, H, HC = 3600, 2700, 7.5
SITES = {
 'cb':   dict(lat=38.8888, lon=-106.9465, bear=139),
 'alta': dict(lat=40.5755, lon=-111.637, bear=180),
 'mam':  dict(lat=37.638, lon=-119.034, bear=180),
 'kitz': dict(lat=47.4315, lon=12.3775, bear=220),
 'hood': dict(lat=45.3345, lon=-121.707, bear=10),
 'taos': dict(lat=36.5865, lon=-105.4415, bear=138),
 'jh':   dict(lat=43.5860, lon=-110.8765, bear=267),
 'bsky': dict(lat=45.2803, lon=-111.4370, bear=258, sm=1, zin=12),
 'stan': dict(lat=47.1515, lon=10.2244, bear=309),
 'nis':  dict(lat=42.8691, lon=140.6696, bear=308),
}
OUT_R, OUT_STEP = 18000, 100
def enc(A, q):
    """planar-predicted residuals, int16 LE, deflated"""
    base = float(np.floor(A.min()))
    Q = np.round((A - base) / q).astype(np.int64)
    P = np.zeros_like(Q)
    P[0, 1:] = Q[0, :-1]; P[1:, 0] = Q[:-1, 0]
    P[1:, 1:] = Q[1:, :-1] + Q[:-1, 1:] - Q[:-1, :-1]
    r = (Q - P); assert np.abs(r).max() < 32767
    return zlib.compress(r.astype('<i2').tobytes(), 9), base
def bake(name, zin=14, zout=11):
    s = SITES[name]
    la, lo = grid(s['lat'], s['lon'], s['bear'], W, H, HC / 2)
    lat0, lat1, lon0, lon1 = la.min() - .002, la.max() + .002, lo.min() - .002, lo.max() + .002
    M = Mosaic(s.get('zin', zin), lat0, lon0, lat1, lon1)
    hi = M.sample(la, lo)
    # 2x supersampled -> 7.5 m grid with a small box filter
    Hm = hi[::2, ::2].copy()
    pad = np.pad(hi, 1, mode='edge')
    sm = (pad[1:-1, 1:-1] * 4 + pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) / 8
    Hm = sm[::2, ::2]
    for _ in range(2 + s.get('sm', 0)):
        p = np.pad(Hm, 1, mode='edge'); Hm = (p[1:-1, 1:-1] * 4 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 8
    assert Hm.shape == (361, 481), Hm.shape
    # outer, same rotation, centred on the map
    n = int(round((W + 2 * OUT_R) / OUT_STEP)); m = int(round((H + 2 * OUT_R) / OUT_STEP))
    lo_, lop = grid(s['lat'], s['lon'], s['bear'], (n) * OUT_STEP, (m) * OUT_STEP, OUT_STEP)
    d = (OUT_R + W) / 111320 * 1.5
    M2 = Mosaic(zout, s['lat'] - d, s['lon'] - d / math.cos(math.radians(s['lat'])), s['lat'] + d, s['lon'] + d / math.cos(math.radians(s['lat'])))
    Ho = M2.sample(lo_, lop)
    bad = (Ho < -100) | (Ho > 9000)
    if bad.any():
        print('fixing', bad.sum(), 'bad outer samples')
        good = np.where(bad, np.nan, Ho)
        for _ in range(50):
            if not np.isnan(good).any(): break
            p = np.pad(good, 1, mode='edge'); nb = np.stack([p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]])
            fill = np.nanmean(nb, axis=0); good = np.where(np.isnan(good), fill, good)
        Ho = good
    bi, mi = enc(Hm, 0.1); bo, mo = enc(Ho, 2.0)
    sh = shade(Hm, HC)
    Image.fromarray((sh * 255).astype(np.uint8)).save(f'sh_{name}.png')
    Image.fromarray((shade(Ho, OUT_STEP) * 255).astype(np.uint8)).save(f'sho_{name}.png')
    print(name, 'inner', Hm.min().round(), Hm.max().round(), len(bi), 'outer', Ho.shape, Ho.min().round(), Ho.max().round(), len(bo))
    return dict(q=0.1, oq=2.0, ib=mi, ob=mo, inner=base64.b64encode(bi).decode(), outer=base64.b64encode(bo).decode(), on=Ho.shape[1], om=Ho.shape[0], ostep=OUT_STEP, oR=OUT_R)
if __name__ == '__main__':
    out = {}
    for nm in sys.argv[1:]: out[nm] = bake(nm)
    json.dump(out, open('baked_' + '_'.join(sys.argv[1:]) + '.json', 'w'))
