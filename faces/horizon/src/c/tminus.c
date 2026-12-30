#include "styles.h"
#include <stdlib.h>
#include <string.h>

// T-minus: the countdown to a launch (DATA, from pkjs/launches.js). The rocket leaves the pad only once the schedule says
// it flew: a clock that has run out isn't a launch. Before that it's a shape until there's a time, floodlit in its last day and
// steaming in its last hour, and it climbs away in the hour after. A date that's only a day or a month, or a hold, says so instead of
// counting down to a time nobody has set.
#define X 162
#define ROOM 146
#define STALE (24 * 3600)   // a schedule older than this says how old it is
#define SOON (90 * 60)
#define ASK_SOON (5 * 60)
#define ROCKET_X 58
#define GROUND 232
#define LIT (24 * 3600)
#define STEAMING 3600
#define BLINK 500           // ms the tower's light is on, and off
#define STEAM_FOR 2500      // ms the steam takes out and back

typedef enum { STATE_GO, STATE_UNCONFIRMED, STATE_HOLD, STATE_FLOWN, STATE_FAILED } LaunchState;
typedef struct {
  time_t at, heard;         // liftoff, and when the schedule was asked
  int exact;                // 2 to the minute, 1 about an hour, 0 only a date
  LaunchState state;
  char name[40], site[40], date[16];
} Launch;

static const Glyphs *s_count;
static void init(void) { s_count = glyphs_load(RESOURCE_ID_COUNT); }

static bool read_launch(Launch *l) {
  const char *d = data_text(SLOT_DATA);
  char s[16];
  *l = (Launch){ 0 };
  if (data_field(d, 0, s, sizeof(s))) l->heard = strtol(s, NULL, 10);
  if (!l->heard) return false; // another style's: its digits may be more than a number holds, and atoi() stops the face on those
  if (data_field(d, 1, s, sizeof(s))) l->at = strtol(s, NULL, 10);
  if (data_field(d, 2, s, sizeof(s))) l->exact = atoi(s);
  if (data_field(d, 3, s, sizeof(s))) l->state = atoi(s);
  data_field(d, 5, l->site, sizeof(l->site));
  data_field(d, 6, l->date, sizeof(l->date));
  return data_field(d, 4, l->name, sizeof(l->name)) && l->at;
}

int tminus_ask_every(time_t now) {
  Launch l;
  return read_launch(&l) && l.exact && labs(l.at - now) < SOON ? ASK_SOON : 10 * 60;
}

static void fill(GContext *ctx, int x0, int y0, int x1, int y1, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x0, y0, x1 - x0, y1 - y0), 0, GCornerNone);
}

static void line(GContext *ctx, int x0, int y0, int x1, int y1, int width) {
  paint_line(ctx, PT(x0, y0), PT(x1, y1), width, GColorLightGray);
}

// What the pad shows: a rocket's shape, waiting, floodlit, steaming, climbing; or just the pad, when the launch failed.
typedef enum { SHAPE, WAITING, FLOODLIT, STEAM, CLIMBING, EMPTY } Pad;

static Pad pad(const Launch *l, int left) {
  if (l->state == STATE_FAILED) return EMPTY;
  if (!l->exact) return SHAPE;
  if (l->state == STATE_FLOWN) return CLIMBING;
  if (l->state != STATE_GO || left <= 0) return WAITING; // on hold, not confirmed, or late
  return left <= STEAMING ? STEAM : left <= LIT ? FLOODLIT : WAITING;
}

static void puffs(GContext *ctx, const int8_t (*at)[3], int n, int32_t spread) { // units, further out
  for (int i = 0; i < n; i++) paint_disc(ctx, (Pt){ (ROCKET_X + at[i][0]) * PX + (at[i][0] > 0 ? spread : -spread), (GROUND + at[i][1]) * PX }, at[i][2] * PX, GColorLightGray);
}

static void tower(GContext *ctx, bool joined, bool light) {
  for (int y = 112; y < GROUND; y += 12) {
    line(ctx, 26, y, 38, y + 12, 24);
    line(ctx, 38, y, 26, y + 12, 24);
  }
  line(ctx, 26, 108, 26, GROUND, 2 * PX);
  line(ctx, 38, 108, 38, GROUND, 2 * PX);
  for (int y = 132; joined && y <= 170; y += 38) line(ctx, 38, y, 52, y, 2 * PX);
  if (light) paint_disc(ctx, PT(32, 103), 4 * PX, GColorRed);
}

