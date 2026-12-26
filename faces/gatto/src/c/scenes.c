#include "scenes.h"
#include "core/paint.h"

// The room is drawn between y 60 and the floor, clear of the time above and of the corners either side of it.
#define WOOD GColorWindsorTan
#define PAPER GColorPastelYellow

static void box(GContext *ctx, int x0, int y0, int x1, int y1, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x0, y0, x1 - x0, y1 - y0), 0, GCornerNone);
}

static void rounded(GContext *ctx, int x0, int y0, int x1, int y1, int r, GCornerMask corners, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x0, y0, x1 - x0, y1 - y0), r, corners);
}

static Pt sized(Pt p, int x, int y, int size) { return (Pt){ x * PX + p.x * size / 100, y * PX + p.y * size / 100 }; }

static void part(GContext *ctx, const Pt *shape, int n, int x, int y, int size, GColor color) {
  Pt pts[16];
  for (int i = 0; i < n; i++) pts[i] = sized(shape[i], x, y, size);
  paint_fill(ctx, pts, n, color);
}

// The cat, sitting with its feet at x, y; `size` in hundredths.
static void cat(GContext *ctx, int x, int y, int size) {
  static const Pt body[] = { PT(-13, 0), PT(-14.8, -7.8), PT(-14.7, -15), PT(-13.1, -21.5), PT(-10.6, -27), PT(-7.7, -31.2), PT(-5, -34),
                             PT(8, -34), PT(11, -26.8), PT(13, -19.7), PT(14, -12.8), PT(14.3, -6.2), PT(14, 0) };
  static const Pt tail[] = { PT(-11, -3), PT(-17.9, -2.8), PT(-23, -4.2), PT(-26.5, -6.7), PT(-28.4, -10.1), PT(-28.9, -13.9),
                             PT(-28.3, -17.8), PT(-26.6, -21.3), PT(-24, -24) };
  static const Pt left_ear[] = { PT(-8, -41), PT(-8, -57), PT(2, -48) }, right_ear[] = { PT(14, -41), PT(14, -57), PT(4, -48) };
  part(ctx, body, ARRAY_LENGTH(body), x, y, size, GColorBlack);
  for (unsigned i = 0; i < ARRAY_LENGTH(tail); i++) {
    Pt at = sized(tail[i], x, y, size);
    paint_disc(ctx, at, 40 * size / 100, GColorBlack);
    if (i) paint_line(ctx, sized(tail[i - 1], x, y, size), at, 80 * size / 100, GColorBlack);
  }
  Pt head[24], c = sized(PT(3, -39.5), x, y, size);
  for (int i = 0; i < 24; i++) {
    int32_t a = TRIG_MAX_ANGLE * i / 24;
    head[i] = (Pt){ c.x + sin_lookup(a) * 12 * PX / TRIG_MAX_RATIO * size / 100, c.y - cos_lookup(a) * 168 / TRIG_MAX_RATIO * size / 100 };
  }
  paint_fill(ctx, head, 24, GColorBlack);
  part(ctx, left_ear, 3, x, y, size, GColorBlack);
  part(ctx, right_ear, 3, x, y, size, GColorBlack);
  paint_disc(ctx, sized(PT(-1.5, -41), x, y, size), 35 * size / 100, GColorYellow);
  paint_disc(ctx, sized(PT(8, -41), x, y, size), 35 * size / 100, GColorYellow);
}

static void table(GContext *ctx) {
  box(ctx, 66, 104, 194, 112, WOOD);
  box(ctx, 76, 112, 83, FLOOR, WOOD);
  box(ctx, 177, 112, 184, FLOOR, WOOD);
}

static void pot(GContext *ctx, int x) {
  static const Pt leaf[] = { PT(0, 0), PT(-6, -14), PT(-3, -30), PT(0, -36), PT(3, -30), PT(6, -14) };
  static const Pt vase[] = { PT(-15, -24), PT(15, -24), PT(11, 0), PT(-11, 0) };
  static const int8_t kLean[] = { -48, 48, -24, 24, 0 };
  for (unsigned i = 0; i < ARRAY_LENGTH(kLean); i++) {
    paint_shape(ctx, leaf, ARRAY_LENGTH(leaf), PT(x, FLOOR - 22), DEG(kLean[i]), i % 2 ? GColorDarkGreen : GColorIslamicGreen, 0, GColorBlack);
  }
  part(ctx, vase, 4, x, FLOOR, 100, WOOD);
}

static void sofa(GContext *ctx) {
  rounded(ctx, 72, 116, 188, 150, 8, GCornersTop, WOOD);
  rounded(ctx, 58, 126, 78, 156, 6, GCornersTop, WOOD);
  rounded(ctx, 182, 126, 202, 156, 6, GCornersTop, WOOD);
  box(ctx, 78, 138, 182, 140, PAPER);
  box(ctx, 129, 140, 131, 152, PAPER);
  box(ctx, 78, 150, 182, 154, WOOD);
  box(ctx, 64, 156, 70, FLOOR, WOOD);
  box(ctx, 190, 156, 196, FLOOR, WOOD);
}

