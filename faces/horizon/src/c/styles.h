#pragma once
#include "core/app.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"
#include "core/spots.h"

// Horizon's styles, in the order of the settings page (pkjs/index.js): each draws the whole face, with the fonts its
// `init` loads.
typedef struct { void (*init)(void); void (*draw)(GContext *ctx, const State *st); } Style;
extern const Style kSky, kCalipers, kStation, kTminus;

// A spot of a style that shows the next event its own way already.
static inline bool other_spot(GContext *ctx, const State *st, Option spot, Font f, int x, int y, int room, GColor color) {
  State own = *st;
  own.events_shown = true;
  return spots_draw(ctx, &own, spot, f, x, y, CENTER, room, color);
}

int tminus_ask_every(time_t now); // seconds: a launch about to go is worth asking about more often