static void rocket(GContext *ctx, Pad p, int since, int ms) {
  static const Pt booster[] = { PT(-4, -4), PT(-4, -70), PT(0, -80), PT(4, -70), PT(4, -4) };
  static const Pt nose[] = { PT(-7, -92), PT(-5, -110), PT(0, -132), PT(5, -110), PT(7, -92) };
  static const Pt fire[] = { PT(-9, 0), PT(9, 0), PT(4, 34), PT(0, 52), PT(-4, 34) }, core[] = { PT(-4, 0), PT(4, 0), PT(0, 26) };
  static const Pt low[] = { PT(-9, 0), PT(9, 0), PT(4, 26), PT(0, 40), PT(-4, 26) };
  static const Pt beam[] = { PT(101, 229), PT(105, 229), PT(78, 98), PT(42, 98) };
  static const int8_t smoke[][3] = { { -22, 2, 16 }, { 20, 2, 18 }, { 0, 2, 14 }, { -42, 2, 10 }, { 44, 2, 11 } };
  static const int8_t steam[][3] = { { -19, -5, 7 }, { 19, -5, 8 }, { 28, -2, 5 }, { -28, -2, 5 } };
  bool up = p == CLIMBING;
  int x = ROCKET_X, minutes = since / 60, base = up ? 182 - (minutes < 60 ? minutes : 60) : GROUND;
  // The one thing that moves: the flame, the steam spreading, or the tower's light.
  if (up) {
    if (ms / 120 % 2) paint_shape(ctx, low, ARRAY_LENGTH(low), PT(x, base), 0, GColorChromeYellow, 0, GColorBlack);
    else paint_shape(ctx, fire, ARRAY_LENGTH(fire), PT(x, base), 0, GColorChromeYellow, 0, GColorBlack);
    paint_shape(ctx, core, ARRAY_LENGTH(core), PT(x, base), 0, GColorYellow, 0, GColorBlack);
    puffs(ctx, smoke, ARRAY_LENGTH(smoke), 0);
  } else {
    if (p == FLOODLIT || p == STEAM) {
      paint_fill(ctx, beam, ARRAY_LENGTH(beam), GColorDarkGray);
      paint_disc(ctx, PT(103, 229), 3 * PX, GColorPastelYellow);
    }
    tower(ctx, p == WAITING || p == FLOODLIT, p != STEAM && ms / BLINK % 2);
  }
  if (p == EMPTY) return;
  GColor white = p == SHAPE ? GColorDarkGray : GColorWhite;
  paint_shape(ctx, booster, ARRAY_LENGTH(booster), PT(x - 13, base), 0, white, 0, GColorBlack);
  paint_shape(ctx, booster, ARRAY_LENGTH(booster), PT(x + 13, base), 0, white, 0, GColorBlack);
  fill(ctx, x - 8, base - 92, x + 8, base - 3, p == SHAPE ? GColorDarkGray : GColorRajah);
  paint_shape(ctx, nose, ARRAY_LENGTH(nose), PT(x, base), 0, white, 0, GColorBlack);
  if (p == STEAM) puffs(ctx, steam, ARRAY_LENGTH(steam), motion_wave(ms, STEAM_FOR, 0, 4 * PX));
}

// "2d 06:41", "06:41", or "+ 0:12" since.
static void count(int seconds, char *out, size_t size) {
  int m = seconds > 0 ? (seconds + 59) / 60 : -seconds / 60, days = m / (24 * 60);
  if (seconds <= 0) snprintf(out, size, "+ %d:%02d", m / 60, m % 60);
  else if (days) snprintf(out, size, "%dd %02d:%02d", days, m / 60 % 24, m % 60);
  else snprintf(out, size, "%02d:%02d", m / 60, m % 60);
}

static void draw(GContext *ctx, const State *st) {
  static const struct { int16_t x, y; bool big; } stars[] = {
    { 80, 76, 0 }, { 133, 15, 1 }, { 171, 26, 0 }, { 91, 207, 0 }, { 112, 26, 0 }, { 118, 11, 0 }, { 83, 195, 0 }, { 83, 65, 0 }, { 243, 157, 1 }, { 236, 176, 0 }, { 96, 44, 0 } };
  Launch l;
  bool found = read_launch(&l);
  int left = l.at - st->now;
  bool gone = l.exact && left <= 0, flown = gone && l.state == STATE_FLOWN;
  char s[40], clock[8];

  for (unsigned i = 0; i < ARRAY_LENGTH(stars); i++) paint_disc(ctx, PT(stars[i].x, stars[i].y), stars[i].big ? 24 : 15, GColorLightGray);
  fill(ctx, 0, 232, 260, 260, GColorDarkGray);
  fill(ctx, 0, 231, 260, 233, GColorLightGray);
  rocket(ctx, found ? pad(&l, left) : SHAPE, -left, st->ms);
  text_clock(st->now, clock, sizeof(clock));
  text_keyed(ctx, clock, F_LECO_42, 150, 58, CENTER, GColorWhite, GColorBlack);

  if (found) {
    const char *label = "LIFTOFF IN";
    if (l.state == STATE_HOLD) label = "ON HOLD, WAS";
    else if (l.state == STATE_FAILED) label = "LAUNCH FAILED";
    else if (!l.exact) label = "NO EARLIER THAN";
    else if (gone) label = flown ? "LIFTOFF" : "T-0 PASSED";
    else if (l.state == STATE_UNCONFIRMED) label = "NOT CONFIRMED";
    else if (l.exact == 1) label = "LIFTOFF IN ABOUT";
    if (l.exact && l.state != STATE_HOLD) count(left, s, sizeof(s));
    else snprintf(s, sizeof(s), "%s", l.date);
    text_draw(ctx, label, F_GOTHIC_14B, X, 97, CENTER, GColorLightGray);
    glyphs_draw(ctx, s_count, s, X, 122, CENTER, GColorYellow);
    Font size = text_width(l.name, F_GOTHIC_24B) <= ROOM ? F_GOTHIC_24B : F_GOTHIC_18B;
    text_cut(l.name, sizeof(l.name), size, ROOM);
    text_draw(ctx, l.name, size, X, 159, CENTER, GColorWhite);
    if (st->now - l.heard > STALE) snprintf(l.site, sizeof(l.site), "AS OF %d DAYS AGO", (int)((st->now - l.heard) / STALE));
    text_cut(l.site, sizeof(l.site), F_GOTHIC_14, ROOM);
    text_draw(ctx, l.site, F_GOTHIC_14, X, 180, CENTER, GColorLightGray);
  } else {
    text_draw(ctx, "No launch", F_GOTHIC_28B, X, 122, CENTER, GColorWhite);
    text_draw(ctx, "found", F_GOTHIC_28B, X, 150, CENTER, GColorWhite);
  }
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 160, 205, CENTER, 132, GColorLightGray);
  if (!app_icons(ctx, GPoint(150, 16), 80)) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 150, 28, CENTER, 104, GColorLightGray);
}

const Style kTminus = { init, draw };
