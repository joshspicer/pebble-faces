#include "styles.h"
#include "core/italian.h"

// Al mercato: the hour is how many you bought, in the right plural, and as many of them round the dial. The food
// changes every hour, and goes with what's on (words.c). The last one bought hops now and then. The hours still to come are rings, which tell full from empty without colour.
#define RING (106 * PX)
#define ROOM 102            // px between the foods, at the spots
#define STRIDE 4
#define HOPS 3
#define HOP 9               // px
#define HOPPING 3500        // ms from one time to the next, and it takes so many
#define HOP_FOR 1000

static void init(void) { serif_load(SERIF_34); }

static Pt by(Pt c, int x, int y) { return (Pt){ c.x + x * PX, c.y + y * PX }; }

static void leaf(GContext *ctx, Pt c, int degrees, GColor color) {
  static const Pt shape[] = { PT(-2.8, 0), PT(2.8, 0), PT(0, -9) };
  paint_shape(ctx, shape, 3, c, DEG(degrees), color, 0, color);
}

static void tomato(GContext *ctx, Pt c) {
  paint_oval(ctx, by(c, 0, 1), 16 * PX, 14 * PX, 0, GColorRed);
  for (int a = -70; a <= 70; a += 47) leaf(ctx, by(c, 0, -10), a, GColorDarkGreen);
  paint_line(ctx, by(c, 0, -11), by(c, 1, -18), 40, GColorDarkGreen);
}
static void lemon(GContext *ctx, Pt c) {
  paint_oval(ctx, c, 17 * PX, 11 * PX, DEG(-25), GColorYellow);
  paint_oval(ctx, by(c, 15, -7), 4 * PX, 4 * PX, 0, GColorYellow);
  paint_oval(ctx, by(c, -16, 7), 4 * PX, 3 * PX, 0, GColorYellow);
}
static void orange(GContext *ctx, Pt c) {
  paint_disc(ctx, by(c, 0, 1), 14 * PX, GColorChromeYellow);
  paint_oval(ctx, by(c, 5, -14), 6 * PX, 3 * PX, DEG(-20), GColorIslamicGreen);
}
static void apple(GContext *ctx, Pt c) {
  paint_line(ctx, by(c, 0, -8), by(c, 3, -17), 40, GColorWindsorTan);
  paint_oval(ctx, by(c, -5, 1), 10 * PX, 13 * PX, 0, GColorIslamicGreen);
  paint_oval(ctx, by(c, 5, 1), 10 * PX, 13 * PX, 0, GColorIslamicGreen);
}
static void egg(GContext *ctx, Pt c) {
  paint_oval(ctx, by(c, 0, 3), 12 * PX, 12 * PX, 0, GColorWhite);
  paint_oval(ctx, by(c, 0, -1), 10 * PX, 15 * PX, 0, GColorWhite);
}
static void aubergine(GContext *ctx, Pt c) {
  paint_oval(ctx, by(c, -5, 6), 11 * PX, 12 * PX, DEG(45), GColorPurpureus);
  paint_oval(ctx, by(c, 3, -2), 7 * PX, 12 * PX, DEG(45), GColorPurpureus);
  paint_oval(ctx, by(c, 10, -9), 6 * PX, 5 * PX, DEG(45), GColorIslamicGreen);
  paint_line(ctx, by(c, 11, -10), by(c, 15, -15), 48, GColorIslamicGreen);
}
static void mushroom(GContext *ctx, Pt c) {
  static const Pt stem[] = { PT(-5, 0), PT(5, 0), PT(7, 15), PT(-7, 15) };
  static const Pt cap[] = { PT(-17, 2), PT(-15, -7), PT(-8, -14), PT(0, -16), PT(8, -14), PT(15, -7), PT(17, 2) };
  paint_shape(ctx, stem, 4, c, 0, GColorWhite, 0, GColorWhite);
  paint_shape(ctx, cap, ARRAY_LENGTH(cap), c, 0, GColorWindsorTan, 0, GColorWindsorTan);
}
static void pear(GContext *ctx, Pt c) {
  paint_line(ctx, by(c, 1, -10), by(c, 4, -18), 40, GColorWindsorTan);
  paint_oval(ctx, by(c, 0, 5), 12 * PX, 11 * PX, 0, GColorSpringBud);
  paint_oval(ctx, by(c, 1, -5), 7 * PX, 11 * PX, 0, GColorSpringBud);
}
static void carrot(GContext *ctx, Pt c) {
  static const Pt root[] = { PT(-7, -6), PT(-3, -9), PT(3, -9), PT(7, -6), PT(1, 17), PT(-1, 17) };
  for (int a = -30; a <= 30; a += 30) leaf(ctx, by(c, 0, -8), a, GColorIslamicGreen);
  paint_shape(ctx, root, ARRAY_LENGTH(root), c, 0, GColorOrange, 0, GColorOrange);
}
static void chilli(GContext *ctx, Pt c) {
  static const Pt pod[] = { PT(-4, -12), PT(4, -12), PT(7, -4), PT(6, 5), PT(0, 12), PT(-11, 16), PT(-3, 9), PT(-1, 2), PT(-3, -5) };
  paint_line(ctx, by(c, 0, -11), by(c, 4, -18), 48, GColorIslamicGreen);
  paint_shape(ctx, pod, ARRAY_LENGTH(pod), c, 0, GColorRed, 0, GColorRed);
  paint_oval(ctx, by(c, 0, -12), 5 * PX, 3 * PX, 0, GColorIslamicGreen);
}
static void olive(GContext *ctx, Pt c) {
  paint_oval(ctx, c, 11 * PX, 15 * PX, DEG(30), GColorIslamicGreen);
  paint_disc(ctx, by(c, 5, -8), 4 * PX, GColorRed);
}

