# Pattern 1.10.0: low weather as a veil over the face

The little clouds of 1.9.0 are gone. Under a low ceiling a gray veil comes down from the top, even for an overcast and with gaps for a
broken one. In low visibility, or with the sky obscured, fog closes in on the plane. It starts on, at 3 miles and 1,000 ft. Its strength,
the runway lights, the beacon and a sky cover ring (off) are settings. The last good version before this is 1.9.0, and 1.8.1 has no low
weather.

![Each at each strength, both together, the ring, at night, without lights, not low, and with an old report](after.png)

Round the lap: overcast (o), broken (b), fog (f) and both (x):

![Eight minutes of the lap in each](lap.png)

Looked at, in the emulator:

- Every minute of the lap in overcast, broken, fog and both, 240 pictures: left and right traffic, still and moving, with no event, a short
  one and one on two lines, inside the lap and under it. By pixel, none of the letters, the time or the windsock changes, or what's right
  beside them.
- 78 scenes that aren't low are the same as in 1.8.1, pixel for pixel.
- Light, medium and heavy of each, obscured too; the ring of each, with a full bottom line, a long event and a windsock straight across;
  lights and beacon on and off; day and night; the next hour's airport with its own weather; a report a minute either side of too old; what
  1.9.0 left on the watch; 12 s of movement; and the pictures made dim and washed out.
- The settings page, with the limits on and off, and the whole face, as it comes, with the day's real reports: obscured at KOVE, broken at
  KHBR and overcast at KBIS.
- `tests/low.test.js` tries each limit and just under it, which layer counts, missing values, settings saved before, the plugin's airport,
  one nearby and the next hour's.

With both, a frame takes the emulator some 30 ms of the 70 there are, against 10 when it's clear.

Not looked at:

- A real watch or phone: how the gray looks on its screen, how smoothly it moves and what that takes of the battery.
