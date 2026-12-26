#pragma once
#include <pebble.h>
#include "paint.h"
#include "text.h"

// Fonts a face brings, as bitmaps drawn ahead of time (tools/glyphs.py) at the sizes and for the letters it uses. The
// SDK's own custom fonts can't be as large, be turned, or say where their ink is.
typedef struct Glyphs Glyphs;

// Loads one (a raw resource); it stays until glyphs_unload.
const Glyphs *glyphs_load(uint32_t resource);
void glyphs_unload(void);

GSize glyphs_size(const Glyphs *g, const char *s); // of the ink
// Text whose ink is centred on y, and on x or beside it.
void glyphs_draw(GContext *ctx, const Glyphs *g, const char *s, int x, int y, Align align, GColor color);
// The same, sitting on a baseline.
void glyphs_on(GContext *ctx, const Glyphs *g, const char *s, int x, int baseline, Align align, GColor color);
// Centred on y, with a keyline.
void glyphs_keyed(GContext *ctx, const Glyphs *g, const char *s, int x, int y, Align align, GColor color, GColor key);
// Text centred on c and turned, its edges smooth.
void glyphs_turned(GContext *ctx, const Glyphs *g, const char *s, Pt c, int32_t angle, GColor color);