typedef struct { const char *a, *one, *many; void (*draw)(GContext *ctx, Pt c); } Food;
static const Food kFoods[] = {
  { "un", "pomodoro", "pomodori", tomato }, { "un", "limone", "limoni", lemon }, { "un’", "arancia", "arance", orange },
  { "un", "uovo", "uova", egg }, { "una", "mela", "mele", apple }, { "un", "fungo", "funghi", mushroom },
  { "una", "melanzana", "melanzane", aubergine }, { "una", "pera", "pere", pear }, { "una", "carota", "carote", carrot },
  { "un", "peperoncino", "peperoncini", chilli }, { "un’", "oliva", "olive", olive },
};

static void draw(GContext *ctx, const State *st) {
  int count = (st->t.tm_hour + 11) % 12 + 1;
  const Food *food = &kFoods[words_pick("mercato", st, ARRAY_LENGTH(kFoods), STRIDE)];
  int by = motion_pass(st->ms, HOPPING, HOP_FOR, NULL);
  int32_t hop = by ? abs(sin_lookup(TRIG_MAX_ANGLE * HOPS * by / 2000)) * HOP / TRIG_MAX_RATIO * PX * (1000 - by) / 1000 : 0;
  char s[16];
  for (int i = 1; i <= 12; i++) {
    Pt at = paint_polar(MIDDLE, RING - (i == count ? hop : 0), DEG(i * 30));
    if (i <= count) { food->draw(ctx, at); continue; }
    paint_disc(ctx, at, 5 * PX, GColorLightGray);
    paint_disc(ctx, at, 3 * PX, GColorBlack);
  }
  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_42, 130, 92, CENTER, GColorWhite);
  italian_number(count, s, sizeof(s));
  const char *many = count == 1 ? food->a : s, *what = count == 1 ? food->one : food->many;
  glyphs_on(ctx, serif_fit(many, SERIF_34, 140), many, 130, 143, CENTER, GColorWhite);
  glyphs_on(ctx, serif_fit(what, SERIF_34, 140), what, 130, 175, CENTER, GColorYellow);
  if (!app_icons(ctx, GPoint(130, 53), 84)) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, 62, CENTER, ROOM, GColorLightGray);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 194, CENTER, ROOM, GColorLightGray);
}

const Style kMercato = { init, draw };
