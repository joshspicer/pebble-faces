#include "core/app.h"
#include "core/chart.h"
#include "core/large.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"
#include "core/spots.h"
#include "core/still.h"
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
#define FRAME 125                  // ms from one to the next: nothing on the chart moves 3 px in that
#define ASK_MOVING (5 * 60)
#define ASK_STILL (10 * 60)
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

static void wearer(GContext *ctx, Pt at, int heading, bool lost) {
  static const Pt kArrow[] = { PT(0, -11), PT(8, 9), PT(0, 5), PT(-8, 9) };
  if (heading >= 0) {
    paint_shape(ctx, kArrow, ARRAY_LENGTH(kArrow), at, DEG(heading), lost ? GColorDarkGray : GColorRed, 2 * PX, GColorWhite);
    return;
  }
  paint_disc(ctx, at, 8 * PX, GColorWhite);
  paint_disc(ctx, at, 6 * PX, lost ? GColorDarkGray : GColorRed);
  if (lost) paint_disc(ctx, at, 3 * PX, GColorWhite);
}

typedef struct {
  bool dark, night;
  bool here;       // the chart's of where the wearer is, or an airport near them, not just any there is
  bool moves;      // it slides under them this time
  Pt corner, you;  // its corner, and where they are
  int heading;     // -1 while they're still
  bool off;        // they're beyond it
  Weather weather;
} Land;

static Land land(const State *st, bool dark, bool night) {
  const char *data = data_text(SLOT_DATA);
  char where[8], s[64];
  Land l = { .dark = dark, .night = night, .corner = PT(130 - CHART_SIDE / 2, 163 - CHART_SIDE / 2), .heading = -1 };
  l.here = data_field(data, WHERE, where, sizeof(where)) && large_id() && (uint32_t)number(CHART, 10) == large_id();
  if (!l.here) return l;
  Pt at = place(where);
  l.corner = (Pt){ HERE.x - at.x, HERE.y - at.y };
  l.moves = strcmp(where, s_slid) != 0;
  if (st->ms && l.moves) {
    data_field(data, FROM, s, sizeof(s));
    Pt was = place(s);
    l.corner.x += within(at.x - was.x, SLIDE) * motion_left(st->ms) / MOVE_FOR;
    l.corner.y += within(at.y - was.y, SLIDE) * motion_left(st->ms) / MOVE_FOR;
    s_sliding = true;
  } else if (s_sliding) { // it's there
    s_sliding = false;
    strcpy(s_slid, where);
  }
  l.you = HERE;
  if (data_field(data, YOU, s, sizeof(s))) { // it's of an airport near them
    at = place(s);
    l.off = s[0] == 'o';
    l.you = (Pt){ at.x + l.corner.x, at.y + l.corner.y };
  } else l.heading = number(HEADING, 10);
  char wind[8];
  data_field(data, WIND, wind, sizeof(wind));
  data_field(data, SKY, s, sizeof(s));
  l.weather = life_weather(wind, s, number(AT, 10), st->now);
  return l;
}

// The chart, and the way they came.
static void behind(GContext *ctx, const Land *l) {
  char trail[160];
  chart_draw(ctx, l->corner, (ChartLook){ l->dark, l->here && !app_option(OPT_PORTS) ? l->weather.sky : NULL }); // plain, if there's none
  if (!l->here) return;
  data_field(data_text(SLOT_DATA), TRAIL, trail, sizeof(trail));
  Pt last = { 0, 0 };
  for (int i = 0; trail[i * 6]; i++) {
    Pt p = place(trail + i * 6);
    p = (Pt){ p.x + l->corner.x, p.y + l->corner.y };
    if (i) paint_line(ctx, last, p, 2 * PX, GColorMelon);
    paint_disc(ctx, p, 3 * PX, GColorMelon);
    last = p;
  }
}

// What moves on the chart, under the wearer: only the airports' colors are there with the light off.
static void life(GContext *ctx, const State *st, const Land *l) {
  bool any = false;
  if (!st->ms) return;
  if (l->here && !app_option(OPT_LIFE)) {
    any |= life_ripples(ctx, l->corner, &l->weather, st->ms, l->dark);
    any |= life_ferries(ctx, l->corner, st, l->dark);
  }
  if (l->here && !app_option(OPT_PORTS) && l->dark && l->night) any |= life_beacons(ctx, l->corner, st->ms);
  if (l->here && !app_option(OPT_LIFE)) any |= life_plane(ctx, l->corner, &l->weather, st);
  int ms = l->moves ? st->ms - MOVE_FOR : st->ms, ripple = l->here && !l->off ? motion_pass(ms, RIPPLES, RIPPLE_FOR, NULL) : 0; // once it's there
  if (ripple) paint_arc(ctx, l->you, (8 + 18 * ripple / 1000) * PX, 0, TRIG_MAX_ANGLE, 2 * PX, GColorSunsetOrange);
  else if (!any && ms > 0) app_rest(l->here && !l->off ? RIPPLES - ms % RIPPLES : RIPPLES);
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

// Everything over the chart, the wearer first.
static void front(GContext *ctx, const State *st, const Land *l) {
  char hour[4], minute[4], s[64];
  Look look = l->dark ? NIGHT_LOOK : DAY_LOOK;
  text_hour(&st->t, hour, sizeof(hour));
  text_minute(&st->t, minute, sizeof(minute));

  if (l->here && !l->off) wearer(ctx, l->you, l->heading, old(st->now));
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

static void draw(GContext *ctx, const State *st) {
  bool night = life_night(st->now), dark = app_option(OPT_COLORS) == BY_SUN ? night : app_option(OPT_COLORS) == DARK;
  Land l = land(st, dark, night);
  if (!still_show(ctx)) {
    behind(ctx, &l);
    if (st->ms && !(l.moves && st->ms < MOVE_FOR) && still_begin(ctx)) {
      front(ctx, st, &l);
      still_keep(ctx);
    }
  }
  life(ctx, st, &l);
  if (!still_front(ctx)) front(ctx, st, &l);
}

int main(void) { app_run(&(Face){ .init = init, .draw = draw, .ask_every = ask_every, .moves = true, .frame = FRAME, .turns = OPT_OWN, .options = "0023000000" }); }
