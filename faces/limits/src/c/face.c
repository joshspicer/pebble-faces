#include "ahead.h"
#include "core/app.h"
#include "core/data.h"
#include "core/paint.h"
#include "core/spots.h"

// Solo limits: the airport's wind, its crosswind and its gusts, each against the wearer's own limit, all three limits at one line.
// A solid bar is what the report says now; stripes above it are the worst that's forecast. Over the line, either changes colour.
// It only ever says what's over, never go. A limit the wearer hasn't entered is asked for, not guessed. Two wrist flicks show the
// worst of the airports nearby for a moment.
#define TOP 98
#define BASE 186
#define OVER 5       // px a bar goes past the line
#define X(i) (66 + (i) * 64)
#define HALF 26
#define BAR 24       // half a bar's width
#define APART 62     // px a column's number has
#define NEAR_FOR 8   // seconds
#define SPOT_1_Y 19
#define SPOT_2_Y 238
#define OVER_COLOR GColorChromeYellow
#define NAME_COLOR GColorLightGray

static const char *const kNames[COLUMNS] = { "WIND", "CROSS", "GUST" };

static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

static int height(int value, int limit) {
  int h = value > 0 && limit ? (BASE - TOP) * value / limit : 0, most = BASE - TOP + OVER;
  return h > most ? most : h;
}

// A solid bar over its name: letters it covers turn black.
static void solid(GContext *ctx, int x, int h, GColor color) {
  Canvas cv = paint_begin(ctx);
  for (int y = BASE - h; y < BASE; y++) {
    uint8_t *row = gbitmap_get_data_row_info(cv.fb, y).data;
    for (int px = x - BAR; px < x + BAR; px++) row[px] = row[px] == NAME_COLOR.argb ? GColorBlackARGB8 : color.argb;
  }
  paint_end(ctx, &cv);
}

// A column's frame, its bar and name, and stripes from the bar up to the worst ahead; all behind the limit's line.
static void column(GContext *ctx, int i, int now, int worst, int limit) {
  int x = X(i);
  box(ctx, x - HALF - 1, TOP, 2, BASE - TOP, GColorDarkGray);
  box(ctx, x + HALF - 1, TOP, 2, BASE - TOP, GColorDarkGray);
  box(ctx, x - HALF - 1, BASE - 1, 2 * HALF + 2, 2, GColorDarkGray);
  int h = height(now, limit), up = height(worst, limit);
  if (up > h) {
    Canvas cv = paint_begin(ctx);
    for (int y = BASE - up; y < BASE - h; y++) {
      for (int px = x - BAR; px < x + BAR; px++) {
        if ((px + y) % 6 < 2) paint_dot(&cv, px, y, 16, worst > limit ? OVER_COLOR : GColorLightGray);
      }
    }
    paint_end(ctx, &cv);
  }
  text_keyed(ctx, kNames[i], F_GOTHIC_14B, x, 176, CENTER, NAME_COLOR, GColorBlack);
  if (h) solid(ctx, x, h, now > limit ? OVER_COLOR : GColorWhite);
}

// "9", or "4 > 9" when what's ahead goes over: as large as there's room for.
static void number(GContext *ctx, int x, int y, int now, int ahead) {
  char s[32], n[12];
  snprintf(n, sizeof(n), now == UNKNOWN ? "-" : "%d", now);
  if (ahead == UNKNOWN) snprintf(s, sizeof(s), "%s", n);
  else snprintf(s, sizeof(s), "%s > %d", n, ahead);
  text_draw(ctx, s, text_width(s, F_GOTHIC_24B) > APART ? F_GOTHIC_18B : F_GOTHIC_24B, x, y, CENTER, GColorWhite);
}

static void age(char *s, size_t size, const Report *r, time_t now) {
  int minutes = (now - r->at) / 60;
  if (minutes < 120) snprintf(s, size, "%s %d MIN AGO", r->id, minutes < 0 ? 0 : minutes);
  else if (minutes < 48 * 60) snprintf(s, size, "%s %d HR AGO", r->id, minutes / 60);
  else snprintf(s, size, "%s %d DAYS AGO", r->id, minutes / (24 * 60));
}

