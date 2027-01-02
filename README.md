# Pebble faces

Watch faces for Pebble Round 2 (gabbro, 260 × 260), each its own app with its own store listing, on one small core.

[DESIGN.md](DESIGN.md) is how they should look and feel, and [DEVELOPMENT.md](DEVELOPMENT.md) is how they're built and released.

- `faces/<face>/`: a face. `src/c/face.c` draws it, `src/pkjs/index.js` says what it needs from the phone, `fonts.txt` the fonts it brings, `description.txt` and `screenshots/` its listing.
- `core/c/`: the watch side. `app.c` runs a face (the minute tick, the phone, the wrist gesture), `data.c` keeps what the
  phone sent, `text.c` places the watch's own fonts, `glyphs.c` draws a face's, `paint.c` smooth shapes, `icons.c` status icons,
  `spots.c` the essentials (the date, UTC, the next event, the wearer's complications, or whichever of
  them matters most now) in the spots a face has for them, `motion.c` what moves while the backlight is on and `still.c` what doesn’t, drawn once.
- `core/js/`: the phone side. `phone.js` gathers what a face needs, from sources that need no account, and sends it.
- Every face has the same settings for its essentials (`core/js/config.js` `essentials`), with defaults that need no
  setting up. One with more than one style has them first (`style`).
- `faces/gatto/` keeps its scenes as data. `props.txt` draws each thing and says where the cat can be with it, `decks.txt` says
  which go with what's on, and `tools/scenes.py` makes the Italian by rule and packs them. A line whose words `tools/italian.py`
  hasn't confirmed (`italian.txt`) isn't packed. Each noun has its English beside it, for three flicks of the wrist; `tools/english.py`
  checks that the same way (`english.txt`), and a scene without any stops the packing. To add a scene, write it there and run all
  three; no code changes.
- `core/js/moments.js` picks what shows when, for any face: an event that's on or near by its topic (`topics.js`, keyword lists to extend),
  then the weather, the time of day and the season, then wandering, from shuffled decks. Titles are matched on the phone.
  `node tests/moments.test.js list` prints a month of it.
