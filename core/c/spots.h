#pragma once
#include "app.h"
#include "text.h"

// The essentials: a face has one or two quiet spots, and the wearer picks what's in each (core/js/config.js spots).
typedef enum { SPOT_DATE, SPOT_UTC, SPOT_DATE_UTC, SPOT_EVENT, SPOT_NOTHING, SPOT_PICKS, SPOT_AUTO } Spot;

// What a spot shows now, cut to `room`: "SAT 26", "18:10Z", "SAT 26 · 18:10Z" (smaller, or without the SAT, where it doesn't fit),
// "14:00 Dentist" (the day before it if that isn't today), a reading the wearer picked in the Pebble app, or with SPOT_AUTO whichever
// matters most now: never what the other spot shows. "" for nothing, or no event in the next day or as near as the wearer wants it. Returns the font it's for: f, or a
// smaller one that says more.
Font spots_text(const State *st, Option spot, Font f, int room, char *out, size_t size);
bool spots_draw(GContext *ctx, const State *st, Option spot, Font f, int x, int y, Align align, int room, GColor color); // true if there was something

// What a spot shows on a line, or on two about as long if it's too long for one: how many there are, and in which font.
typedef struct { int count; Font font; char line[2][64]; int time; } SpotLines; // `time`: how much of the first is an event's time, to stand out
SpotLines spots_lines(const State *st, Option spot, Font f, int room);
// The same for one that shows an event, with its time in bold: what it's called goes on after that, and if it's long, on a
// second line with `below` px for it. Cut at the end, unless it's whole in the next font down. None if the spot shows something else.
SpotLines spots_event(const State *st, Option spot, Font f, int room, int below);
// Draws the first or second of those, centered at x.
void spots_line(GContext *ctx, const SpotLines *lines, int i, int x, int y, GColor color, GColor time);
