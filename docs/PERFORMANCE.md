# Performance

Measured with [`tools/measure.js`](../tools/measure.js) on networks of 25-device sites with addresses, zones,
trunks and labels. Pan, zoom and drag are the median time from an input event to the painted frame; the others
are the duration of the action. Milliseconds, lower is better.

| Shapes | Links | Pan | Zoom | Drag a shape | Drag a zone | Find | Check diagram | Open |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 99 | 16 | 17 | 16 | 17 | 1 | 6 | 89 |
| 500 | 499 | 16 | 40 | 13 | 18 | 3 | 25 | 282 |
| 1000 | 999 | 22 | 102 | 30 | 32 | 3 | 39 | 491 |
| 2000 | 1999 | 46 | 148 | 47 | 48 | 6 | 109 | 877 |

The previous version, same script, same machine:

| Shapes | Pan | Zoom | Drag a shape | Drag a zone | Find | Check diagram | Open |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 31 | 37 | 41 | 27 | 8 | 7 | 80 |
| 500 | 147 | 162 | 136 | 117 | 94 | 121 | 413 |
| 1000 | 307 | 268 | 275 | 295 | 206 | 279 | 729 |
| 2000 | 724 | 738 | 692 | 819 | 929 | 934 | 1816 |

Conditions: Chromium 159, headless, 1440 × 900, on a 4-core virtual machine **without a GPU**, one run each.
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
- **A drag redraws what moved** and the connectors attached to it. The rest catches up on release.
- **Lookups by id, zones around a shape and wrapped text** are remembered instead of searched or measured again.

`tools/test/speed.test.js` fails when a 1000-shape page becomes several times slower than this, so a change that
makes work grow with the square of the page is noticed.

## Practical limits

Around 2000 shapes per page stays comfortable on a normal computer. Pages are independent, so larger estates
work best as an overview page with one linked detail page per site. A diagram that outgrows the browser's 5 MB
localStorage moves to IndexedDB by itself; the Docker server accepts 25 MB per diagram unless configured
otherwise.
