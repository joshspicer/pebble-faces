#include "core/app.h"
#include "core/chart.h"
#include "core/large.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"
#include "core/spots.h"
#include "life.h"
#include <stdlib.h>

// Sectional: a chart of where the wearer is, pale by day and dark by night, that moves under them, with a little life on it (life.h). Over it the time, set as a chart's maximum elevation
// figure (big hours, small raised minutes), in a ring of 60 dashes that thicken as the minutes go. The wearer's a red dot
// under the time, or an arrow while they travel, on a dotted line of the way they've come today. Under that a spot for the date and
// the time in UTC, and over it, if they like, a line that takes turns while they're still; the other spot's over the time.
#define RING (117 * PX)
#define FIGURE_TOP 65
#define FIGURE_GAP 6
#define HERE PT(130, 163)
#define EVENT_Y 49
#define LINE_Y 197
#define SPOT_Y 214
#define SPOT_ALONE 206             // with no line over it
#define CLEAR 110                  // px from the middle to clear the ring's thick dashes
#define FINE 4095                  // steps across the chart its places come in
#define SLIDE (44 * PX)            // the furthest the chart slides as the light comes on
#define RIPPLES 2800               // ms from one round the wearer to the next, and it takes so many
#define RIPPLE_FOR 1300
#define ASK_MOVING (5 * 60)
#define ASK_STILL (15 * 60)
#define MISSED 2                   // askings without a position make the chart an old one

enum { OPT_LINE = OPT_OWN + 1, OPT_COLORS, OPT_PORTS, OPT_LIFE }; // the settings after the one for each hour's (src/pkjs/index.js)
typedef enum { BY_SUN, LIGHT, DARK } Colors;
typedef enum { AT, CHART, WHERE, FROM, HEADING, STOP, TRAIL, YOU, WIND, SKY } Field; // of DATA (src/pkjs/following.js)

typedef struct { GColor ink, paper, to_come; } Look; // what's written, what parts it from the chart, and the minutes to come
#define DAY_LOOK ((Look){ GColorDukeBlue, GColorPastelYellow, GColorBabyBlueEyes })
#define NIGHT_LOOK ((Look){ GColorPastelYellow, GColorBlack, GColorCadetBlue })

static const Glyphs *s_hour, *s_minute;
static char s_slid[8]; // where the chart last slid to
static bool s_sliding;

static void init(void) {
  s_hour = glyphs_load(RESOURCE_ID_HOUR);
  s_minute = glyphs_load(RESOURCE_ID_MINUTE);
}

static long number(Field f, int base) {
  char s[12];
  return data_field(data_text(SLOT_DATA), f, s, sizeof(s)) ? strtol(s, NULL, base) : -1;
}

// A place on the chart, six hex digits, from its corner.
static Pt place(const char *s) {
  char x[4] = { s[0], s[1], s[2] }, y[4] = { s[3], s[4], s[5] };
  return (Pt){ strtol(x, NULL, 16) * CHART_SIDE * PX / FINE, strtol(y, NULL, 16) * CHART_SIDE * PX / FINE };
}

static int ask_every(time_t now) { return number(HEADING, 10) >= 0 ? ASK_MOVING : ASK_STILL; }

static bool old(time_t now) { return now - number(AT, 10) > (MISSED + 1) * ask_every(now); }

static int32_t within(int32_t n, int32_t most) { return n > most ? most : n < -most ? -most : n; }

static void wearer(GContext *ctx, Pt at, int heading, bool lost, int ms) {
  static const Pt kArrow[] = { PT(0, -11), PT(8, 9), PT(0, 5), PT(-8, 9) };
  int ripple = motion_pass(ms, RIPPLES, RIPPLE_FOR, NULL);
  if (ripple) paint_arc(ctx, at, (8 + 18 * ripple / 1000) * PX, 0, TRIG_MAX_ANGLE, 2 * PX, GColorSunsetOrange);
  if (heading >= 0) {
    paint_shape(ctx, kArrow, ARRAY_LENGTH(kArrow), at, DEG(heading), lost ? GColorDarkGray : GColorRed, 2 * PX, GColorWhite);
    return;
  }
  paint_disc(ctx, at, 8 * PX, GColorWhite);
  paint_disc(ctx, at, 6 * PX, lost ? GColorDarkGray : GColorRed);
  if (lost) paint_disc(ctx, at, 3 * PX, GColorWhite);
}