// The first that will go over and isn't already: "CROSS OVER FROM 16:00". False if none will.
static bool coming(char *s, size_t size, const Ahead *a, const int now[COLUMNS], const int limits[COLUMNS], time_t at) {
  int first = COLUMNS;
  for (int i = 0; i < COLUMNS; i++) {
    if (a->from[i] && now[i] <= limits[i] && (first == COLUMNS || a->from[i] < a->from[first])) first = i;
  }
  if (first == COLUMNS) return false;
  char time[8];
  text_clock(a->from[first], time, sizeof(time));
  if (a->from[first] <= at) snprintf(s, size, "%s OVER THIS HOUR", kNames[first]);
  else snprintf(s, size, "%s OVER FROM %s", kNames[first], time);
  return true;
}

static void draw(GContext *ctx, const State *st) {
  Report r = data_report(st->now);
  bool wind = r.fresh && r.wind >= 0, missing = true;
  int now[COLUMNS] = { wind ? r.wind : UNKNOWN, wind && r.runways ? r.cross : UNKNOWN,
                       wind ? (r.gust > r.wind ? r.gust - r.wind : 0) : UNKNOWN };
  int limits[COLUMNS];
  char s[40];
  Near near;
  ahead_limits(limits);
  Ahead ahead = ahead_forecast(st->now, limits);
  bool around = st->more && ahead_near(st->now, &near);

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, 45, CENTER, GColorWhite);
  for (int i = 0; i < COLUMNS; i++) {
    missing &= !limits[i];
    if (around) column(ctx, i, near.worst[i], UNKNOWN, limits[i]);
    else column(ctx, i, now[i], ahead.worst[i], limits[i]);
  }
  box(ctx, 20, TOP - 3, 220, 6, GColorBlack);
  box(ctx, 20, TOP - 1, 220, 3, GColorYellow);
  for (int i = 0; i < COLUMNS; i++) {
    int value = around ? near.worst[i] : now[i];
    snprintf(s, sizeof(s), limits[i] ? "MAX %d" : "MAX ?", limits[i]);
    text_draw(ctx, s, F_GOTHIC_14B, X(i), 82, CENTER, GColorLightGray);
    if (around) {
      number(ctx, X(i), 202, value, UNKNOWN);
      if (strcmp(near.airport[i], r.faa)) text_draw(ctx, near.airport[i], F_GOTHIC_14B, X(i), 217, CENTER, GColorLightGray);
    } else number(ctx, X(i), 202, value, ahead.from[i] && ahead.worst[i] > value ? ahead.worst[i] : UNKNOWN);
  }

  if (st->more) snprintf(s, sizeof(s), around ? "WORST WITHIN 25 NM" : "NO REPORTS NEARBY");
  else if (missing) snprintf(s, sizeof(s), "SET LIMITS IN SETTINGS");
  else if (!r.known || !r.at) snprintf(s, sizeof(s), "%s NO REPORT", r.id);
  else if (!r.fresh || !coming(s, sizeof(s), &ahead, now, limits, st->now)) age(s, sizeof(s), &r, st->now);
  text_draw(ctx, s, F_GOTHIC_14B, 130, st->more ? 233 : 222, CENTER, GColorLightGray);
  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_14B, 130, SPOT_1_Y, CENTER, text_room(SPOT_1_Y, F_GOTHIC_14B, SCREEN_R), GColorLightGray);
  if (st->more || app_icons(ctx, GPoint(130, 232), 70)) return;
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_14, 130, SPOT_2_Y, CENTER, text_room(SPOT_2_Y, F_GOTHIC_14, SCREEN_R), GColorLightGray);
}

int main(void) { app_run(&(Face){ .draw = draw, .more_for = NEAR_FOR, .options = "00030" }); }
