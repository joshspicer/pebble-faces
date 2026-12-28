#pragma once
#include "app.h"
#include "text.h"

// The essentials: a face has one or two quiet spots, and the wearer picks what's in each (core/js/config.js spots).
typedef enum { SPOT_DATE, SPOT_UTC, SPOT_DATE_UTC, SPOT_EVENT, SPOT_NOTHING, SPOT_PICKS } Spot;

// What a spot shows now, cut to `room`: "SAT 26", "18:10Z", "SAT 26 · 18:10Z" (less the time where it doesn't fit) or
// "14:00 Dentist" (the day before it if that isn't today), or a reading the wearer picked in the Pebble app. "" for nothing, or no event
// in the next day.
void spots_text(const State *st, Option spot, Font f, int room, char *out, size_t size);
// Draws it, in the next size down if that says more of an event. True if there was something.
bool spots_draw(GContext *ctx, const State *st, Option spot, Font f, int x, int y, Align align, int room, GColor color);

// What a spot shows on a line, or on two about as long if it's too long for one: how many there are, and in which font.
typedef struct { int count; Font font; char line[2][64]; } SpotLines;
SpotLines spots_lines(const State *st, Option spot, Font f, int room);
