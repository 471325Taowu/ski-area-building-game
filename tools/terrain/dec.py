import json, base64, zlib, numpy as np
def dec(b64, n, m, q, base):
    r = np.frombuffer(zlib.decompress(base64.b64decode(b64)), dtype='<i2').astype(np.int64).reshape(m, n)
    Q = np.zeros_like(r)
    for j in range(m):
        for i in range(n):
            p = 0 if (i == 0 and j == 0) else Q[j, i-1] if j == 0 else Q[j-1, i] if i == 0 else Q[j, i-1] + Q[j-1, i] - Q[j-1, i-1]
            Q[j, i] = p + r[j, i]
    return Q * q + base
