#include "chart.h"
#include "large.h"

#define AIRPORT_R (5 * PX)
#define DASH (6 * PX)
#define PLAIN_LINE 65             // px between a plain sheet's lines

// By day, and by night.
typedef struct { uint8_t land, high, higher, water, shore, b, c, d, grid, plain, edge, vfr, mvfr, ifr, lifr, none; } Palette;
static const Palette kPalettes[2] = {
  { GColorMintGreenARGB8, GColorPastelYellowARGB8, GColorWhiteARGB8, GColorCelesteARGB8, GColorPictonBlueARGB8, GColorVividCeruleanARGB8,
    GColorRichBrilliantLavenderARGB8, GColorVeryLightBlueARGB8, GColorLightGrayARGB8, GColorPastelYellowARGB8, GColorWhiteARGB8,
    GColorIslamicGreenARGB8, GColorBlueMoonARGB8, GColorRedARGB8, GColorFashionMagentaARGB8, GColorDarkGrayARGB8 },
  { GColorDarkGreenARGB8, GColorArmyGreenARGB8, GColorDarkGrayARGB8, GColorOxfordBlueARGB8, GColorCobaltBlueARGB8, GColorVividCeruleanARGB8,
    GColorPurpureusARGB8, GColorPictonBlueARGB8, GColorDarkGrayARGB8, GColorOxfordBlueARGB8, GColorBlackARGB8,
    GColorGreenARGB8, GColorPictonBlueARGB8, GColorSunsetOrangeARGB8, GColorShockingPinkARGB8, GColorLightGrayARGB8 },
};
#define COLOR(c) ((GColor){ .argb = look->c })

bool chart_next(int *at, ChartShape *out) {
  int len;
  const uint8_t *shape = large_bytes(&len) + *at;
  if (*at + 3 > len) return false;
  *out = (ChartShape){ shape[0], shape[1] << 8 | shape[2], shape + 3 };
  *at += 3 + out->n * 2;
  return *at <= len;
}

static int32_t along(int32_t from, uint8_t n) { return from + n * CHART_SIDE * PX / 255; }
Pt chart_point(Pt corner, const ChartShape *s, int i) {
  return (Pt){ along(corner.x, s->points[2 * i]), along(corner.y, s->points[2 * i + 1]) };
}

// Everything of one kind, filled as one shape.
static void fill(GContext *ctx, Pt corner, ChartKind kind, GColor color, Pt *room, uint16_t *ends) {
  ChartShape s;
  int n = 0, rings = 0;
  for (int at = 0; chart_next(&at, &s);) {
    if (s.kind != kind) continue;
    for (int i = 0; i < s.n; i++) room[n++] = chart_point(corner, &s, i);
    ends[rings++] = n;
  }
  if (rings) paint_rings(ctx, room, ends, rings, color);
}

static void outline(GContext *ctx, Pt corner, const ChartShape *s, int32_t width, bool dashed, GColor color) {
  int32_t gone = 0; // along the dashes
  for (int i = 0; i < s->n; i++) {
    Pt a = chart_point(corner, s, i), b = chart_point(corner, s, (i + 1) % s->n);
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

static GColor flying(char category, const Palette *look) {
  switch (category) {
    case 'V': return COLOR(vfr);
    case 'M': return COLOR(mvfr);
    case 'I': return COLOR(ifr);
    case 'L': return COLOR(lifr);
    default: return COLOR(none);
  }
}

static void airport(GContext *ctx, Pt c, const ChartShape *s, char category, const Palette *look) {
  int heading = s->points[2];
  Pt end = paint_polar((Pt){ 0, 0 }, AIRPORT_R - PX, DEG(heading));
  if (category) paint_disc(ctx, c, AIRPORT_R + PX, COLOR(edge));
  paint_disc(ctx, c, AIRPORT_R, category ? flying(category, look) : s->points[3] & CHART_TOWER ? GColorVeryLightBlue : GColorFashionMagenta);
  if (heading < 180) paint_line(ctx, (Pt){ c.x - end.x, c.y - end.y }, (Pt){ c.x + end.x, c.y + end.y }, 3 * PX / 2, category ? COLOR(edge) : GColorWhite);
}

static void across(GContext *ctx, bool parallel, int32_t at, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, parallel ? GRect(0, at / PX, PBL_DISPLAY_WIDTH, 1) : GRect(at / PX, 0, 1, PBL_DISPLAY_HEIGHT), 0, GCornerNone);
}

void chart_draw(GContext *ctx, Pt corner, ChartLook how) {
  const Palette *look = &kPalettes[how.dark];
  int len;
  large_bytes(&len);
  Pt *room = large_id() ? malloc(len / 2 * sizeof(Pt)) : NULL;
  uint16_t *ends = room ? malloc(len / 3 * sizeof(uint16_t)) : NULL;
  graphics_context_set_fill_color(ctx, ends ? COLOR(land) : COLOR(plain));
  graphics_fill_rect(ctx, GRect(0, 0, PBL_DISPLAY_WIDTH, PBL_DISPLAY_HEIGHT), 0, GCornerNone);
  if (ends) {
    ChartShape s;
    fill(ctx, corner, CHART_HIGH, COLOR(high), room, ends);
    fill(ctx, corner, CHART_HIGHER, COLOR(higher), room, ends);
    fill(ctx, corner, CHART_WATER, COLOR(water), room, ends);
    for (int at = 0; chart_next(&at, &s);) {
      if (s.kind == CHART_LINE) across(ctx, s.points[0], along(s.points[0] ? corner.y : corner.x, s.points[1]), COLOR(grid));
    }
    for (int at = 0; chart_next(&at, &s);) {
      if (s.kind == CHART_WATER) outline(ctx, corner, &s, PX, false, COLOR(shore));
      if (s.kind == CHART_B) outline(ctx, corner, &s, 2 * PX, false, COLOR(b));
      if (s.kind == CHART_C) outline(ctx, corner, &s, 2 * PX, false, COLOR(c));
      if (s.kind == CHART_D) outline(ctx, corner, &s, 3 * PX / 2, true, COLOR(d));
    }
    const char *sky = how.sky;
    for (int at = 0; chart_next(&at, &s);) {
      if (s.kind == CHART_AIRPORT) airport(ctx, chart_point(corner, &s, 0), &s, sky ? *sky ? *sky++ : '-' : 0, look);
    }
  } else {
    for (int i = 1; i < 4; i++) {
      across(ctx, true, i * PLAIN_LINE * PX, COLOR(grid));
      across(ctx, false, i * PLAIN_LINE * PX, COLOR(grid));
    }
  }
  free(room);
  free(ends);
}
