import math, os, io, urllib.request, numpy as np
from PIL import Image
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tiles')
def tile(z, x, y):
    p = f'{CACHE}/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
        for k in range(4):
            try:
                d = urllib.request.urlopen(url, timeout=30).read(); open(p, 'wb').write(d); break
            except Exception as e:
                if k == 3: raise
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def ll2px(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n * 256
    lr = np.radians(lat)
    y = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n * 256
    return x, y
class Mosaic:
    def __init__(self, z, lat0, lon0, lat1, lon1):
        self.z = z
        x0, y0 = ll2px(max(lat0, lat1), min(lon0, lon1), z); x1, y1 = ll2px(min(lat0, lat1), max(lon0, lon1), z)
        self.tx0, self.ty0 = int(x0 // 256) - 1, int(y0 // 256) - 1
        tx1, ty1 = int(x1 // 256) + 1, int(y1 // 256) + 1
        rows = []
        for ty in range(self.ty0, ty1 + 1):
            rows.append(np.concatenate([tile(z, tx, ty) for tx in range(self.tx0, tx1 + 1)], axis=1))
        self.A = np.concatenate(rows, axis=0)
    def sample(self, lat, lon):
        x, y = ll2px(lat, lon, self.z)
        x = x - self.tx0 * 256 - 0.5; y = y - self.ty0 * 256 - 0.5
        i = np.clip(np.floor(x).astype(int), 0, self.A.shape[1] - 2); j = np.clip(np.floor(y).astype(int), 0, self.A.shape[0] - 2)
        u = x - i; v = y - j; A = self.A
        return (A[j, i] * (1 - u) + A[j, i + 1] * u) * (1 - v) + (A[j + 1, i] * (1 - u) + A[j + 1, i + 1] * u) * v
def grid(lat0, lon0, bearing, W, H, step, cx=None, cy=None):
    """local map grid: x right, y down (downhill), top of map faces `bearing` (deg from north). returns lat, lon arrays"""
    xs = np.arange(0, W + 1e-6, step); ys = np.arange(0, H + 1e-6, step)
    X, Y = np.meshgrid(xs, ys)
    cx = W / 2 if cx is None else cx; cy = H / 2 if cy is None else cy
    rx = X - cx; up = -(Y - cy)
    t = math.radians(bearing)
    e = rx * math.cos(t) + up * math.sin(t); n = -rx * math.sin(t) + up * math.cos(t)
    lat = lat0 + n / 111320.0; lon = lon0 + e / (111320.0 * math.cos(math.radians(lat0)))
    return lat, lon
def shade(Hm, step):
    gy, gx = np.gradient(Hm, step)
    sl = np.arctan(np.hypot(gx, gy)); asp = np.arctan2(-gx, gy)
    az, alt = math.radians(315), math.radians(45)
    s = np.sin(alt) * np.cos(sl) + np.cos(alt) * np.sin(sl) * np.cos(az - asp)
    return np.clip(s, 0, 1)