// What's on the chart, under the wearer: only the airports' colors are there with the light off.
static void life(GContext *ctx, const State *st, Pt corner, const Weather *w, bool dark, bool night) {
  if (!app_option(OPT_LIFE)) {
    life_ripples(ctx, corner, w, st->ms, dark);
    life_ferries(ctx, corner, st, dark);
  }
  if (!app_option(OPT_PORTS) && dark && night) life_beacons(ctx, corner, st->ms);
  if (!app_option(OPT_LIFE)) life_plane(ctx, corner, w, st);
}

// The chart, slid under the wearer, and the way they came. Or an airport's, with them on it only where they are.
static void land(GContext *ctx, const State *st, bool dark, bool night) {
  const char *data = data_text(SLOT_DATA);
  char where[8], from[8], trail[160], wind[8], sky[64];
  bool here = data_field(data, WHERE, where, sizeof(where)) && large_id() && (uint32_t)number(CHART, 10) == large_id();
  if (!here) {
    chart_draw(ctx, PT(130 - CHART_SIDE / 2, 163 - CHART_SIDE / 2), (ChartLook){ .dark = dark }); // plain, if there's none
    return;
  }
  Pt at = place(where), corner = { HERE.x - at.x, HERE.y - at.y };
  bool new = strcmp(where, s_slid) != 0;
  if (st->ms && new) {
    data_field(data, FROM, from, sizeof(from));
    Pt was = place(from);
    corner.x += within(at.x - was.x, SLIDE) * motion_left(st->ms) / MOVE_FOR;
    corner.y += within(at.y - was.y, SLIDE) * motion_left(st->ms) / MOVE_FOR;
    s_sliding = true;
  } else if (s_sliding) { // it's there
    s_sliding = false;
    strcpy(s_slid, where);
  }
  data_field(data, WIND, wind, sizeof(wind));
  data_field(data, SKY, sky, sizeof(sky));
  Weather w = life_weather(wind, sky, number(AT, 10), st->now);
  chart_draw(ctx, corner, (ChartLook){ dark, app_option(OPT_PORTS) ? NULL : w.sky });
  data_field(data, TRAIL, trail, sizeof(trail));
  Pt last = { 0, 0 };
  for (int i = 0; trail[i * 6]; i++) {
    Pt p = place(trail + i * 6);
    p = (Pt){ p.x + corner.x, p.y + corner.y };
    if (i) paint_line(ctx, last, p, 2 * PX, GColorMelon);
    paint_disc(ctx, p, 3 * PX, GColorMelon);
    last = p;
  }
  life(ctx, st, corner, &w, dark, night);
  if (data_field(data, YOU, where, sizeof(where))) { // it's of an airport near them
    at = place(where);
    if (where[0] != 'o') wearer(ctx, (Pt){ at.x + corner.x, at.y + corner.y }, -1, old(st->now), st->ms);
  } else wearer(ctx, HERE, number(HEADING, 10), old(st->now), new ? st->ms - MOVE_FOR : st->ms); // once it's there
}

// "PAINE (PAE) VFR", less the name where there's no room for it.
static bool airport(const Report *r, char *s, size_t size) {
  char code[8];
  const char *category = r->fresh ? r->category : "";
  if (!r->known) return false;
  snprintf(code, sizeof(code), r->name[0] ? "(%s)" : "%s", r->faa);
  snprintf(s, size, "%s%s%s%s%s", r->name, r->name[0] ? " " : "", code, category[0] ? " " : "", category);
  if (text_width(s, F_GOTHIC_18B) > text_room(LINE_Y, F_GOTHIC_18B, CLEAR)) snprintf(s, size, "%s%s%s", r->faa, category[0] ? " " : "", category);
  return true;
}

