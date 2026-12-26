#pragma once
#include <pebble.h>

// Shapes with smooth edges at any position and angle: polygons in 1/16 px, sampled 4 x 4 to a pixel and blended with
// what's behind them (the SDK's own paths snap to whole pixels, which makes a slowly turning hand wobble). Angles
// are TRIG_MAX_ANGLE a turn from 12 o'clock, clockwise.
#define PX 16                       // units to a pixel
#define DEG(d) ((int32_t)((d) * TRIG_MAX_ANGLE / 360))
#define MINUTE_ANGLE(m) (TRIG_MAX_ANGLE * (m) / 60)
typedef struct { int32_t x, y; } Pt;
#define PT(px, py) ((Pt){ (int32_t)((px) * PX), (int32_t)((py) * PX) })
#define MIDDLE PT(130, 130)

// The point r (units) from c at an angle; and p, a shape's own point, turned about its origin and moved to c.
Pt paint_polar(Pt c, int32_t r, int32_t angle);
Pt paint_turn(Pt p, Pt c, int32_t angle);

void paint_fill(GContext *ctx, const Pt *pts, int n, GColor color);
// Several closed rings as one shape, one after the other in `pts`, each up to its `ends`; a hole goes the other way round.
void paint_rings(GContext *ctx, const Pt *pts, const uint16_t *ends, int rings, GColor color);
void paint_line(GContext *ctx, Pt a, Pt b, int32_t width, GColor color);
void paint_disc(GContext *ctx, Pt c, int32_t r, GColor color);
// An oval, rx by ry, turned about its middle.
void paint_oval(GContext *ctx, Pt c, int32_t rx, int32_t ry, int32_t angle, GColor color);
// Part of a ring round c, `width` wide and centred on r, from one angle on to a later one.
void paint_arc(GContext *ctx, Pt c, int32_t r, int32_t from, int32_t to, int32_t width, GColor color);
// A shape's points turned and moved, over a keyline of `key` units (0 for none) that parts it from what's behind.
void paint_shape(GContext *ctx, const Pt *pts, int n, Pt c, int32_t angle, GColor color, int32_t key, GColor key_color);
// n ticks round the middle between two radii, leaving out every `skip`th (0: none), the first at `from`.
void paint_ticks(GContext *ctx, int n, int skip, int32_t from, int32_t r0, int32_t r1, int32_t width, GColor color);

// The frame buffer for glyphs.c and paint_fill: paint_begin, then a pixel at a time, `cover` sixteenths of it.
typedef struct { GBitmap *fb; } Canvas;
Canvas paint_begin(GContext *ctx);
void paint_dot(const Canvas *cv, int x, int y, int cover, GColor color);
void paint_end(GContext *ctx, Canvas *cv);
