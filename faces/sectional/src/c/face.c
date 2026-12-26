#include "core/app.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"
#include "core/spots.h"

// Sectional: the time set as a chart's maximum elevation figure, big hours and small raised minutes, in a ring of 60
// dashes that thicken as the minutes go. Under it a field as charts draw one, then the airport and its flight category
// (while its report is fresh), and a spot for the date and the time in UTC. The other's over the figure. The shores are only
// decoration.
#define INK GColorDukeBlue
#define RING (117 * PX)
#define FIGURE_TOP 65
#define FIGURE_GAP 6
#define FIELD_Y 203
#define FIELD_ROOM 156 // inside the ring at that height

static const Glyphs *s_hour, *s_minute;

static void init(void) {
  s_hour = glyphs_load(RESOURCE_ID_HOUR);
  s_minute = glyphs_load(RESOURCE_ID_MINUTE);
}

static const Pt kWater[] = {
  PT(0, 0), PT(88, 0), PT(78.4, 12.1), PT(68.7, 22.9), PT(59.4, 33.1), PT(50.8, 42.9), PT(43.5, 53.1), PT(37.7, 63.9),
  PT(34, 76), PT(31, 89.8), PT(27.6, 102.5), PT(24.2, 114.5), PT(21.5, 126.5), PT(19.8, 139.1), PT(19.8, 152.7),
  PT(22, 168), PT(23.7, 181.1), PT(22.5, 193.2), PT(19.2, 205), PT(14.5, 217.1), PT(9.3, 229.9), PT(4.2, 244), PT(0, 260) };
static const Pt kLowland[] = {
  PT(260, 30), PT(243.7, 44), PT(233.4, 59.7), PT(228.1, 76.4), PT(226.8, 93.6), PT(228.3, 110.3), PT(231.8, 126),
  PT(236, 140), PT(234.7, 160), PT(228.9, 177.6), PT(220.4, 193.7), PT(211.2, 209.2), PT(203.5, 224.8), PT(199.1, 241.5),
  PT(200, 260), PT(260, 260) };

// A box round x, y; charts outline runways over 8,069 ft and fill the rest.
static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

static void field(GContext *ctx) {
  box(ctx, 121, 166, 20, 12, INK);
  box(ctx, 120, 153, 9, 38, INK);
  box(ctx, 123, 155, 3, 34, GColorWhite);
  box(ctx, 134, 162, 9, 20, INK);
  box(ctx, 137, 164, 3, 16, GColorWhite);
}

// "PAINE (PAE) VFR", less the name where there's no room for it.
static void airport(GContext *ctx, const Report *r) {
  char s[40], code[8];
  const char *category = r->fresh ? r->category : "";
  snprintf(code, sizeof(code), r->name[0] ? "(%s)" : "%s", r->faa);
  snprintf(s, sizeof(s), "%s%s%s%s%s", r->name, r->name[0] ? " " : "", code, category[0] ? " " : "", category);
  if (text_width(s, F_GOTHIC_18B) > FIELD_ROOM) snprintf(s, sizeof(s), "%s%s%s", r->faa, category[0] ? " " : "", category);
  text_draw(ctx, s, F_GOTHIC_18B, 130, FIELD_Y, CENTER, INK);
}

static void draw(GContext *ctx, const State *st) {
  Report r = data_report(st->now);
  char hour[4], minute[4];
  text_hour(&st->t, hour, sizeof(hour));
  text_minute(&st->t, minute, sizeof(minute));

  box(ctx, 0, 0, 260, 260, GColorPastelYellow);
  paint_fill(ctx, kWater, ARRAY_LENGTH(kWater), GColorCeleste);
  for (unsigned i = 1; i + 1 < ARRAY_LENGTH(kWater); i++) paint_line(ctx, kWater[i], kWater[i + 1], 24, GColorCobaltBlue);
  paint_fill(ctx, kLowland, ARRAY_LENGTH(kLowland), GColorMintGreen);
  for (int i = 0; i < 60; i++) {
    bool gone = i < st->t.tm_min;
    paint_arc(ctx, MIDDLE, RING, DEG(i * 6 + 1.3), DEG(i * 6 + 4.7), gone ? 9 * PX : 4 * PX, gone ? INK : GColorBabyBlueEyes);
  }

  GSize big = glyphs_size(s_hour, hour), small = glyphs_size(s_minute, minute);
  int left = 130 - (big.w + FIGURE_GAP + small.w) / 2;
  glyphs_draw(ctx, s_hour, hour, left, FIGURE_TOP + big.h / 2, LEFT, INK);
  glyphs_draw(ctx, s_minute, minute, left + big.w + FIGURE_GAP, FIGURE_TOP + small.h / 2, LEFT, INK);
  field(ctx);
  if (r.known) airport(ctx, &r);
  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, 222, CENTER, 106, INK);
  if (!app_icons(ctx, GPoint(130, 38), 80)) spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 45, CENTER, 104, INK);
}

int main(void) { app_run(&(Face){ .init = init, .draw = draw, .options = "00230" }); }
