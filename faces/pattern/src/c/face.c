#include "core/app.h"
#include "core/data.h"
#include "core/icons.h"
#include "core/plane.h"
#include "core/spots.h"
#include "lap.h"
#include "low.h"
#include "sock.h"
#include <stdlib.h>
#include <string.h>

// Pattern: one lap of a traffic pattern every hour. It takes off on the hour, and lands on the next. The runway is the one the wind
// favours at the airport, with its number; its windsock stands as the wind blows across it, and it's lit at night. A pattern of left
// turns is flown the other way round, a mirror image. The time and a spot are inside the pattern, and a spot is under it. On a calm day someone else may be in the pattern.
// Low weather is a veil over it all but what there is to read (low.h).
#define TOP_Y 24            // the airport's code, if it changes
#define SOCK_Y 22           // the windsock's middle,
#define SOCK_RING_Y 25      // and clear of a ring
#define TOP_GAP 5           // px from one to the other
#define CALM 5              // kt: a day to fly circuits
#define OTHER_AHEAD 22      // minutes
#define RUNWAY_X 77
#define RUNWAY_W 106
#define RUNWAY_H 30
#define HALO 4              // px round a light in low weather, and in fog
#define HALO_FOG 6
#define STRIPES 17          // px of the end it's flown from
#define PLANE 72            // percent of plane.c's size
#define PLANE_ROOM 21       // px each way from its middle that it takes
#define INSIDE_Y 125        // the middle of what's inside the pattern
#define INSIDE 150          // px across it, clear of the wings
#define TIME_H 29
#define GAP 13              // between the time and the spot, and less over it, to the icons
#define ICONS_GAP 6
#define UNDER_Y 226
#define UNDER_FIRST_Y 224   // two lines there, for a long event, clear of the light on the plane's wing
#define UNDER_SECOND_Y 240

enum { OPT_NUMBER = OPT_OWN, OPT_STRENGTH, OPT_LIGHTS, OPT_BEACON, OPT_RING }; // the face's own (src/pkjs/index.js): 0 is a number, strength
                                                                             // by the weather, lights, a beacon and no ring

static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

// Dashes down the middle, from the threshold on; none if they're clear.
static void centerline(GContext *ctx, int from, int to, bool flip, GColor color) {
  for (int x = 0; color.a && x + 8 <= to - from; x += 14) box(ctx, flip ? to - x - 8 : from + x, LAP_TOP - 1, 8, 2, color);
}

// The number by the threshold and the centerline after it; while the plane is in its place, on the other side of the plane, or smaller.
static void number(GContext *ctx, const char *s, Place plane, int from, int to, bool flip, GColor color, GColor dashes) {
  static const Font kSizes[] = { F_GOTHIC_24B, F_GOTHIC_18B };
  int near = plane.at.x / PX - PLANE_ROOM, far = near + 2 * PLANE_ROOM;
  bool on = plane.at.y / PX < LAP_TOP + RUNWAY_H && far > from && near < to;
  for (unsigned i = 0; i < ARRAY_LENGTH(kSizes); i++) {
    int w = text_width(s, kSizes[i]), x = flip ? to - w - 1 : from + 1, other = flip ? near - w : far;
    bool under = on && x < far && x + w > near;
    if (under && (other < from || other + w > to)) continue;
    text_draw(ctx, s, kSizes[i], under ? other : x, LAP_TOP, LEFT, color);
    if (!on) centerline(ctx, flip ? from : x + w + 7, flip ? x - 7 : to, flip, dashes);
    return;
  }
}

// The stripes' room at the end it's flown from; less with its direction unknown, when there are none.
static int stripes(const Report *r) { return r->runway[0] && r->traffic ? STRIPES : 5; }

static void paint_on(GContext *ctx, const Report *r, Place plane, bool flip, GColor color, GColor dashes) {
  int from = RUNWAY_X + (flip ? 5 : stripes(r)), to = RUNWAY_X + RUNWAY_W - (flip ? stripes(r) : 5);
  if (r->runway[0] && app_option(OPT_NUMBER) == 0) number(ctx, r->runway, plane, from, to, flip, color, dashes);
  else centerline(ctx, from + (flip ? 0 : 5), to - (flip ? 5 : 0), flip, dashes);
}

