#include "core/app.h"
#include "core/data.h"
#include "core/icons.h"
#include "core/plane.h"
#include "core/spots.h"
#include "lap.h"
#include <stdlib.h>
#include <string.h>

// Pattern: one lap of a traffic pattern every hour. It takes off on the hour, and lands on the next. The runway is the one the wind
// favours at the airport, with its number; its windsock stands as the wind blows across it, and it's lit at night. A pattern of left
// turns is flown the other way round, a mirror image. The time and a spot are inside the pattern, and a spot is under it. On a calm day someone else may be in the pattern.
#define TOP_Y 24            // the windsock, and the airport's code if it changes
#define TOP_GAP 22          // px from the end of the code to the windsock's pole, so it can swing round
#define SOCK_PARTS 5
#define SOCK_FULL 15        // kt that hold it straight out (FAA AC 150/5345-27)
#define CALM 5              // kt: a day to fly circuits
#define OTHER_AHEAD 22      // minutes
#define RUNWAY_X 77
#define RUNWAY_W 106
#define RUNWAY_H 30
#define STRIPES 17          // px of the end it's flown from
#define PLANE 72            // percent of plane.c's size
#define PLANE_ROOM 21       // px each way from its middle that it takes
#define INSIDE_Y 125        // the middle of what's inside the pattern
#define INSIDE 150          // px across it, clear of the wings
#define TIME_H 29
#define GAP 13              // between the time and the spot, and less over it, to the icons
#define ICONS_GAP 6
#define UNDER_Y 226

typedef enum { NUMBER_SHOWN, NUMBER_HIDDEN } Number; // OPT_OWN (src/pkjs/index.js)

static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

// Dashes down the middle, from the threshold on.
static void centerline(GContext *ctx, int from, int to, bool flip, GColor color) {
  for (int x = 0; x + 8 <= to - from; x += 14) box(ctx, flip ? to - x - 8 : from + x, LAP_TOP - 1, 8, 2, color);
}

// The number by the threshold and the centerline after it; while the plane is in its place, on the other side of the plane, or smaller.
static void number(GContext *ctx, const char *s, Place plane, int from, int to, bool flip, GColor color) {
  static const Font kSizes[] = { F_GOTHIC_24B, F_GOTHIC_18B };
  int near = plane.at.x / PX - PLANE_ROOM, far = near + 2 * PLANE_ROOM;
  bool on = plane.at.y / PX < LAP_TOP + RUNWAY_H && far > from && near < to;
  for (unsigned i = 0; i < ARRAY_LENGTH(kSizes); i++) {
    int w = text_width(s, kSizes[i]), x = flip ? to - w - 1 : from + 1, other = flip ? near - w : far;
    bool under = on && x < far && x + w > near;
    if (under && (other < from || other + w > to)) continue;
    text_draw(ctx, s, kSizes[i], under ? other : x, LAP_TOP, LEFT, color);
    if (!on) centerline(ctx, flip ? from : x + w + 7, flip ? x - 7 : to, flip, color);
    return;
  }
}

// The runway as it's flown: its threshold's stripes and its number are at the end the plane lands on, which says which way the pattern
// turns. With that unknown there are no stripes.
static void runway(GContext *ctx, const Report *r, Place plane, bool night, bool flip) {
  GColor paint = night ? GColorWhite : GColorBlack;
  int top = LAP_TOP - RUNWAY_H / 2, end = RUNWAY_X + RUNWAY_W, stripes = r->runway[0] && r->traffic ? STRIPES : 5;
  box(ctx, RUNWAY_X, top, RUNWAY_W, RUNWAY_H, GColorBlack);
  box(ctx, RUNWAY_X + 2, top + 2, RUNWAY_W - 4, RUNWAY_H - 4, night ? GColorDarkGray : GColorLightGray);
  for (int i = 0; i < 6 && stripes == STRIPES; i++) box(ctx, flip ? end - STRIPES + 2 : RUNWAY_X + 5, top + 4 + i * 4, STRIPES - 7, 2, paint);
  int from = RUNWAY_X + (flip ? 5 : stripes), to = end - (flip ? stripes : 5);
  if (r->runway[0] && app_option(OPT_OWN) == NUMBER_SHOWN) number(ctx, r->runway, plane, from, to, flip, paint);
  else centerline(ctx, from + (flip ? 0 : 5), to - (flip ? 5 : 0), flip, paint);
  for (int x = RUNWAY_X + 3; night && x < end; x += 20) {
    paint_disc(ctx, PT(x, top + 1), 2 * PX, GColorPastelYellow);
    paint_disc(ctx, PT(x, top + RUNWAY_H - 1), 2 * PX, GColorPastelYellow);
  }
}

