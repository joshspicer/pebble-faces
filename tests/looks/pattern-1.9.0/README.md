# Pattern 1.9.0: low visibility and low ceiling

Fog when the visibility is under the limit the wearer picks, and clouds when the ceiling is. Step 1 is under the limit, 2 is half of it or
less, 3 a quarter or less. Both are off until they're picked. The last good version before this is 1.8.1.

Before (1.8.1), with the same data:

![Twelve scenes, all clear](before.png)

After (1.9.0):

![The same, with fog, clouds and both](after.png)

Round the lap with both at their lowest, left and right traffic in turn:

![Every fifth minute](lap.png)

Looked at, in the emulator:

- Every minute of the lap in fog, in clouds and in both, 180 pictures: left and right traffic, still and moving, with no event, a short one
  and one on two lines, inside the lap and under it. By pixel, nothing of the plane, the time, the event, the bottom line, the windsock or,
  in clouds, the runway and its number is covered.
- 78 scenes that aren't low are the same as in 1.8.1, pixel for pixel, and again with what 1.8.1's phone side sends.
- Day and night, the next hour's airport with its own weather, a four-letter code, a calm, no number, a report a minute either side of too
  old, 9 s of movement, and the pictures made dim and washed out.
- The settings page, and the whole face with the day's real reports: fog and clouds at KOKC and KTUL, neither at KSFO.
- `tests/low.test.js` tries each limit and just under it, metres, missing values, the plugin's airport, one nearby and the next hour's.

A frame with both takes the emulator about 2.5 times as long as a clear one, and a third of the time there is.

Not looked at:

- A real watch or phone: the colors on its screen, how smoothly it moves and what that takes of the battery.
