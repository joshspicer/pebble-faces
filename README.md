# Pebble faces

Watch faces for Pebble Round 2 (gabbro, 260 × 260), each its own app with its own store listing, on one small core.

- `faces/<face>/`: a face. `src/c/face.c` draws it, `src/pkjs/index.js` says what it needs from the phone (a face that
  needs nothing has none), `fonts.txt` the fonts it brings, `description.txt` and `screenshots/` its listing.
- `core/c/`: the watch side. `app.c` runs a face (the minute tick, the phone, the wrist gesture), `data.c` keeps what the
  phone sent, `text.c` places the watch's own fonts, `glyphs.c` draws a face's, `paint.c` smooth shapes, `icons.c` status icons.
- `core/js/`: the phone side. `phone.js` gathers what a face needs, from sources that need no account, and sends it.
- Each face links to both (`src/c/core`, `src/pkjs/core`).

`icons.c` and `icons.h` are the same files as in [Pilot Briefing GMT](https://github.com/joshspicer/pebble-round-pilot-gmt)
and [Round Timeline](https://github.com/joshspicer/pebble-round-timeline).

## What a report does and doesn't say

An airport's report counts for 75 minutes: they come hourly. After that a face drops what it said (the wind, the category, the
altimeter setting) and keeps only which airport it is. The airport is the one in the settings, or the nearest that reports. The
runway is the one the wind favours; the tower may have another in use. Crosswinds are in the gusts, if there are any. No face
has a crosswind or wind limit of its own: only the wearer can enter one.

## Work on one

```bash
python3 tools/new.py <face> "<Name>" [report] [events] [sun] [weather] [settings] [<domain>]   # start it, or update package.json
python3 tools/glyphs.py <face>       # draw its fonts (needs skia-python and numpy)
cd faces/<face> && pebble build && pebble install --emulator gabbro
for t in tests/*.test.js; do node $t; done
python3 tools/release.py <face>      # to the store, signed in with `pebble login`
```

The fonts in `fonts/` are under the SIL Open Font License, each beside its licence.
