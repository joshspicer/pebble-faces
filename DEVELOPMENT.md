# Development

How we build, test and release these. How they should look is in [DESIGN.md](DESIGN.md), and the layout and commands are in the [README](README.md).

## Code

- Clean, tidy, well designed and generic. No cruft.
- No hardcoding when it's possible to avoid it. Il gatto's scenes are a list, not code, so adding one is adding a line.
- Got a question? Call it out, don't guess.
- One repo for all the faces and plugins. What two of them need goes in `core/`.
- The repo is public. No secrets, and nothing personal in the code or the pictures.
- Pebble is moving fast, and we want to be on the cutting edge. Read the [plugin docs](https://developer.repebble.com/guides/plugins/) and the [blog](https://repebble.com/blog) before building something new.

## Plugins

- Build plugins that other people's faces can use too, not only ours: sharable, sustainable, generic.
- A real plugin, not an app. It all goes through the phone.
- If more than one face wants the data, it's probably a plugin. Sectional's map stays in Sectional because nothing else uses it.
- The faces still work without them. Card Stack is the exception, because it has nothing to show without Card Review.
- People add a plugin after the face, and plugins update. The face has to notice both without a restart. Ours didn't at first.
- `plugins/launches` and `plugins/calendar` are held from the store (`HOLD` in `tools/release.py`; `calendar` until its Google OAuth connector is set up).

## Testing

- Full, deep tests every time, and test the UX as hard as the code.
- Look at every picture, not a few. We called Il gatto's good after seeing some of them. Then we drew all 175, and about 25 needed fixing.
- Try the annoying cases: a long event, no event, no phone, an answer that never came (it should try again within a minute), old data, midnight, a clock change, a dim backlight, a plugin that's missing or slow.
- Check it against the real thing. Real Anki caught reviews being counted twice, which our stand-in for it didn't. Runways get checked against the airport's own.
- Make sure the test ran. Three of ours were "passing" because they never finished.
- Mix up the made-up events in screenshots. They were all "Flight lesson" for a while.

## No regressions

- Don't make the existing looks worse. If you touch one, it should come out better.
- Take pictures before and after with the same data, and compare what the phone sends the watch too. If something's different and we can't say why, it doesn't go out.
- If a real watch shows a fault, the last good version goes back up.
- Round Timeline and Pilot Briefing GMT live in their own repos. Be extra careful with those.

## Releasing

- Nothing goes out without a quality control pass. One release went out before its deep test was done. Don't do that again.
- Once it passes, push it and release it, so it gets onto the watch. Don't sit on it. If you're confident, publish.
- Found something broken? Fix it and release that too. Don't just list it.
- Releases go through the GitHub workflow with OIDC, once a listing has that turned on. The first of each, and a listing's text, go by hand (`tools/release.py first` and `text`), because the store refuses those from GitHub.
- The emulator isn't a watch. Say what wasn't tried on a real one.
