# Design

How these faces should look and feel. How we build and release them is in [DEVELOPMENT.md](DEVELOPMENT.md).

Keep it simple, cohesive and well thought out. Less is more, and never over-design it.

## A few faces, lots of modes

- Just a few faces, each with modes you can configure. We had 11 new ones in the store at one point, which was way too many.
- A new look goes into a face as a style, but only if it makes sense there. If it's really its own thing, like Il gatto, it gets its own face.
- Make everything customizable. Every option starts out as the face already looked, so an update never changes it on you. Pattern's low weather is the exception: it's on from the start, because in good weather the face looks as it did.

## The essentials, tastefully

- Every face has a tasteful way to show the stuff that belongs on a watch: status icons, calendar, date, UTC.
- You pick what goes in the spots, from the face's own choices or your Complications list in the Pebble app. A spot can also pick for itself: an event that's near, then cards if any are due, then the date and UTC.
- You say how near an event is, for a spot that picks for itself and for one set to the next event. Farther off than that, a spot set to it is empty.
- An event's time is a little bolder than its name, so you find it first. A long name gets a second line where there's room. Only Pattern does it so far.
- All the faces share one set of status icons. Low battery and no phone show up by themselves.
- If there's nothing to say, hide it. Nobody needs "no rain".

## Make things fit

- Polish it. Nothing cut off, nothing hanging off to the side.
- It's a round screen, and the top and bottom are the narrowest part, so a long event goes where it's wide. This got us on Il gatto, and again on Pattern.
- One thing alone on a line goes in the middle.
- You have to be able to read it at a glance. On a real watch the backlight washes colors out, and dim blue goes first.
- Too busy? Make the extra line a setting, and leave it off. Sectional's airport line is.
- If the picture already says it, drop the word. Pattern doesn't need "downwind" next to a plane that's on downwind.

## Tied to the real world

- Show something relevant: your next event first, then the weather, then whatever fits the time of day.
- Something made for an event, like a scene of the cat's, shows only while the event is on or near. It's gone when the event ends.
- Keep it fresh, even when the same events keep coming up. Scenes are dealt like cards, so you see them all before one comes back.
- Animations are subtle and a bit cute. They run as long as the backlight is on, and stop when it goes off.

## Passive info

- Something new to notice now and then, without doing anything: another runway nearby, another style, another card. Pattern and Sectional can move to an airport nearby. Horizon, La lancetta and Card Stack can take a new style each hour from the ones you tick, and One card a new card. Il gatto has always worked this way, and you pick how often it moves.
- It's slow and random, and you set the options, like how far away "nearby" is.
- A style with nothing to show doesn't get a turn.
- It's off until you turn it on, and it changes on the hour, so nothing jumps while you're looking at it.

## Is it accurate?

- Always cross-check it, the aviation stuff most of all.
- The runway is the one the wind favors. We can't see what the tower is using, so we don't say we can.
- Calm wind doesn't favor a runway. Leave the last one up, not a blank.
- Old data can't look new. We had a 20 hour old temperature showing as the current one.
- Solo limits shows the numbers. It never says go.

## Each one

| | What it is | Keep in mind |
|---|---|---|
| **Il gatto** | A cat, somewhere new each hour, and the Italian for where it is | It's cute, and every scene has to look good (the toothbrush didn't). The Italian is cross-checked. A triple flick shows English for a few seconds |
| **Sectional** | The chart around you, under the time | Dynamic to where you are, and beautiful. Like a moving map, but subtle. Dark after sunset. The ferry routes, runways and beacons are real; the plane and the boats are decoration, and we say so |
| **Pattern** | A plane flying the traffic pattern, one lap an hour | Also cute. The runway and its direction make it livelier. Low weather is one subtle veil over the whole face, not little clouds: fog round the plane, or gray from the top, with gaps if it's broken. It never covers the plane or anything you read |
| **Solo limits** | The wind against your own limits | Shows the worst coming up and the worst nearby. Easy to overdo, so don't |
| **La lancetta** | The Italian face, eight styles | Where the other Italian ideas went |
| **Horizon** | What's next in your day, four styles | Sky, Calipers, Next stop and T-minus |
| **Card Stack** | The Anki cards you have due, four styles | The stack is the cool one. Card Review is required |
| **Card Review** | An app and a plugin: review your cards on the watch | Full fidelity sync. Works from just an imported .apkg too |
| **Airport weather** | A plugin: an airport's report, forecast and what's nearby | Any face can use it, not only ours |
| **Date and Zulu** | A plugin: the date and UTC on one line, written your way | Our faces write it by the watch's clock, so it's never late. Other faces get it as each minute begins |
| **Google Calendar** | A plugin: your Google Calendar via OAuth, polled every minute | Drop-in `calendar/event` source that bypasses iOS calendar fetch, with optional watch timeline pins |

No "Anki" in a title. It's fine in the description.
