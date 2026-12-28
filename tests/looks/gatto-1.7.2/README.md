# Il gatto 1.7.2: the plane without its wing

The plane has no flat red wing on top. The cat sits on the cabin roof instead of the wing, and in the window it's slightly smaller, so
its ears stay under the roof. The last good version before this is 1.7.1.

Before (1.7.1):

![On the plane, sitting and lying, behind it, and in flight, with the wing](before.png)

After (1.7.2):

![The same four without it](after.png)

Looked at, in the emulator:

- On the plane (sitting, lying), behind it and in flight, with each verb the decks use there, in clear weather, rain, snow, at night, on a rainy night and
  in a scarf at night.
- Those four moving, a frame every 0.1 s, long enough for everything the cat does in that pose. In flight, nothing that moves touches
  the roof.
- The packed data: only `aereo` and `cielo` and the cat's place in `aereo.su` and `cielo` differ from 1.7.1. The other 105 pictures and
  165 places are the same to the byte, and so are the decks.

Not looked at:

- A real watch or phone.
- The other scenes, drawn again: their data and the code that draws them haven't changed.
- These scenes with their line in English: the words haven't changed.
- `ala`, under the wing, is a picture of the wing and stays as it was.
