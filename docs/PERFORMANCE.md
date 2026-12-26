# Performance

Measured with [`tools/measure.js`](../tools/measure.js) on networks of 25-device sites with addresses, zones,
trunks and labels. Pan, zoom and drag are the median time from an input event to the painted frame; the others
are the duration of the action. Milliseconds, lower is better.

| Shapes | Links | Pan | Zoom | Drag a shape | Drag a zone | Find | Check diagram | Open | Export SVG |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 99 | 16 | 17 | 15 | 16 | 2 | 7 | 74 | 23 |
| 500 | 499 | 16 | 29 | 16 | 21 | 4 | 18 | 265 | 63 |
| 1000 | 999 | 16 | 54 | 30 | 36 | 8 | 40 | 470 | 98 |
| 2000 | 1999 | 36 | 116 | 50 | 52 | 11 | 81 | 925 | 179 |

The previous version, same script, same machine:

| Shapes | Pan | Zoom | Drag a shape | Drag a zone | Find | Check diagram | Open | Export SVG |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 17 | 17 | 17 | 16 | 2 | 6 | 65 | 8 |
| 500 | 16 | 26 | 17 | 17 | 11 | 20 | 210 | 20 |
| 1000 | 18 | 55 | 23 | 29 | 6 | 37 | 415 | 32 |
| 2000 | 38 | 108 | 62 | 51 | 11 | 82 | 852 | 58 |

Panning, zooming and dragging are nearly as fast as before. Opening takes a tenth to a quarter longer, and an SVG three times as long,
because the ways of the cables and the places of their labels are worked out for the file as well. Single measurements on a busier machine:
typing a name on a page with 1000 shapes and 500 cables took 66 ms per picture instead of 33, dragging a rack with 40 devices and 400 patch
cords 142 instead of 74, and a single device in it 33 instead of 23.

Conditions: Chromium 159, headless, 1440 × 900, on a 4-core virtual machine **without a GPU**, the mean of two runs.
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