// The runway as it's flown: its threshold's stripes and its number are at the end the plane lands on, which says which way the pattern
// turns.
static void runway(GContext *ctx, const Report *r, Place plane, bool night, bool flip) {
  GColor paint = night ? GColorWhite : GColorBlack;
  int top = LAP_TOP - RUNWAY_H / 2, end = RUNWAY_X + RUNWAY_W;
  box(ctx, RUNWAY_X, top, RUNWAY_W, RUNWAY_H, GColorBlack);
  box(ctx, RUNWAY_X + 2, top + 2, RUNWAY_W - 4, RUNWAY_H - 4, night ? GColorDarkGray : GColorLightGray);
  for (int i = 0; i < 6 && stripes(r) == STRIPES; i++) box(ctx, flip ? end - STRIPES + 2 : RUNWAY_X + 5, top + 4 + i * 4, STRIPES - 7, 2, paint);
  paint_on(ctx, r, plane, flip, paint, paint);
}

// The lights along its edges, and with a halo the air round them.
static void edges(GContext *ctx, int halo) {
  for (int i = 0; i < 2; i++) {
    for (int x = RUNWAY_X + 3; x < RUNWAY_X + RUNWAY_W; x += 20) {
      Pt at = PT(x, LAP_TOP + (i ? 1 : -1) * (RUNWAY_H / 2 - 1));
      if (halo) low_glow(ctx, at, halo, GColorPastelYellow);
      paint_disc(ctx, at, 2 * PX, GColorPastelYellow);
    }
  }
}

// Over the runway: its windsock, unless the wind is calm or variable, and the airport's code when it isn't always the same one.
static void top(GContext *ctx, const Report *r, bool code, int ms, bool flip, bool ring) {
  bool sock = r->fresh && r->wind > 0 && r->runway[0] && r->wind_from != VARIABLE;
  int w = code ? text_width(r->faa, F_GOTHIC_18B) : 0, both = w + (sock && code ? TOP_GAP + SOCK_ACROSS : 0);
  if (code) text_draw(ctx, r->faa, F_GOTHIC_18B, 130 - both / 2, TOP_Y, LEFT, GColorWhite);
  if (sock) sock_draw(ctx, PT(code ? 130 + (both - SOCK_ACROSS) / 2 : 130, ring ? SOCK_RING_Y : SOCK_Y), DEG((flip ? 90 : 270) + r->wind_from - r->heading), r->wind, r->gust, ms);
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

// An event has its time in bold.
static SpotLines spot_inside(const State *st, Font f) {
  SpotLines event = spots_event(st, OPT_SPOT_1, f, INSIDE, INSIDE);
  return event.count ? event : spots_lines(st, OPT_SPOT_1, f, INSIDE);
}

static void inside(GContext *ctx, const State *st) {
  char s[8];
  SpotLines spot = spot_inside(st, F_GOTHIC_24);
  int icons = app_icons_width(INSIDE) ? ICONS_H + ICONS_GAP : 0;
  if (icons && spot.count > 1) spot = spot_inside(st, F_GOTHIC_18);
  bool large = spot.font == F_GOTHIC_24;
  int h = large ? 14 : 11, line = large ? 21 : 17, gap = icons ? GAP - 5 : GAP - 2 * (spot.count > 1); // its capitals, and from a line to the next
  int under = spot.count ? gap + h + (spot.count - 1) * line : 0;
  int y = INSIDE_Y - (icons + TIME_H + under) / 2;
  app_icons(ctx, GPoint(130, y), INSIDE);
  y += icons + TIME_H / 2;
  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, y, CENTER, GColorWhite);
  y += TIME_H / 2 + 1 + gap + h / 2;
  for (int i = 0; i < spot.count; i++) spots_line(ctx, &spot, i, 130, y + i * line, GColorLightGray, GColorWhite);
}