- `plugins/<plugin>/`: data any face or app can read, not only these ([Pebble plugins](https://developer.repebble.com/guides/plugins/)).
  `src/plugin/index.js` answers for it; `tools/plugin.js` makes the one script and settings page a plugin is. `plugins/anki/` is also an
  app on the watch, to review the cards it serves (`core/js/cards.js` is their shape).
- `plugins/anki/src/plugin/` has the cards from one of two places, and who asks can't tell which. With a deck imported to the phone,
  `package.js` reads the `.apkg` file (`zip.js`, `fzstd.js`, `sqlite.js`, `template.js`), `store.js` keeps it and `phone.js` studies it,
  each card next when Anki's own scheduler would have it (`schedule.js`, `fsrs.js`). With Anki on a computer, `anki.js` has Anki sync,
  gives it the grades and reads what's due, through [AnkiConnect](https://git.sr.ht/~foosoft/anki-connect) (`connect.js`). What was studied on the
  phone before goes to Anki too, each review once and at its own time.
- `plugins/zulu/` writes the date and UTC the way the wearer likes. It answers other faces as each minute begins; ours get the format
  (`core/js/clock.js`) and write it by the watch's clock (`core/c/clock.c`). `tests/zulu.test.js` is its looks, time zones and timing.
- `plugins/calendar/` serves `calendar/event` directly from Google Calendar through Google OAuth (`Pebble.oauth`) and incremental
  `syncToken` polling every minute, bypassing iOS calendar fetch, with optional watch timeline pins (`Pebble.insertTimelinePin`).
  `tests/calendar.test.js` tests OAuth refresh, incremental sync, all-day/declined/recurring events, and timeline pin diffing.
- `plugins/anki/addon/` is a small add-on for Anki, to copy into its add-ons folder (Tools, Add-ons, View Files) as `card_review`.
  With it, the cards come in the order Anki itself would show them, a grade given away from the computer counts from when it was
  given, and one Anki already has can be taken back. Without it, `connect.js` works the order out from each deck's own counts, and a
  grade counts from when it arrives.
- `tests/deck.test.js` compares the plugin with Anki: `tests/decks/make.py` has Anki make the packages, and say what's in them and what it
  does with hundreds of answers. `tests/tree.test.js` does the same for decks inside decks (`tree.py`), and `tests/grades.test.js` is
  what becomes of a grade: sent once, held, refused or taken back. `tests/plugin.js` is the phone they run on, `tests/anki.js` the
  computer. `tests/addon_test.py` tests the add-on, with the Python inside Anki and collections of its own.
- `tests/looks/` has pictures of the cards that are hardest to show (`node tests/anki.js 8767 signs`, or `long`), in the review app
  (`app.png`), One card (`card.png`, `long.png`) and after a flick in the other styles, which is the same in each (`flicked.png`): words
  longer than a line, signs the watch's fonts don't have, and more lines than fit.
  `gatto-1.7.2/` has Il gatto's plane before and after it lost its wing, `gatto-1.8.0/` the wing the cat's under and what shows once an
  event is over, and `event-is-near/` each face with its next event near and farther off. Each says what was checked.

  In the review app, the middle button shows the answer; then up is Good, down is Again, and the middle one swaps in Easy and Hard.
  After a grade, up on the next question takes it back.

  ![A question](plugins/anki/screenshots/gabbro_1.png) ![Its answer](plugins/anki/screenshots/gabbro_2.png)
  ![Easy and Hard](plugins/anki/screenshots/gabbro_3.png) ![The next, with Undo](plugins/anki/screenshots/gabbro_4.png)
  ![Done](plugins/anki/screenshots/gabbro_5.png)
- `core/js/airport.js` is an airport's weather: its report, the worst of each hour of its forecast, and the reports near it. A face
  runs it itself, or reads the same from `plugins/airport/` if the wearer has that (`core/js/source.js` is how it looks on the way);
  the airport and the limits in the face's own settings come first.
- `core/js/traffic.js` says which way each runway's pattern turns, for US airports that report. `tools/traffic.py` makes it from the FAA's
  28-day data: run it before a release of `faces/pattern/` or `plugins/airport/`.
- `core/js/metar.js` also says how far a report is under the wearer's limits for visibility and ceiling, in three steps (`low`), and
  whether that ceiling is broken, overcast or obscured, for a face that asks with `needs.low`. Pattern's veil comes from that (`faces/pattern/src/c/low.c`, `tests/low.test.js`).
- `core/js/deal.js` deals at random, everything once before any comes again, for a face that changes by itself on the hour (`hourly`).
- `core/js/follow.js` keeps a face with a plugin's source: found when the plugin is added later, again after its update, and given up when
  it's removed.
- `core/js/chart.js` draws up a small aeronautical chart of where the wearer is, from open data ([DATA.md](DATA.md)), as outlines in at
  most 2 KB: `tiles.js` and `png.js` read the sources, `outline.js` traces them. `core/c/chart.c` keeps and draws it.
  `faces/sectional/src/pkjs/following.js` keeps one under the wearer: a new one only once they've gone some way
  (`core/js/travel.js` knows how far, how fast and where they stopped). What's alive on it is `faces/sectional/src/c/life.c`: the ferries' real
  routes and the places for ripples come with the chart (`core/js/paths.js`), the weather and the sun from `sky.js`.
- The styles of a face can take turns, one an hour (`config.style`, `core/js/deal.js`). `idle` in its `index.js` says which have nothing to show.
- `faces/horizon/` has four styles: `sky.c`, `calipers.c`, `station.c` (Next stop) and `tminus.c`, whose launches
  come from `plugins/launches/` if the wearer has that, or else from the same schedule (`core/js/launches.js`, for both). Sky's weather and moon come by the hour from `skies.js` and `moon.js`; `kinds.js` gives an event's
  topic its color in Calipers and Next stop.
- `faces/lancetta/` has eight styles, a file each (`styles.h`), and Carta's deck, `cards.txt`. `decks.txt` says which
  verbs, cards and foods go with an event's topic, the weather or the season; `src/pkjs/words.js` deals them. `tools/cards.py` packs both.
- `faces/anki/` has four styles of what's due in Anki, a file each (`styles.h`), and reads the cards from `plugins/anki/`: it needs that
  plugin. `study.js` puts what the watch needs in 255 bytes. `core/c/cards_draw.c` lays out a card, for the face and the app.
  In the store they're Card Stack and Card Review.

  ![The stack](faces/anki/screenshots/gabbro_1.png) ![One card](faces/anki/screenshots/gabbro_2.png)
  ![Sixty](faces/anki/screenshots/gabbro_3.png) ![Heatmap](faces/anki/screenshots/gabbro_4.png)
  ![The stack with nothing due](faces/anki/screenshots/gabbro_6.png)
- Each face links to both (`src/c/core`, `src/pkjs/core`).

`icons.c` and `icons.h` are the same files as in [Pilot Briefing GMT](https://github.com/joshspicer/pebble-round-pilot-gmt)
and [Round Timeline](https://github.com/joshspicer/pebble-round-timeline).

## What a report does and doesn't say

An airport's report counts for 75 minutes: they come hourly. After that a face drops what it said (the wind, the category, the
altimeter setting) and keeps only which airport it is. The airport is the one in the settings, or the nearest that reports. Crosswinds
are in the gusts, if there are any, on the runway the wind favours; the tower may have another in use. No face has a crosswind
or wind limit of its own: only the wearer can enter one. A forecast's hour is the worst of what it says may happen in it, passing
(TEMPO) and only likely (PROB) changes included; Solo limits drops one that should have been replaced, after seven hours.

## Work on one

```bash
python3 tools/new.py <face> "<Name>" [report] [events] [sun] [weather] [chart] [cards] [settings] [<domain>]   # start it, or update package.json
python3 tools/glyphs.py <face>       # draw its fonts (needs skia-python and numpy)
python3 tools/pictures.py <face> <style>=<screenshot.png>...   # its styles' pictures, for the settings page (needs Pillow)
cd faces/<face> && pebble build && pebble install --emulator gabbro
for t in tests/*.test.js; do node $t; done
```

## Releases

Bump `version` in a face's or plugin's `package.json` (`major.minor.0`) and push to main: the workflow
(`.github/workflows/publish.yml`) puts it on the Pebble appstore and tags it `<face>-<version>`, or `plugin-<plugin>-<version>`, with a
GitHub release. It signs in with GitHub's OIDC token, which the appstore trusts once an app has "Publish from GitHub Actions" turned on in the
[dashboard](https://developer.repebble.com/dashboard) for this repo, `publish.yml` and main. Nothing is stored. Each run says whether the
store lets it in, and which listings it sees. `[skip ci]` in a commit's message pushes it without a run.

A workflow can't make a listing or change its text. Those are by hand, signed in with `pebble login`:

```bash
python3 tools/release.py first <face>   # the first release of one (or plugin-<plugin>)
python3 tools/release.py text <face>    # its name and description.txt, whenever they change
```

`tests/release_test.py` checks what would be sent, and sends nothing.

## License

[Apache 2.0](LICENSE), © 2026 Josh Spicer: use it, change it and pass it on, with the credit in [NOTICE](NOTICE). It covers the code and
drawings made here. These stay under their own terms:

| What | Whose | Terms |
|---|---|---|
| `fonts/`, and the letters drawn from them in `faces/*/resources/` | Each font's authors | SIL Open Font License, beside each font |
| `plugins/anki/src/plugin/fzstd.js` | Arjun Barrett | MIT, in the file |
| `wscript`, and what `plugins/wscript` has of it | Pebble Technology, from [pebble-tool](https://github.com/coredevices/pebble-tool) | [MIT](https://github.com/coredevices/pebble-tool/blob/main/LICENSE) |
| `core/js/traffic.js` | The FAA | US government, public domain |
| `core/js/iata.js` | [OurAirports](https://ourairports.com/data) | Public domain |
| Maps and ground, also where a screenshot shows them, and other data the phone asks for | Their sources | [DATA.md](DATA.md), or each source's own |
