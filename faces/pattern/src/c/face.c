#include "core/app.h"
#include "core/data.h"
#include "core/paint.h"
#include "core/plane.h"
#include "core/spots.h"

// Pattern: one lap of a traffic pattern every hour. It takes off on the hour, and lands on the next; the leg it's on is
// under the time. One spot is under that, and one outside the pattern. The runway is the one the wind favours at the airport, its
// windsock stands as the wind blows across it, and it's lit at night. On a calm day someone else may be in the pattern.
#define HALF_W (103 * PX)
#define HALF_H (73 * PX)
#define TURN (46 * PX)      // the corners' radius
#define SIDE_W (HALF_W - TURN)
#define SIDE_H (HALF_H - TURN)
#define CORNER (TURN * 355 / 226) // a quarter turn's length
#define LAP (4 * (SIDE_W + SIDE_H + CORNER))
#define STEPS 240           // of the lap, for the line flown
#define SOCK MIDDLE.x + 16 * PX, 26 * PX
#define SOCK_PARTS 5
#define SOCK_FULL 15        // kt that hold it straight out (FAA AC 150/5345-27)
#define CALM 5              // kt: a day to fly circuits
#define OTHER_AHEAD 22      // minutes
#define SPOT_1_Y 170
#define SPOT_2_Y 233
#define INSIDE 170          // px across the pattern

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

static void runway(GContext *ctx, const char *name, bool night) {
  GColor paint = night ? GColorWhite : GColorBlack;
  box(ctx, 76, 44, 108, 26, GColorBlack);
  box(ctx, 78, 46, 104, 22, night ? GColorDarkGray : GColorLightGray);
  for (int x = name[0] ? 116 : 102; x < 176; x += 14) box(ctx, x, 56, 8, 2, paint);
  for (int i = 0; i < 4; i++) box(ctx, 82, 49 + i * 9 / 2, 8, 2, paint);
  text_draw(ctx, name, F_GOTHIC_14B, 103, 57, CENTER, paint);
  for (int x = 80; night && x <= 180; x += 20) {
    paint_disc(ctx, PT(x, 45), 2 * PX, GColorPastelYellow);
    paint_disc(ctx, PT(x, 69), 2 * PX, GColorPastelYellow);
  }
}

// The windsock as the wind blows it, seen from above with the runway's far end to the right: longer in more wind. For a second
// as the wrist is raised it waves, less and less, its tail the most.
static void windsock(GContext *ctx, const Report *r, int ms) {
  Pt at = { SOCK };
  int speed = r->wind < SOCK_FULL ? r->wind : SOCK_FULL, part = (8 + 16 * speed / SOCK_FULL) * PX / SOCK_PARTS;
  int32_t to = DEG(270 + r->wind_from - r->heading), left = ms ? MOVE_FOR - ms : 0;
  paint_disc(ctx, at, 3 * PX, GColorWhite);
  for (int i = 0; i < SOCK_PARTS; i++) {
    int32_t swing = left && speed ? sin_lookup(TRIG_MAX_ANGLE * 2 * ms / MOVE_FOR - i * DEG(50)) * 9 / 10 * (i + 1) / SOCK_PARTS : 0;
    int32_t angle = to + swing * left / MOVE_FOR * DEG(35) / TRIG_MAX_RATIO, near = (10 - i) * PX / 2, far = (9 - i) * PX / 2;
    Pt next = paint_polar(at, part, angle);
    Pt cloth[] = { paint_polar(at, near, angle - DEG(90)), paint_polar(next, far, angle - DEG(90)),
                   paint_polar(next, far, angle + DEG(90)), paint_polar(at, near, angle + DEG(90)) };
    paint_fill(ctx, cloth, 4, i % 2 ? GColorWhite : GColorOrange);
    at = next;
  }
}

// Red on the left wing, green on the right and white at the tail (14 CFR 23.2530).
static void lights(GContext *ctx, Place p) {
  static const struct { Pt at; uint8_t color; } kLights[] = {
    { PT(-21, -4), GColorRedARGB8 }, { PT(21, -4), GColorGreenARGB8 }, { PT(0, 16), GColorPastelYellowARGB8 } };
  for (int i = 0; i < 3; i++) paint_disc(ctx, paint_turn(kLights[i].at, p.at, p.heading), 3 * PX, (GColor){ .argb = kLights[i].color });
}

static bool is_night(time_t now) {
  Sun sun = data_sun(now);
  return sun.last_set > sun.last_rise && sun.rise; // unknown is day
}

// Someone else, on about every other hour of a calm, clear day.
static bool company(const Report *r, const State *st, bool night) {
  return r->fresh && !night && r->wind >= 0 && r->wind <= CALM && !strcmp(r->category, "VFR") && (st->t.tm_yday + st->t.tm_hour) % 2;
}

static void draw(GContext *ctx, const State *st) {
  static const char *const kLegs[] = { "UPWIND", "CROSSWIND", "CROSSWIND", "DOWNWIND", "DOWNWIND", "BASE", "BASE", "BASE", "FINAL" };
  int minute = st->t.tm_min;
  char s[8];
  Report r = data_report(st->now);
  bool night = is_night(st->now);
  for (int i = minute; i < 60; i++) paint_disc(ctx, place(LAP * i / 60 + 5 * PX).at, 2 * PX, GColorLightGray);
  for (int i = 0; i < STEPS * minute / 60; i++) {
    paint_line(ctx, place(LAP * i / STEPS).at, place(LAP * (i + 1) / STEPS + PX / 2).at, 6 * PX, GColorVividCerulean);
  }
  runway(ctx, r.fresh ? r.runway : "", night);
  if (r.fresh && r.wind >= 0 && r.runway[0] && r.wind_from != VARIABLE) windsock(ctx, &r, st->ms);
  for (int i = 1; i < 4; i++) {
    Place quarter = place(LAP * i / 4);
    paint_line(ctx, paint_polar(quarter.at, 9 * PX, quarter.heading + DEG(90)), paint_polar(quarter.at, 9 * PX, quarter.heading - DEG(90)), 4 * PX, GColorWhite);
  }
  if (company(&r, st, night)) {
    Place other = place(LAP * ((minute + OTHER_AHEAD) % 60) / 60);
    plane_draw(ctx, other.at, other.heading, 46, 3 * PX, GColorLightGray);
  }
  Place now = place(LAP * minute / 60);
  plane_draw(ctx, now.at, now.heading, 72, 3 * PX, GColorWhite);
  if (night) lights(ctx, now);

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, 122, CENTER, GColorWhite);
  text_draw(ctx, kLegs[now.leg], F_GOTHIC_18B, 130, 152, CENTER, GColorWhite);
  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, SPOT_1_Y, CENTER, INSIDE, GColorLightGray);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, SPOT_2_Y, CENTER, text_room(SPOT_2_Y, F_GOTHIC_18, SCREEN_R), GColorLightGray);
  app_icons(ctx, GPoint(130, 82), 100);
}

int main(void) { app_run(&(Face){ .draw = draw, .moves = true, .options = "00030" }); }
