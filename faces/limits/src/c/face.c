#include "core/app.h"
#include "core/data.h"
#include "core/spots.h"
#include <stdlib.h>

// Solo limits: the airport's wind, its crosswind and its gusts, each against the wearer's own limit (DATA, from the
// settings), all three limits at one line. A bar over the line changes colour. It shows numbers, with how old the report
// is; it never says go. A limit the wearer hasn't entered is asked for, not guessed.
#define TOP 98
#define BASE 186
#define COLUMNS 3
#define HALF 26
#define UNKNOWN (-1)

static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

// A column's bar as far as the limit's line and a little over, behind the line itself.
static void bar(GContext *ctx, int x, int value, int limit) {
  box(ctx, x - HALF - 1, TOP, 2, BASE - TOP, GColorDarkGray);
  box(ctx, x + HALF - 1, TOP, 2, BASE - TOP, GColorDarkGray);
  box(ctx, x - HALF - 1, BASE - 1, 2 * HALF + 2, 2, GColorDarkGray);
  if (value <= 0 || !limit) return;
  int h = (BASE - TOP) * value / limit, most = BASE - TOP + 5;
  if (h > most) h = most;
  box(ctx, x - 24, BASE - h, 48, h, value > limit ? GColorChromeYellow : GColorWhite);
}

static void draw(GContext *ctx, const State *st) {
  static const char *const kNames[COLUMNS] = { "WIND", "CROSS", "GUST" };
  Report r = data_report(st->now);
  bool wind = r.fresh && r.wind >= 0;
  int values[COLUMNS] = { wind ? r.wind : UNKNOWN, wind && r.runways ? r.cross : UNKNOWN,
                          wind ? (r.gust > r.wind ? r.gust - r.wind : 0) : UNKNOWN };
  int limits[COLUMNS], missing = 0;
  char s[32];

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, 45, CENTER, GColorWhite);
  for (int i = 0; i < COLUMNS; i++) {
    limits[i] = data_field(data_text(SLOT_DATA), i, s, sizeof(s)) ? atoi(s) : 0;
    missing += !limits[i];
    bar(ctx, 66 + i * 64, values[i], limits[i]);
  }
  box(ctx, 20, TOP - 3, 220, 6, GColorBlack);
  box(ctx, 20, TOP - 1, 220, 3, GColorYellow);
  for (int i = 0; i < COLUMNS; i++) {
    int x = 66 + i * 64;
    bool behind = limits[i] && values[i] * 4 > limits[i]; // the bar reaches behind its name
    text_draw(ctx, kNames[i], F_GOTHIC_14B, x, 176, CENTER, behind ? GColorBlack : GColorLightGray);
    snprintf(s, sizeof(s), limits[i] ? "MAX %d" : "MAX ?", limits[i]);
    text_draw(ctx, s, F_GOTHIC_14B, x, 82, CENTER, GColorLightGray);
    snprintf(s, sizeof(s), values[i] == UNKNOWN ? "-" : "%d", values[i]);
    text_draw(ctx, s, F_GOTHIC_24B, x, 204, CENTER, GColorWhite);
  }

  int minutes = (st->now - r.at) / 60;
  if (missing == COLUMNS) snprintf(s, sizeof(s), "SET LIMITS IN SETTINGS");
  else if (!r.known || !r.at) snprintf(s, sizeof(s), "%s NO REPORT", r.id);
  else if (minutes < 120) snprintf(s, sizeof(s), "%s %d MIN AGO", r.id, minutes < 0 ? 0 : minutes);
  else if (minutes < 48 * 60) snprintf(s, sizeof(s), "%s %d HR AGO", r.id, minutes / 60);
  else snprintf(s, sizeof(s), "%s %d DAYS AGO", r.id, minutes / (24 * 60));
  text_draw(ctx, s, F_GOTHIC_14B, 130, 228, CENTER, GColorLightGray);
  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_14B, 130, 19, CENTER, 86, GColorLightGray);
  if (!app_icons(ctx, GPoint(130, 237), 70)) spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_14, 130, 244, CENTER, 84, GColorLightGray);
}

int main(void) { app_run(&(Face){ .draw = draw, .options = "00030" }); }