static bool weather(const Report *r, char *s, size_t size) {
  char gust[8] = "";
  if (!r->fresh || r->wind < 0) return false;
  if (r->gust) snprintf(gust, sizeof(gust), "G%d", r->gust);
  if (!r->wind) snprintf(s, size, "%s CALM", r->faa);
  else if (r->wind_from == VARIABLE) snprintf(s, size, "%s WIND %d%s KT", r->faa, r->wind, gust);
  else snprintf(s, size, "%s %03d° %d%s KT", r->faa, r->wind_from, r->wind, gust);
  return true;
}

// What the line says this minute: that the chart's old, whether or not the wearer has the line; or the airport, and while they're
// still, its wind and how far they've come, in turn.
static void line(const State *st, char *s, size_t size) {
  Report r = data_report(st->now);
  time_t at = number(AT, 10);
  s[0] = '\0';
  if (large_id() && at > 0 && old(st->now)) {
    char clock[8];
    text_clock(at, clock, sizeof(clock));
    snprintf(s, size, "CHART FROM %s", clock);
    return;
  }
  if (!app_option(OPT_LINE)) return;
  int turn = number(HEADING, 10) >= 0 ? 0 : st->t.tm_min % 3;
  if (turn == 1 && weather(&r, s, size)) return;
  if (turn == 2 && data_field(data_text(SLOT_DATA), STOP, s, size)) return;
  airport(&r, s, size);
}

static void draw(GContext *ctx, const State *st) {
  char hour[4], minute[4], s[64];
  bool night = life_night(st->now), dark = app_option(OPT_COLORS) == BY_SUN ? night : app_option(OPT_COLORS) == DARK;
  Look look = dark ? NIGHT_LOOK : DAY_LOOK;
  text_hour(&st->t, hour, sizeof(hour));
  text_minute(&st->t, minute, sizeof(minute));

  land(ctx, st, dark, night);
  for (int i = 0; i < 60; i++) {
    bool gone = i < st->t.tm_min;
    paint_arc(ctx, MIDDLE, RING, DEG(i * 6 + 1.3), DEG(i * 6 + 4.7), gone ? 9 * PX : 4 * PX, gone ? look.ink : look.to_come);
  }
  GSize big = glyphs_size(s_hour, hour), small = glyphs_size(s_minute, minute);
  int left = 130 - (big.w + FIGURE_GAP + small.w) / 2;
  glyphs_keyed(ctx, s_hour, hour, left, FIGURE_TOP + big.h / 2, LEFT, look.ink, look.paper);
  glyphs_keyed(ctx, s_minute, minute, left + big.w + FIGURE_GAP, FIGURE_TOP + small.h / 2, LEFT, look.ink, look.paper);

  line(st, s, sizeof(s));
  if (s[0]) text_keyed(ctx, s, F_GOTHIC_18B, 130, LINE_Y, CENTER, look.ink, look.paper);
  int y = s[0] || app_option(OPT_LINE) ? SPOT_Y : SPOT_ALONE;
  Font f = spots_text(st, OPT_SPOT_1, F_GOTHIC_18B, text_room(y, F_GOTHIC_18B, CLEAR), s, sizeof(s));
  if (s[0]) text_keyed(ctx, s, f, 130, y, CENTER, look.ink, look.paper);
  if (app_icons(ctx, GPoint(130, 38), 80)) return;
  f = spots_text(st, OPT_SPOT_2, F_GOTHIC_18B, text_room(EVENT_Y, F_GOTHIC_18B, CLEAR), s, sizeof(s));
  if (s[0]) text_keyed(ctx, s, f, 130, EVENT_Y, CENTER, look.ink, look.paper);
}

int main(void) { app_run(&(Face){ .init = init, .draw = draw, .ask_every = ask_every, .moves = true, .turns = OPT_OWN, .options = "0023000000" }); }
