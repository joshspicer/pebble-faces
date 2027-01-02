#include "lap.h"

#define HALF_W (101 * PX)
#define HALF_H ((LAP_BOTTOM - LAP_TOP) * PX / 2)
#define CENTER_Y ((LAP_BOTTOM + LAP_TOP) * PX / 2)
#define TURN (50 * PX)      // the corners' radius
#define SIDE_W (HALF_W - TURN)
#define SIDE_H (HALF_H - TURN)
#define CORNER (TURN * 355 / 226) // a quarter turn's length
#define LAP (4 * (SIDE_W + SIDE_H + CORNER))
#define STEPS 240

static Place place(int32_t along, bool flip) {
  // Each straight, or each corner about its centre: its length, its start or centre, and its heading or first angle.
  static const struct { int32_t length, x, y; int16_t from; bool corner; } kParts[] = {
    { SIDE_W, 0, -HALF_H, 90, false },         { CORNER, SIDE_W, -SIDE_H, 0, true },
    { 2 * SIDE_H, HALF_W, -SIDE_H, 180, false }, { CORNER, SIDE_W, SIDE_H, 90, true },
    { 2 * SIDE_W, SIDE_W, HALF_H, 270, false },  { CORNER, -SIDE_W, SIDE_H, 180, true },
    { 2 * SIDE_H, -HALF_W, SIDE_H, 0, false },   { CORNER, -SIDE_W, -SIDE_H, 270, true },
    { SIDE_W, -SIDE_W, -HALF_H, 90, false } };
  int i = 0;
  while (i < 8 && along > kParts[i].length) along -= kParts[i++].length;
  Pt start = { MIDDLE.x + kParts[i].x, CENTER_Y + kParts[i].y };
  int32_t from = DEG(kParts[i].from), a = from + DEG(90) * along / CORNER;
  Place p = kParts[i].corner ? (Place){ paint_polar(start, TURN, a), a + DEG(90) } : (Place){ paint_polar(start, along, from), from };
  return flip ? (Place){ { 2 * MIDDLE.x - p.at.x, p.at.y }, -p.heading } : p;
}

Place lap_place(int minute, int32_t ahead, bool flip) { return place(LAP * minute / 60 + ahead, flip); }

int32_t lap_length(int32_t x, int32_t y) {
  x = abs(x);
  y = abs(y);
  int32_t most = x > y ? x : y, least = x > y ? y : x, slant = most - most / 8 + least / 2;
  return slant > most ? slant : most;
}

int lap_off(int x, int y) {
  int32_t dx = abs(x * PX - MIDDLE.x) - SIDE_W, dy = abs(y * PX - CENTER_Y) - SIDE_H;
  if (dx <= 0 || dy <= 0) return abs((dx > dy ? dx : dy) - TURN) / PX; // by a straight
  return abs(lap_length(dx, dy) - TURN) / PX; // from the corner's centre
}

void lap_line(GContext *ctx, int minute, int32_t width, bool flip, GColor color) {
  for (int i = 0; i < STEPS * minute / 60; i++) {
    paint_line(ctx, place(LAP * i / STEPS, flip).at, place(LAP * (i + 1) / STEPS + PX / 2, flip).at, width, color);
  }
}
