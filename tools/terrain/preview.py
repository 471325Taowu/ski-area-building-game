import sys, math, numpy as np
from PIL import Image, ImageDraw
from dem import *
name, lat, lon, km = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
z = int(sys.argv[5]) if len(sys.argv) > 5 else 13
d = km / 2 / 111.32
M = Mosaic(z, lat - d, lon - d / math.cos(math.radians(lat)), lat + d, lon + d / math.cos(math.radians(lat)))
N = 700; step = km * 1000 / N
la, lo = grid(lat, lon, 0, km * 1000, km * 1000, step)
Hm = M.sample(la, lo)
s = shade(Hm, step)
lo_, hi_ = np.percentile(Hm, 1), np.percentile(Hm, 99.5)
t = np.clip((Hm - lo_) / (hi_ - lo_), 0, 1)
rgb = np.stack([0.35 + 0.65 * t, 0.55 + 0.3 * t, 0.35 + 0.6 * t], -1) * (0.35 + 0.75 * s[..., None])
img = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)); dr = ImageDraw.Draw(img)
# contour every 100 m
c = np.floor(Hm / 100); edge = (np.diff(c, axis=0, prepend=c[:1]) != 0) | (np.diff(c, axis=1, prepend=c[:, :1]) != 0)
a = np.asarray(img).copy(); a[edge] = (a[edge] * 0.55).astype(np.uint8); img = Image.fromarray(a); dr = ImageDraw.Draw(img)
# lat/lon grid every 0.01
for k in range(-30, 31):
    gl = round(lat, 2) + k * 0.01
    y = (lat - gl) * 111320 / step + N / 2
    if 0 <= y < N: dr.line([(0, y), (N, y)], fill=(255, 255, 255), width=1); dr.text((2, y + 1), f'{gl:.2f}', fill=(255, 255, 0))
    go = round(lon, 2) + k * 0.01
    x = (go - lon) * 111320 * math.cos(math.radians(lat)) / step + N / 2
    if 0 <= x < N: dr.line([(x, 0), (x, N)], fill=(255, 255, 255), width=1); dr.text((x + 2, 2), f'{go:.2f}', fill=(255, 255, 0))
# map window rectangles: args bearing, clat, clon
if len(sys.argv) > 8:
    b, clat, clon = float(sys.argv[6]), float(sys.argv[7]), float(sys.argv[8])
    W, H = 3600, 2700
    corners = [(0, 0), (W, 0), (W, H), (0, H), (0, 0)]
    pts = []
    for (x, y) in corners:
        la2, lo2 = grid(clat, clon, b, W, H, 1)[0][0, 0], None
        rx = x - W / 2; up = -(y - H / 2); tt = math.radians(b)
        e = rx * math.cos(tt) + up * math.sin(tt); n = -rx * math.sin(tt) + up * math.cos(tt)
        la2 = clat + n / 111320; lo2 = clon + e / (111320 * math.cos(math.radians(clat)))
        pts.append(((lo2 - lon) * 111320 * math.cos(math.radians(lat)) / step + N / 2, (lat - la2) * 111320 / step + N / 2))
    dr.line(pts, fill=(255, 0, 0), width=3)
    dr.line([pts[0], pts[1]], fill=(255, 255, 0), width=5)
img.save(f'p_{name}.png')
print(name, 'min', int(Hm.min()), 'max', int(Hm.max()), 'step', round(step, 1))
