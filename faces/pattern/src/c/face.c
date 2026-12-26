#include "core/app.h"
#include "core/paint.h"
#include "core/plane.h"
#include "core/spots.h"

// Pattern: one lap of a traffic pattern every hour. It takes off on the hour, and lands on the next; the leg it's on is
// under the time. One spot is under that, and one outside the pattern.
#define HALF_W (103 * PX)
#define HALF_H (73 * PX)
#define TURN (46 * PX)      // the corners' radius
#define SIDE_W (HALF_W - TURN)
#define SIDE_H (HALF_H - TURN)
#define CORNER (TURN * 355 / 226) // a quarter turn's length
#define LAP (4 * (SIDE_W + SIDE_H + CORNER))
#define STEPS 240           // of the lap, for the line flown

typedef struct { Pt at; int32_t heading; int leg; } Place;

// Where it is `along` the lap (units), clockwise from the middle of the runway at the top.
static Place place(int32_t along) {
  // Each straight, or each corner about its centre: its length, its start or centre, and its heading or first angle.
  static const struct { int32_t length, x, y; int16_t from; bool corner; } kParts[] = {
    { SIDE_W, 0, -HALF_H, 90, false },         { CORNER, SIDE_W, -SIDE_H, 0, true },
    { 2 * SIDE_H, HALF_W, -SIDE_H, 180, false }, { CORNER, SIDE_W, SIDE_H, 90, true },
    { 2 * SIDE_W, SIDE_W, HALF_H, 270, false },  { CORNER, -SIDE_W, SIDE_H, 180, true },
    { 2 * SIDE_H, -HALF_W, SIDE_H, 0, false },   { CORNER, -SIDE_W, -SIDE_H, 270, true },
    { SIDE_W, -SIDE_W, -HALF_H, 90, false } };
  int i = 0;
  while (i < 8 && along > kParts[i].length) along -= kParts[i++].length;
  Pt start = { MIDDLE.x + kParts[i].x, MIDDLE.y + kParts[i].y };
  int32_t from = DEG(kParts[i].from);
  if (!kParts[i].corner) return (Place){ paint_polar(start, along, from), from, i };
  int32_t a = from + DEG(90) * along / CORNER;
  return (Place){ paint_polar(start, TURN, a), a + DEG(90), i };
}

static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

static void runway(GContext *ctx) {
  box(ctx, 76, 44, 108, 26, GColorBlack);
  box(ctx, 78, 46, 104, 22, GColorLightGray);
  for (int x = 116; x < 176; x += 14) box(ctx, x, 56, 8, 2, GColorBlack);
  for (int i = 0; i < 4; i++) box(ctx, 82, 49 + i * 9 / 2, 8, 2, GColorBlack);
  text_draw(ctx, "16R", F_GOTHIC_14B, 103, 57, CENTER, GColorBlack);
}

static void draw(GContext *ctx, const State *st) {
  static const char *const kLegs[] = { "UPWIND", "CROSSWIND", "CROSSWIND", "DOWNWIND", "DOWNWIND", "BASE", "BASE", "BASE", "FINAL" };
  int minute = st->t.tm_min;
  char s[8];
  for (int i = minute; i < 60; i++) paint_disc(ctx, place(LAP * i / 60 + 5 * PX).at, 2 * PX, GColorLightGray);
  for (int i = 0; i < STEPS * minute / 60; i++) {
    paint_line(ctx, place(LAP * i / STEPS).at, place(LAP * (i + 1) / STEPS + PX / 2).at, 6 * PX, GColorVividCerulean);
  }
  runway(ctx);
  for (int i = 1; i < 4; i++) {
    Place quarter = place(LAP * i / 4);
    paint_line(ctx, paint_polar(quarter.at, 9 * PX, quarter.heading + DEG(90)), paint_polar(quarter.at, 9 * PX, quarter.heading - DEG(90)), 4 * PX, GColorWhite);
  }
  Place now = place(LAP * minute / 60);
  plane_draw(ctx, now.at, now.heading, 72, 3 * PX, GColorWhite);

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, 122, CENTER, GColorWhite);
  text_draw(ctx, kLegs[now.leg], F_GOTHIC_18B, 130, 152, CENTER, GColorWhite);
  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, 170, CENTER, 120, GColorLightGray);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 235, CENTER, 118, GColorLightGray);
  app_icons(ctx, GPoint(130, 82), 100);
}

int main(void) { app_run(&(Face){ .draw = draw, .options = "00030" }); }
