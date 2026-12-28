#include "styles.h"
#include "core/paint.h"

// La lancetta: the dial teaches how Italian tells the time. Down the right it's the hour "e" so many minutes, up the
// left the next hour "meno" so many, and the hand points at how many. There's room for one spot, inside the hand.
#define TICK_OUT (125 * PX)
#define TICK_IN (120 * PX)
#define LABELS (106 * PX)
#define HAND (68 * PX)
#define HAND_W (5 * PX)

// By the hour, with the article it takes; the last is noon's, midnight's the first.
static const char *const kHours[] = { "mezzanotte", "l’una", "due", "tre", "quattro", "cinque", "sei", "sette", "otto",
                                      "nove", "dieci", "undici", "mezzogiorno" };
static const char *const kLabels[] = { "", "5", "10", "¼", "20", "25", "½", "25", "20", "¼", "10", "5" };

static const Glyphs *s_dial, *s_quarter, *s_article, *s_join, *s_sharp, *s_words[6];

static void init(void) {
  static const uint32_t kWords[] = { RESOURCE_ID_WORD_46, RESOURCE_ID_WORD_41, RESOURCE_ID_WORD_38, RESOURCE_ID_WORD_33,
                                     RESOURCE_ID_WORD_21, RESOURCE_ID_WORD_19 };
  s_dial = glyphs_load(RESOURCE_ID_DIAL);
  s_quarter = glyphs_load(RESOURCE_ID_QUARTER);
  s_article = glyphs_load(RESOURCE_ID_ARTICLE);
  s_join = glyphs_load(RESOURCE_ID_JOIN);
  s_sharp = glyphs_load(RESOURCE_ID_SHARP);
  for (unsigned i = 0; i < ARRAY_LENGTH(kWords); i++) s_words[i] = glyphs_load(kWords[i]);
}

// The size each hour is drawn at, an index of s_words: the largest it fits the hand at.
static const uint8_t kSize[] = { 4, 0, 0, 0, 3, 2, 0, 0, 0, 0, 0, 1, 5 };

static void draw(GContext *ctx, const State *st) {
  int minute = st->t.tm_min, five = (minute + 2) / 5; // the nearest five minutes, 12 for the hour to come
  bool meno = five > 6;
  int hour = (st->t.tm_hour + meno) % 24;
  if (hour > 12) hour -= 12;

  paint_ticks(ctx, 60, 5, 0, TICK_OUT, TICK_IN, 2 * PX, GColorDarkGray);
  static const Pt point[] = { PT(-9, -72), PT(9, -72), PT(0, -88) };
  int32_t angle = MINUTE_ANGLE(minute);
  paint_shape(ctx, point, 3, MIDDLE, angle, GColorYellow, 0, GColorBlack);
  if (minute) paint_arc(ctx, MIDDLE, HAND, meno ? angle : 0, meno ? TRIG_MAX_ANGLE : angle, HAND_W, GColorYellow);

  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, GRect(126, 6, 8, 22), 0, GCornerNone);
  for (int i = 1; i < 12; i++) {
    Pt at = paint_polar(MIDDLE, LABELS, MINUTE_ANGLE(i * 5));
    bool quarter = i % 3 == 0;
    glyphs_draw(ctx, quarter ? s_quarter : s_dial, kLabels[i], at.x / PX, at.y / PX, CENTER,
                i == five ? GColorYellow : quarter ? GColorWhite : GColorLightGray);
  }

  if (hour > 1 && hour < 12) glyphs_draw(ctx, s_article, "le", 130, 92, CENTER, GColorLightGray);
  glyphs_draw(ctx, s_words[kSize[hour]], kHours[hour], 130, 120, CENTER, GColorWhite);
  if (five % 12 == 0) glyphs_draw(ctx, s_sharp, "in punto", 130, 156, CENTER, GColorYellow);
  else glyphs_draw(ctx, s_join, meno ? "meno" : "e", 130, 157, CENTER, GColorYellow);
  State own = *st;
  own.one_spot = true;
  spots_draw(ctx, &own, OPT_SPOT_1, F_GOTHIC_18, 130, 181, CENTER, 58, GColorLightGray);
  app_icons(ctx, GPoint(130, 38), 60);
}

const Style kLancetta = { init, draw };