// One line, but for an event that needs two.
static void under(GContext *ctx, const State *st, int radius) {
  int room = text_room(UNDER_Y, F_GOTHIC_24, radius);
  SpotLines event = spots_event(st, OPT_SPOT_2, F_GOTHIC_24, room, room);
  if (event.count > 1) event = spots_event(st, OPT_SPOT_2, F_GOTHIC_18, text_room(UNDER_Y, F_GOTHIC_18, radius), text_room(UNDER_SECOND_Y, F_GOTHIC_18, radius));
  if (!event.count) spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_24, 130, UNDER_Y, CENTER, room, GColorLightGray);
  for (int i = 0; i < event.count; i++) spots_line(ctx, &event, i, 130, event.count == 1 ? UNDER_Y : i ? UNDER_SECOND_Y : UNDER_FIRST_Y, GColorLightGray, GColorWhite);
}

typedef struct { const State *st; const Report *r; Low low; Place plane; bool changes, night, flip; } Scene;

// The weather that's low, as the wearer wants it shown. A sky that's obscured has no base to see, so it's fog.
static Low lowered(const Report *r) {
  Low low = { .fog = r->low_visibility, .layer = r->low_ceiling, .broken = r->cover == COVER_BROKEN };
  int strength = app_option(OPT_STRENGTH);
  if (!r->fresh) return (Low){ 0 };
  if (r->cover == COVER_OBSCURED) low = (Low){ .fog = low.fog > low.layer ? low.fog : low.layer };
  if (strength && low.fog) low.fog = strength;
  if (strength && low.layer) low.layer = strength;
  return low;
}

// The lap and the runway.
static void ground(GContext *ctx, const Scene *s) {
  int minute = s->st->t.tm_min;
  for (int i = minute; i < 60; i++) paint_disc(ctx, lap_place(i, 5 * PX, s->flip).at, 2 * PX, GColorLightGray);
  lap_line(ctx, minute, 6 * PX, s->flip, GColorVividCerulean);
  runway(ctx, s->r, s->plane, s->night, s->flip);
  for (int i = 15; i < 60; i += 15) {
    Place quarter = lap_place(i, 0, s->flip);
    paint_line(ctx, paint_polar(quarter.at, 9 * PX, quarter.heading + DEG(90)), paint_polar(quarter.at, 9 * PX, quarter.heading - DEG(90)), 4 * PX, GColorWhite);
  }
}

// What's always clear: the windsock, the planes and what there is to read.
static void front(GContext *ctx, const Scene *s) {
  bool ring = (s->low.fog || s->low.layer) && app_option(OPT_RING);
  top(ctx, s->r, s->changes, s->st->ms, s->flip, ring);
  if (company(s->r, s->st, s->night)) {
    Place other = lap_place((s->st->t.tm_min + OTHER_AHEAD) % 60, 0, s->flip);
    plane_draw(ctx, other.at, other.heading, 46, 3 * PX, GColorLightGray);
  }
  plane_draw(ctx, s->plane.at, s->plane.heading, PLANE, 3 * PX, GColorWhite);
  if (s->night) lights(ctx, s->plane);
  inside(ctx, s->st);
  under(ctx, s->st, ring ? LOW_RING_ROOM : SCREEN_R);
}

static void draw(GContext *ctx, const State *st) {
  Scene s = { .st = st, .night = is_night(st->now) };
  Report r = report(st->now, &s.changes);
  if (!r.fresh) r.runway[0] = '\0';
  s.r = &r;
  s.low = lowered(&r);
  s.flip = r.runway[0] && r.traffic == 'L';
  s.plane = lap_place(st->t.tm_min, 0, s.flip);
  bool low = s.low.fog || s.low.layer;
  if (low) { // once to see where the front is, so the weather keeps clear of it
    front(ctx, &s);
    low_clear(ctx);
  }
  ground(ctx, &s);
  if (low) {
    low_veil(ctx, s.plane.at, s.low, GRect(RUNWAY_X, LAP_TOP - RUNWAY_H / 2, RUNWAY_W, RUNWAY_H), st->ms);
    paint_on(ctx, &r, s.plane, s.flip, s.night ? GColorWhite : GColorBlack, GColorClear);
    if (app_option(OPT_RING)) low_ring(ctx, s.low);
    if (app_option(OPT_BEACON) == 0) low_beacon(ctx, st->ms);
  }
  if (s.night || (low && app_option(OPT_LIGHTS) == 0)) edges(ctx, !low ? 0 : s.low.fog ? HALO_FOG : HALO);
  front(ctx, &s);
}

int main(void) { app_run(&(Face){ .draw = draw, .moves = true, .options = "0030000000" }); }
