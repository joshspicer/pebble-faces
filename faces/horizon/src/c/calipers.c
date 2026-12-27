#include "styles.h"
#include "kinds.h"

// Calipers: a pair of calipers on a scale of hours, the fixed jaw at now and the sliding one at the next event, so the
// gap between them is the time left. They close as it comes, and the sliding one has the colour of the event's kind. With no event in the next day there's only now.
#define SCALE_TOP 92
#define SCALE_BOTTOM 124
#define NOW_X 56
#define SPAN 148            // the most the jaws open, px
#define HOUR_MOST 36        // an hour's width, px, when the event's near
#define LABEL_ROOM 26       // hours are numbered at least this far apart
#define EVENT_Y 223
#define SLIDE 14            // px the jaw slides to the event as the wrist is raised

static void fill(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

// A jaw whose measuring edge is at x, its body on the side `away` (-1 left, 1 right).
static void jaw(GContext *ctx, int32_t x, int away, GColor color) {
  Pt pts[] = { { 0, 84 * PX }, { 0, 186 * PX }, { away * 9 * PX, 176 * PX }, { away * 26 * PX, 130 * PX }, { away * 26 * PX, 84 * PX } };
  paint_shape(ctx, pts, ARRAY_LENGTH(pts), (Pt){ x, 0 }, 0, color, 2 * PX, GColorBlack);
}

// Hours a label may skip, the least of these that leaves room.
static int label_every(int hour) {
  static const uint8_t kEvery[] = { 1, 2, 3, 6, 12 };
  unsigned i = 0;
  while (i + 1 < ARRAY_LENGTH(kEvery) && kEvery[i] * hour < LABEL_ROOM * PX) i++;
  return kEvery[i];
}

static void scale(GContext *ctx, const State *st, int hour, int32_t slide) {
  fill(ctx, 0, SCALE_TOP, 260, SCALE_BOTTOM - SCALE_TOP, GColorLightGray);
  int now = st->t.tm_hour * 60 + st->t.tm_min, step = hour >= 20 * PX ? 15 : 60, every = label_every(hour);
  for (int m = now / step * step - 6 * 60; ; m += step) {
    int32_t x = NOW_X * PX + (int32_t)(m - now) * hour / 60;
    if (x > 262 * PX) break;
    if (x < 0) continue;
    int px = x / PX, tall = m % 60 ? 6 : 13;
    paint_line(ctx, (Pt){ x, SCALE_BOTTOM * PX }, (Pt){ x, (SCALE_BOTTOM - tall) * PX }, 2 * PX, GColorBlack);
    // Numbers only where neither jaw covers them, nor the edge.
    bool between = px > NOW_X + 8 && px < slide / PX - 11, past = px > slide / PX + 34 && px < 235;
    if (m % 60 || m / 60 % every || !(between || past)) continue;
    char s[4];
    int h = m / 60 % 24;
    snprintf(s, sizeof(s), "%d", clock_is_24h_style() ? h : (h + 11) % 12 + 1);
    text_draw(ctx, s, F_GOTHIC_18B, px, 103, CENTER, GColorBlack);
  }
}

static void arrow(GContext *ctx, int32_t from, int32_t to) {
  int32_t y = 177 * PX;
  paint_line(ctx, (Pt){ from, y }, (Pt){ to, y }, 2 * PX, GColorLightGray);
  for (int side = -1; side <= 1; side += 2) {
    paint_line(ctx, (Pt){ from, y }, (Pt){ from + 7 * PX, y + side * 5 * PX }, 2 * PX, GColorLightGray);
    paint_line(ctx, (Pt){ to, y }, (Pt){ to - 7 * PX, y + side * 5 * PX }, 2 * PX, GColorLightGray);
  }
}

static void draw(GContext *ctx, const State *st) {
  Event e;
  char s[16], clock[8];
  bool busy = data_next_event(st->now, &e);
  int gap = busy ? (e.start - st->now + 59) / 60 : 0; // minutes
  int hour = busy && gap * HOUR_MOST > SPAN * 60 ? SPAN * 60 * PX / gap : HOUR_MOST * PX;
  int32_t slide = busy ? NOW_X * PX + (int32_t)gap * hour / 60 : 400 * PX;

  text_clock(st->now, clock, sizeof(clock));
  text_draw(ctx, clock, F_LECO_42, 130, 51, CENTER, GColorWhite);
  other_spot(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, 24, text_room(24, F_GOTHIC_18B, SCREEN_R), GColorLightGray);
  other_spot(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 242, 90, GColorLightGray);
  scale(ctx, st, hour, slide);
  jaw(ctx, NOW_X * PX, -1, GColorWhite);
  app_icons(ctx, GPoint(130, 67), 110);
  if (!busy) {
    text_draw(ctx, "No events", F_GOTHIC_28B, 140, 151, CENTER, GColorWhite);
    text_draw(ctx, "in the next day", F_GOTHIC_18B, 140, 177, CENTER, GColorLightGray);
    return;
  }
  int32_t left = st->ms ? MOVE_FOR - st->ms : 0;
  jaw(ctx, slide + left * left / MOVE_FOR * SLIDE * PX / MOVE_FOR, 1, kind_color(e.start, true));

  if (gap < 60) snprintf(s, sizeof(s), "%d min", gap);
  else snprintf(s, sizeof(s), "%dh %02dm", gap / 60, gap % 60);
  int x = slide / PX, w = text_width(s, F_GOTHIC_28B);
  if (x - NOW_X >= w + 8) {
    text_draw(ctx, s, F_GOTHIC_28B, (NOW_X + x) / 2, 151, CENTER, GColorWhite);
    arrow(ctx, (NOW_X + 4) * PX, slide - 4 * PX);
  } else {
    text_draw(ctx, s, F_GOTHIC_28B, x + 34, 151, LEFT, GColorWhite);
  }
  struct tm at = *localtime(&e.start);
  text_clock(e.start, clock, sizeof(clock));
  char day[8] = "";
  if (at.tm_yday != st->t.tm_yday) text_day(&at, day, sizeof(day));
  snprintf(s, sizeof(s), "%s%s%s", day, day[0] ? " " : "", clock);
  text_draw(ctx, s, F_GOTHIC_18B, 130, 204, CENTER, GColorLightGray);
  Font font = text_fit(e.title, sizeof(e.title), F_GOTHIC_24B, text_room(EVENT_Y, F_GOTHIC_24B, SCREEN_R));
  text_draw(ctx, e.title, font, 130, EVENT_Y, CENTER, GColorWhite);
}

const Style kCalipers = { NULL, draw };
