#include "styles.h"

// Heatmap: a square for each day of three months, larger the more was reviewed, a week to a column. Today's has a frame, and pops
// as the light comes on.
#define WEEKS 13
#define PITCH 14
#define LEFT 46             // px, the middle of the first column; and of the first row
#define TOP 113
#define FRAME 7             // px from the middle of today's

void heatmap_draw(GContext *ctx, const State *st, const Study *s) {
  Card card;
  bool turned;
  if (study_card(st, false, &card, &turned)) { card_draw(ctx, st, s, &card, turned); return; }

  static const uint8_t kSides[] = { 3, 6, 9, 12 };
  const GColor kColors[] = { GColorDarkGray, GColorIslamicGreen, GColorIslamicGreen, GColorBrightGreen };
  time_t today = st->now - 4 * 3600; // Anki's day begins then
  int row = localtime(&today)->tm_wday;
  for (int ago = 0; ago < (WEEKS - 1) * 7 + row + 1; ago++) {
    int level = study_level(s, st->now, ago), cell = (WEEKS - 1) * 7 + row - ago;
    int x = LEFT + cell / 7 * PITCH, y = TOP + cell % 7 * PITCH;
    if (level >= 0) {
      int side = kSides[level];
      if (!ago) side -= side * motion_left(st->ms) / MOVE_FOR;
      graphics_context_set_fill_color(ctx, kColors[level]);
      graphics_fill_rect(ctx, GRect(x - side / 2, y - side / 2, side, side), 0, GCornerNone);
    }
    if (!ago) {
      graphics_context_set_stroke_color(ctx, GColorWhite);
      graphics_context_set_stroke_width(ctx, 1);
      graphics_draw_rect(ctx, GRect(x - FRAME, y - FRAME, 2 * FRAME + 1, 2 * FRAME + 1));
    }
  }

  char due[24], label[40];
  study_due(s, due, sizeof(due));
  if (s->old || !s->today) snprintf(label, sizeof(label), "%s", due);
  else snprintf(label, sizeof(label), "%d today \xc2\xb7 %s", s->today, due);
  text_draw(ctx, label, F_GOTHIC_18B, 130, 88, CENTER, GColorWhite);
  top_draw(ctx, st, OPT_SPOT_1, 28);
  clock_draw(ctx, st, F_LECO_42, 58);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 227, CENTER, text_room(227, F_GOTHIC_18, SCREEN_R), GColorLightGray);
}
