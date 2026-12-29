# Il gatto 1.8.0: the wing from the front, and nothing of an event once it's over

Under the wing, the plane is seen from the front and the cat's by the wingtip, not in front of the propeller. `tools/scenes.py` now stops
if a scene has the cat in front of one. A scene made for an event shows while the event is on, or before it when it's near: as near as
the settings say, three hours at most. The last good version before this is 1.7.2.

Before (1.7.2); the last one is half an hour after a flight ended:

![Under the wing, sitting, lying and asleep, and the plane still there after a flight](before.png)

After (1.8.0):

![The same, and an ordinary scene after the flight](after.png)

Looked at, in the emulator:

- Under the wing, in each pose and with each verb there, in clear weather, rain, snow, at night, on a rainy night and in a scarf at
  night. It's clear of the text and the rim.
- Each pose moving, a frame every 0.1 s, long enough for everything the cat does in it. It never touches the plane.
- The packed data: of the pictures only `ala` differs from 1.7.2, and of the places only `ala.sotto`.
- `tests/moments.test.js` tries the second before and after each edge of an event with every setting, a short event, one with no length,
  a long one, one right after another and a changed setting.

What the settings do on the face is in `../event-is-near/`.

Not looked at:

- A real watch or phone.
- The other scenes, drawn again: their data and the code that draws them haven't changed.
