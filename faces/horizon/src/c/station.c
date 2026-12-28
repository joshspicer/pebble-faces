#include "styles.h"
#include "kinds.h"
#include <string.h>

// Next stop: a Japanese station's name board. The time is this station, written in kanji above its digits; the line runs
// on from the last event to the next, as the stops either side of it, in the colour of the next one's kind.
// A train goes by as the light comes on, and another every so often.
#define TITLE_Y 204
#define TRAINS 8000         // ms from one to the next, and it takes so many
#define TRAIN_FOR 2400
#define APART 4             // px between the stops' titles

static const Glyphs *s_kanji[3]; // from the largest

static void init(void) {
  s_kanji[0] = glyphs_load(RESOURCE_ID_KANJI_30);
  s_kanji[1] = glyphs_load(RESOURCE_ID_KANJI_22);
  s_kanji[2] = glyphs_load(RESOURCE_ID_KANJI_20);
}

// 0 to 59 in kanji: 零, 九, 十, 二十三. Returns how many characters.
static int kanji(int n, char *out) {
  static const char *const kDigits[] = { "零", "一", "二", "三", "四", "五", "六", "七", "八", "九" };
  int count = 0;
  if (n >= 20) { strcat(out, kDigits[n / 10]); count++; }
  if (n >= 10) { strcat(out, "十"); count++; }
  if (n % 10 || !n) { strcat(out, kDigits[n % 10]); count++; }
  return count;
}

static void fill(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

// Three cars from one side to the other, over the line.
static void train(GContext *ctx, GColor color, int along) { // thousandths
  int front = 400 * along / 1000;
  for (int car = 0; car < 3; car++) {
    int x = front - 46 * (car + 1);
    fill(ctx, x, 141, 44, 22, GColorLightGray);
    fill(ctx, x, 156, 44, 4, color);
    for (int w = 0; w < 3; w++) fill(ctx, x + 5 + w * 13, 145, 9, 7, GColorBlack);
  }
}

// Its time and title, in its half of the dial.
static void stop(GContext *ctx, Event *e, bool next) {
  int room = (text_room(TITLE_Y, F_GOTHIC_18B, SCREEN_R) - APART) / 2, x = 130 + (next ? 1 : -1) * (room + APART) / 2;
  char clock[8];
  text_clock(e->start, clock, sizeof(clock));
  GColor color = next ? GColorBlack : GColorDarkGray;
  Font name = next ? F_GOTHIC_18B : F_GOTHIC_18;
  text_draw(ctx, clock, next ? F_GOTHIC_24B : F_GOTHIC_18B, x, next ? 183 : 184, CENTER, color);
  if (text_width(e->title, name) > room) name = F_GOTHIC_18; // narrower
  name = text_fit(e->title, sizeof(e->title), name, room);
  text_draw(ctx, e->title, name, x, TITLE_Y, CENTER, color);
}

static void draw(GContext *ctx, const State *st) {
  char name[32] = "", clock[8];
  Event e;
  int hour = clock_is_24h_style() ? st->t.tm_hour : (st->t.tm_hour + 11) % 12 + 1;
  int count = kanji(hour, name) + 1;
  strcat(name, "時");
  if (st->t.tm_min) {
    count += kanji(st->t.tm_min, name) + 1;
    strcat(name, "分");
  }

  fill(ctx, 0, 0, 260, 260, GColorWhite);
  // The longest, 二十三時五十八分, is smaller and a little lower, where the dial's wider.
  if (count > 7) glyphs_draw(ctx, s_kanji[2], name, 130, 53, CENTER, GColorBlack);
  else glyphs_draw(ctx, s_kanji[count > 5], name, 130, 48, CENTER, GColorBlack);
  text_clock(st->now, clock, sizeof(clock));
  text_draw(ctx, clock, F_LECO_60, 130, 101, CENTER, GColorBlack);

  bool more = data_next_event(st->now, &e);
  GColor color = kind_color(more ? e.start : 0, false);
  fill(ctx, 0, 140, 260, 24, color);
  fill(ctx, 118, 140, 24, 24, GColorWhite);
  fill(ctx, 121, 143, 18, 18, GColorBlack);
  static const Pt onward[] = { PT(222, 144), PT(236, 152), PT(222, 160) };
  paint_fill(ctx, onward, 3, GColorWhite);
  int by = motion_pass(st->ms, TRAINS, TRAIN_FOR, NULL);
  if (by) train(ctx, color, by);

  if (data_last_event(st->now, &e)) stop(ctx, &e, false);
  if (more && data_next_event(st->now, &e)) stop(ctx, &e, true);
  else text_draw(ctx, "Last stop", F_GOTHIC_18B, 184, 190, CENTER, GColorBlack);
  if (!app_icons(ctx, GPoint(130, 219), 100)) other_spot(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, 227, text_room(227, F_GOTHIC_18B, SCREEN_R), GColorDarkGray);
  other_spot(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 243, text_room(243, F_GOTHIC_18, SCREEN_R), GColorDarkGray);
}

const Style kStation = { init, draw };