// The windsock as the wind blows it, seen from above with the runway's far end to the right (to the left if it's flipped): longer in
// more wind. For a second as the wrist is raised it waves, less and less, its tail the most.
static void windsock(GContext *ctx, const Report *r, Pt at, int ms, bool flip) {
  int speed = r->wind < SOCK_FULL ? r->wind : SOCK_FULL, part = (7 + 10 * speed / SOCK_FULL) * PX / SOCK_PARTS;
  int32_t to = DEG((flip ? 90 : 270) + r->wind_from - r->heading), left = ms ? MOVE_FOR - ms : 0;
  paint_disc(ctx, at, 3 * PX, GColorWhite);
  for (int i = 0; i < SOCK_PARTS; i++) {
    int32_t swing = left ? sin_lookup(TRIG_MAX_ANGLE * 2 * ms / MOVE_FOR - i * DEG(50)) * 9 / 10 * (i + 1) / SOCK_PARTS : 0;
    int32_t angle = to + swing * left / MOVE_FOR * DEG(35) / TRIG_MAX_RATIO, near = (10 - i) * PX / 2, far = (9 - i) * PX / 2;
    Pt next = paint_polar(at, part, angle);
    Pt cloth[] = { paint_polar(at, near, angle - DEG(90)), paint_polar(next, far, angle - DEG(90)),
                   paint_polar(next, far, angle + DEG(90)), paint_polar(at, near, angle + DEG(90)) };
    paint_fill(ctx, cloth, 4, i % 2 ? GColorWhite : GColorOrange);
    at = next;
  }
}

// Over the runway: its windsock, unless the wind is calm or variable, and the airport's code when it isn't always the same one.
static void top(GContext *ctx, const Report *r, bool code, int ms, bool flip) {
  bool sock = r->fresh && r->wind > 0 && r->runway[0] && r->wind_from != VARIABLE;
  int w = code ? text_width(r->faa, F_GOTHIC_18B) : 0, x = 130 - (w + (sock && code ? TOP_GAP : 0)) / 2;
  if (code) text_draw(ctx, r->faa, F_GOTHIC_18B, x, TOP_Y, LEFT, GColorWhite);
  if (sock) windsock(ctx, r, PT(code ? x + w + TOP_GAP : 130, TOP_Y), ms, flip);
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

// The airport's report; with a new airport each hour, the next one's once its hour has begun (DATA: from when, then its report).
static Report report(time_t now, bool *changes) {
  const char *next = data_text(SLOT_DATA);
  time_t at = strtol(next, NULL, 10);
  *changes = at;
  if (at && now >= at) return data_report_in(strchr(next, '\n') + 1, now);
  return data_report(now);
}

static void inside(GContext *ctx, const State *st) {
  char s[8];
  SpotLines spot = spots_lines(st, OPT_SPOT_1, F_GOTHIC_24, INSIDE);
  int icons = app_icons_width(INSIDE) ? ICONS_H + ICONS_GAP : 0;
  if (icons && spot.count > 1) spot = spots_lines(st, OPT_SPOT_1, F_GOTHIC_18, INSIDE);
  bool large = spot.font == F_GOTHIC_24;
  int h = large ? 14 : 11, line = large ? 23 : 18, gap = icons ? GAP - 5 : GAP; // its capitals, and from a line to the next
  int under = spot.count ? gap + h + (spot.count - 1) * line : 0;
  int y = INSIDE_Y - (icons + TIME_H + under) / 2;
  app_icons(ctx, GPoint(130, y), INSIDE);
  y += icons + TIME_H / 2;
  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, y, CENTER, GColorWhite);
  y += TIME_H / 2 + 1 + gap + h / 2;
  for (int i = 0; i < spot.count; i++) text_draw(ctx, spot.line[i], spot.font, 130, y + i * line, CENTER, GColorLightGray);
}

static void draw(GContext *ctx, const State *st) {
  int minute = st->t.tm_min;
  bool changes, night = is_night(st->now);
  Report r = report(st->now, &changes);
  if (!r.fresh) r.runway[0] = '\0';
  bool flip = r.runway[0] && r.traffic == 'L';
  Place now = lap_place(minute, 0, flip);
  for (int i = minute; i < 60; i++) paint_disc(ctx, lap_place(i, 5 * PX, flip).at, 2 * PX, GColorLightGray);
  lap_line(ctx, minute, 6 * PX, flip, GColorVividCerulean);
  runway(ctx, &r, now, night, flip);
  top(ctx, &r, changes, st->ms, flip);
  for (int i = 15; i < 60; i += 15) {
    Place quarter = lap_place(i, 0, flip);
    paint_line(ctx, paint_polar(quarter.at, 9 * PX, quarter.heading + DEG(90)), paint_polar(quarter.at, 9 * PX, quarter.heading - DEG(90)), 4 * PX, GColorWhite);
  }
  if (company(&r, st, night)) {
    Place other = lap_place((minute + OTHER_AHEAD) % 60, 0, flip);
    plane_draw(ctx, other.at, other.heading, 46, 3 * PX, GColorLightGray);
  }
  plane_draw(ctx, now.at, now.heading, PLANE, 3 * PX, GColorWhite);
  if (night) lights(ctx, now);
  inside(ctx, st);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_24, 130, UNDER_Y, CENTER, text_room(UNDER_Y, F_GOTHIC_24, SCREEN_R), GColorLightGray);
}

int main(void) { app_run(&(Face){ .draw = draw, .moves = true, .options = "003000" }); }
