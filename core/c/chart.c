#include "chart.h"
#include "large.h"

#define AIRPORT_R (5 * PX)
#define DASH (6 * PX)
#define PLAIN_LINE 65             // px between a plain sheet's lines

typedef enum { WATER, HIGH, HIGHER, CLASS_B, CLASS_C, CLASS_D, AIRPORT, LINE } Kind;
typedef struct { Kind kind; int n; const uint8_t *points; } Shape;

// Steps through the shapes: `at` starts at 0. False at the end, or where the bytes make no sense.
static bool next(int *at, Shape *out) {
  int len;
  const uint8_t *shape = large_bytes(&len) + *at;
  if (*at + 3 > len) return false;
  *out = (Shape){ shape[0], shape[1] << 8 | shape[2], shape + 3 };
  *at += 3 + out->n * 2;
  return *at <= len;
}

static int32_t along(int32_t from, uint8_t n) { return from + n * CHART_SIDE * PX / 255; }
static Pt point(Pt corner, const Shape *s, int i) {
  return (Pt){ along(corner.x, s->points[2 * i]), along(corner.y, s->points[2 * i + 1]) };
}

// Everything of one kind, filled as one shape.
static void fill(GContext *ctx, Pt corner, Kind kind, GColor color, Pt *room, uint16_t *ends) {
  Shape s;
  int n = 0, rings = 0;
  for (int at = 0; next(&at, &s);) {
    if (s.kind != kind) continue;
    for (int i = 0; i < s.n; i++) room[n++] = point(corner, &s, i);
    ends[rings++] = n;
  }
  if (rings) paint_rings(ctx, room, ends, rings, color);
}

static void outline(GContext *ctx, Pt corner, const Shape *s, int32_t width, bool dashed, GColor color) {
  int32_t gone = 0; // along the dashes
  for (int i = 0; i < s->n; i++) {
    Pt a = point(corner, s, i), b = point(corner, s, (i + 1) % s->n);
    uint8_t ax = s->points[2 * i], ay = s->points[2 * i + 1], bx = s->points[2 * ((i + 1) % s->n)], by = s->points[2 * ((i + 1) % s->n) + 1];
    // The side of the chart closes an outline that runs off it; it isn't part of one.
    if ((ax == bx && (ax == 0 || ax == 255)) || (ay == by && (ay == 0 || ay == 255))) continue;
    if (!dashed) {
      paint_line(ctx, a, b, width, color);
      continue;
    }
    int32_t dx = b.x - a.x, dy = b.y - a.y, length = abs(dx) > abs(dy) ? abs(dx) + abs(dy) * 3 / 8 : abs(dy) + abs(dx) * 3 / 8;
    for (int32_t from = 0; from < length;) {
      int32_t to = from + DASH - gone % DASH;
      if (to > length) to = length;
      if (gone / DASH % 2 == 0) {
        paint_line(ctx, (Pt){ a.x + dx * from / length, a.y + dy * from / length }, (Pt){ a.x + dx * to / length, a.y + dy * to / length }, width, color);
      }
      gone += to - from;
      from = to;
    }
  }
}

static void airport(GContext *ctx, Pt c, int heading, bool tower) {
  Pt end = paint_polar((Pt){ 0, 0 }, AIRPORT_R - PX, DEG(heading));
  paint_disc(ctx, c, AIRPORT_R, tower ? GColorVeryLightBlue : GColorFashionMagenta);
  if (heading < 180) paint_line(ctx, (Pt){ c.x - end.x, c.y - end.y }, (Pt){ c.x + end.x, c.y + end.y }, 3 * PX / 2, GColorWhite);
}

static void across(GContext *ctx, bool parallel, int32_t at) {
  graphics_context_set_fill_color(ctx, GColorLightGray);
  graphics_fill_rect(ctx, parallel ? GRect(0, at / PX, PBL_DISPLAY_WIDTH, 1) : GRect(at / PX, 0, 1, PBL_DISPLAY_HEIGHT), 0, GCornerNone);
}

void chart_draw(GContext *ctx, Pt corner) {
  int len;
  large_bytes(&len);
  Pt *room = large_id() ? malloc(len / 2 * sizeof(Pt)) : NULL;
  uint16_t *ends = room ? malloc(len / 3 * sizeof(uint16_t)) : NULL;
  graphics_context_set_fill_color(ctx, ends ? GColorMintGreen : GColorPastelYellow);
  graphics_fill_rect(ctx, GRect(0, 0, PBL_DISPLAY_WIDTH, PBL_DISPLAY_HEIGHT), 0, GCornerNone);
  if (ends) {
    Shape s;
    fill(ctx, corner, HIGH, GColorPastelYellow, room, ends);
    fill(ctx, corner, HIGHER, GColorWhite, room, ends);
    fill(ctx, corner, WATER, GColorCeleste, room, ends);
    for (int at = 0; next(&at, &s);) if (s.kind == LINE) across(ctx, s.points[0], along(s.points[0] ? corner.y : corner.x, s.points[1]));
    for (int at = 0; next(&at, &s);) {
      if (s.kind == WATER) outline(ctx, corner, &s, PX, false, GColorPictonBlue);
      if (s.kind == CLASS_B) outline(ctx, corner, &s, 2 * PX, false, GColorVividCerulean);
      if (s.kind == CLASS_C) outline(ctx, corner, &s, 2 * PX, false, GColorRichBrilliantLavender);
      if (s.kind == CLASS_D) outline(ctx, corner, &s, 3 * PX / 2, true, GColorVeryLightBlue);
    }
    for (int at = 0; next(&at, &s);) if (s.kind == AIRPORT) airport(ctx, point(corner, &s, 0), s.points[2], s.points[3]);
  } else {
    for (int i = 1; i < 4; i++) {
      across(ctx, true, i * PLAIN_LINE * PX);
      across(ctx, false, i * PLAIN_LINE * PX);
    }
  }
  free(room);
  free(ends);
}
