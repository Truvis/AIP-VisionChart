# Performance

Measured with [`tools/measure.js`](../tools/measure.js) on networks of 25-device sites with addresses, zones,
trunks and labels. Pan, zoom and drag are the median time from an input event to the painted frame; the others
are the duration of the action. Milliseconds, lower is better.

| Shapes | Links | Pan | Zoom | Drag a shape | Drag a zone | Find | Check diagram | Open | Export SVG |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 99 | 16 | 18 | 15 | 15 | 2 | 8 | 82 | 26 |
| 500 | 499 | 19 | 43 | 25 | 22 | 5 | 24 | 285 | 59 |
| 1000 | 999 | 34 | 92 | 42 | 49 | 11 | 58 | 586 | 98 |
| 2000 | 1999 | 62 | 145 | 75 | 70 | 18 | 97 | 1043 | 161 |

The previous version, same script, same machine:

| Shapes | Pan | Zoom | Drag a shape | Drag a zone | Find | Check diagram | Open | Export SVG |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 16 | 18 | 16 | 19 | 2 | 9 | 118 | 32 |
| 500 | 21 | 57 | 30 | 34 | 4 | 25 | 374 | 91 |
| 1000 | 36 | 92 | 51 | 49 | 14 | 48 | 720 | 167 |
| 2000 | 50 | 160 | 67 | 74 | 14 | 98 | 1319 | 208 |

Racks full of patch cords, with 20 switches and panels in each rack (`node measure.js ../dist/visionchart.html cables`). In brackets the
previous version:

| Page | Cables | Drag a device | Drag a rack | Type a name | Export SVG | Open |
|---|---:|---:|---:|---:|---:|---:|
| 2 racks, cords between neighbours | 400 | 31 (36) | 52 (137) | 50 (72) | 29 (145) | 148 (221) |
| 2 racks, all cords criss-cross | 390 | 37 (111) | 155 (313) | 86 (150) | 38 (176) | 250 (463) |
| 6 racks, cords and links | 1260 | 59 (67) | 137 (348) | 133 (209) | 87 (275) | 413 (680) |

The version before that did not lay cables around ports. It was still quicker where all cords cross each other, by about 10 ms per picture
for a device and 25 for a rack.

Conditions: Chromium 159, headless, 1440 × 900, on a 4-core virtual machine **without a GPU**, the mean of two runs (cables: three).
Treat them as a comparison, not as what your computer will do: what remains of pan and zoom is mostly painting,
which a GPU does much faster.

Run it yourself:

```bash
cd tools && npm ci && npx playwright install chromium && npm run measure
```

## What keeps it fast

- **Only changed elements are replaced.** Each shape keeps its DOM element as long as its markup is the same.
- **Pan and zoom touch no shape.** They change one transform. Invisible click areas use a stroke that does not
  scale, so their markup does not depend on the zoom either.
- **A drag redraws what changed.** What moves as a whole, a rack with its devices and cords, is shifted as it is; only the connectors that
  lead out of it are drawn anew. The rest catches up on release.
- **The ways of cables go on from the last ones.** Only where a device or a cable came, went or moved is anything looked up again, and the
  line of a cable is worked out when it is drawn.
- **An export measures what stands at the edge**, because nothing else decides how large the picture is.
- **Lookups by id, zones around a shape and wrapped text** are remembered instead of searched or measured again.

`tools/test/speed.test.js` fails when a 1000-shape page becomes several times slower than this, so a change that
makes work grow with the square of the page is noticed.

## Practical limits

Around 2000 shapes per page stays comfortable on a normal computer. Pages are independent, so larger estates
work best as an overview page with one linked detail page per site. A diagram that outgrows the browser's 5 MB
localStorage moves to IndexedDB by itself; the Docker server accepts 25 MB per diagram unless configured
otherwise.
