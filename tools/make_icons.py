# Draws the app icon (white "K" on the accent color) as PNG without external libraries.
import math, struct, sys, zlib

def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)

def icon(size, maskable):
    bg, fg = (0x33, 0x40, 0xC9), (0xFF, 0xFF, 0xFF)
    s = size / 100.0
    pad = 0 if maskable else 0  # full-bleed square; iOS and Android round the corners themselves
    k = 0.8 if maskable else 1.0  # keep the glyph inside the maskable safe zone
    c = 50
    segs = [((38, 28), (38, 72)), ((38, 52), (62, 28)), ((44, 47), (63, 72))]
    segs = [tuple(((x - c) * k + c, (y - c) * k + c) for x, y in sg) for sg in segs]
    w = 9 * k
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            # 4x supersampling for smooth edges
            d = min(seg_dist((x + 0.5) / s, (y + 0.5) / s, *a, *b) for a, b in segs) - w / 2
            if abs(d) > 1 / s:  # far from an edge: no smoothing needed
                row += bytes(bg if d > 0 else fg)
                continue
            hits = 0
            for sy in (0.125, 0.375, 0.625, 0.875):
                for sx in (0.125, 0.375, 0.625, 0.875):
                    px, py = (x + sx) / s, (y + sy) / s
                    if any(seg_dist(px, py, *a, *b) <= w / 2 for a, b in segs):
                        hits += 1
            a = hits / 16
            row += bytes(round(bg[i] * (1 - a) + fg[i] * a) for i in range(3))
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

out = sys.argv[1]
for name, size, maskable in [('icon-192.png', 192, False), ('icon-512.png', 512, False),
                             ('maskable-512.png', 512, True), ('apple-touch-icon.png', 180, False)]:
    open(f'{out}/{name}', 'wb').write(icon(size, maskable))
if len(sys.argv) > 2:  # the iOS app uses the same icon
    open(sys.argv[2], 'wb').write(icon(1024, False))
