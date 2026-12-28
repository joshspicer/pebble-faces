#include "styles.h"

// One card: a question under the time: the next one's all day, or another each hour.
void card_style_draw(GContext *ctx, const State *st, const Study *s) {
  static Card card;
  char label[24];
  bool turned;
  study_due(s, label, sizeof(label));
  if (!s->due || !study_card(st, true, &card, &turned)) {
    top_draw(ctx, st, OPT_SPOT_1, 62);
    clock_draw(ctx, st, F_LECO_60, 112);
    if (!s->due && !s->old) check_draw(ctx, 130, 166, GColorCyan);
    text_draw(ctx, label, F_GOTHIC_24B, 130, s->due || s->old ? 166 : 196, CENTER, GColorWhite);
  } else {
    top_draw(ctx, st, OPT_SPOT_1, 27);
    clock_draw(ctx, st, F_LECO_42, 60);
    cards_draw(ctx, &card, turned, GRect(28, 88, 204, 104), GColorWhite, GColorCyan);
    text_draw(ctx, label, F_GOTHIC_18B, 130, 208, CENTER, GColorLightGray);
  }
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 230, CENTER, text_room(230, F_GOTHIC_18, SCREEN_R), GColorLightGray);
}
