#pragma once
#include <pebble.h>

// How things move while the backlight is on. `ms` is since it came on (State.ms), 0 at rest; each begins from rest, or ends there, and
// any of them can go on for as long as the light does.
#define MOVE_FOR 1000 // ms something takes to arrive

// What's left of the way for something that arrives once and stays: from MOVE_FOR to 0, slower as it gets there; 0 at rest.
int32_t motion_left(int ms);
// How far along something that goes by is, thousandths, taking `lasts` ms, at once and then again every `every` ms: 0 while it's away, and
// at rest. `times` is how often it has been before, if that's wanted.
int motion_pass(int ms, int every, int lasts, int *times);
// A wave with no seam: from -most to most and back in each `period` ms, `lag` (an angle) behind. It swells from nothing at first.
int32_t motion_wave(int ms, int period, int32_t lag, int32_t most);
// There and back: from 0 to `most` in `in` ms, there for `hold`, and back in `out`, gently at each end; 0 before and after.
int32_t motion_nudge(int ms, int in, int hold, int out, int32_t most);