static void under_table(GContext *ctx) { table(ctx); cat(ctx, 130, FLOOR, 80); }
static void on_table(GContext *ctx) { table(ctx); cat(ctx, 130, 104, 72); }

static void in_box(GContext *ctx) {
  static const Pt left[] = { PT(92, 122), PT(76, 112), PT(82, 108), PT(98, 122) };
  static const Pt right[] = { PT(168, 122), PT(184, 112), PT(178, 108), PT(162, 122) };
  cat(ctx, 130, 150, 95);
  box(ctx, 92, 122, 168, FLOOR, WOOD);
  paint_fill(ctx, left, 4, WOOD);
  paint_fill(ctx, right, 4, WOOD);
}

static void by_plant(GContext *ctx) { pot(ctx, 158); cat(ctx, 112, FLOOR, 90); }
static void between_pots(GContext *ctx) { pot(ctx, 78); pot(ctx, 182); cat(ctx, 133, FLOOR, 90); }
static void behind_sofa(GContext *ctx) { cat(ctx, 130, 134, 90); sofa(ctx); }
static void on_sofa(GContext *ctx) { sofa(ctx); cat(ctx, 108, 139, 80); }

static void on_chair(GContext *ctx) {
  box(ctx, 146, 82, 153, FLOOR, WOOD);
  box(ctx, 102, 122, 153, 129, WOOD);
  box(ctx, 104, 129, 110, FLOOR, WOOD);
  cat(ctx, 124, 122, 72);
}

static void at_door(GContext *ctx) {
  box(ctx, 98, 68, 162, FLOOR, WOOD);
  box(ctx, 103, 73, 157, FLOOR, PAPER);
  box(ctx, 105, 75, 155, FLOOR, WOOD);
  paint_disc(ctx, PT(149, 116), 3 * PX, GColorYellow);
  cat(ctx, 124, FLOOR, 88);
}

static void on_roof(GContext *ctx) {
  static const Pt roof[] = { PT(130, 104), PT(204, 148), PT(56, 148) };
  box(ctx, 72, 146, 188, FLOOR, WOOD);
  box(ctx, 166, 108, 180, 140, WOOD);
  paint_fill(ctx, roof, 3, GColorDarkCandyAppleRed);
  box(ctx, 120, 150, 140, FLOOR, PAPER);
  cat(ctx, 130, 107, 70);
}

static void at_window(GContext *ctx) {
  box(ctx, 90, 70, 170, 142, WOOD);
  box(ctx, 96, 76, 164, 136, GColorCeleste);
  cat(ctx, 128, 136, 88);
  box(ctx, 128, 70, 132, 82, WOOD);
  box(ctx, 82, 136, 178, 143, WOOD);
}

static void in_bath(GContext *ctx) {
  cat(ctx, 124, 146, 92);
  rounded(ctx, 74, 120, 186, 155, 14, GCornersBottom, WOOD);
  rounded(ctx, 77, 126, 183, 152, 12, GCornersBottom, GColorWhite);
  box(ctx, 68, 118, 192, 125, WOOD);
  box(ctx, 90, 154, 98, FLOOR, WOOD);
  box(ctx, 162, 154, 170, FLOOR, WOOD);
  box(ctx, 176, 98, 181, 120, WOOD);
  box(ctx, 164, 98, 181, 103, WOOD);
}

static void on_wardrobe(GContext *ctx) {
  box(ctx, 88, 104, 172, 110, WOOD);
  box(ctx, 92, 110, 168, FLOOR - 4, WOOD);
  box(ctx, 129, 114, 131, 152, PAPER);
  box(ctx, 96, FLOOR - 4, 102, FLOOR, WOOD);
  box(ctx, 158, FLOOR - 4, 164, FLOOR, WOOD);
  paint_disc(ctx, PT(124, 134), 2 * PX, GColorYellow);
  paint_disc(ctx, PT(136, 134), 2 * PX, GColorYellow);
  cat(ctx, 130, 104, 72);
}

const Scene kScenes[SCENES] = {
  { "sotto", "il tavolo", under_table }, { "sul", "tavolo", on_table }, { "nella", "scatola", in_box },
  { "accanto", "alla pianta", by_plant }, { "dietro", "il divano", behind_sofa }, { "sul", "divano", on_sofa },
  { "davanti", "alla porta", at_door }, { "sulla", "sedia", on_chair }, { "tra", "i vasi", between_pots },
  { "sul", "tetto", on_roof }, { "alla", "finestra", at_window }, { "nella", "vasca", in_bath },
  { "sopra", "l’armadio", on_wardrobe },
};
