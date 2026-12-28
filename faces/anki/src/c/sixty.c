#include "styles.h"

// Sixty: an hour's ticks, one lit for each card due. Those done go out from the top, clockwise; the last to be lit grows as the light
// comes on.
#define NEAR DEG(45)        // a hand this near to where the number is crosses it

static bool crosses(int32_t hand, int32_t side) {
  int32_t off = (hand - side + TRIG_MAX_ANGLE) % TRIG_MAX_ANGLE;
  return off < NEAR || off > TRIG_MAX_ANGLE - NEAR;
}

void sixty_draw(GContext *ctx, const State *st, const Study *s) {
  Card card;
  bool turned;
  if (study_card(st, false, &card, &turned)) { card_draw(ctx, st, s, &card, turned); return; }

  int lit = s->due < 60 ? s->due : 60, from = s->today < 60 - lit ? s->today : 60 - lit;
  GColor color = s->old ? GColorLightGray : GColorCyan;
  for (int i = 0; i < 60; i++) {
    bool on = i >= from && i < from + lit;
    int grown = on && i == from ? 22 - 22 * motion_left(st->ms) / MOVE_FOR : 22;
    int inner = on ? 124 - grown : i % 5 ? 119 : 113;
    paint_line(ctx, paint_polar(MIDDLE, inner * PX, MINUTE_ANGLE(i)), paint_polar(MIDDLE, 124 * PX, MINUTE_ANGLE(i)), (on ? 5 : i % 5 ? 2 : 3) * PX,
               on ? color : i % 5 ? GColorDarkGray : GColorLightGray);
  }

  int32_t minute = MINUTE_ANGLE(st->t.tm_min), hour = TRIG_MAX_ANGLE * (st->t.tm_hour % 12 * 60 + st->t.tm_min) / 720;
  // The number and the first spot go where neither hand is: two of these four are always free.
  static const struct { int32_t side; int x, y, spot; } kPlaces[] = {
    { DEG(180), 130, 180, 206 }, { DEG(0), 130, 78, 51 }, { DEG(90), 187, 118, 144 }, { DEG(270), 73, 118, 144 } };
  int i = 0;
  while (crosses(minute, kPlaces[i].side) || crosses(hour, kPlaces[i].side)) i++;
  int x = kPlaces[i].x, y = kPlaces[i].y, room = i < 2 ? 112 : 78;
  char label[24];
  if (s->old) {
    study_due(s, label, sizeof(label));
    text_draw(ctx, label, text_fit(label, sizeof(label), F_GOTHIC_18B, room), x, y, CENTER, GColorWhite);
  } else if (s->due) {
    snprintf(label, sizeof(label), "%d", s->due);
    text_draw(ctx, label, F_LECO_32, x, y, CENTER, color);
  } else {
    check_draw(ctx, x, y, color);
  }
  State own = *st;
  own.one_spot = true;
  if (!app_icons(ctx, GPoint(x, kPlaces[i].spot - 9), room)) spots_draw(ctx, &own, OPT_SPOT_1, F_GOTHIC_18B, x, kPlaces[i].spot, CENTER, room, GColorLightGray);

  paint_line(ctx, MIDDLE, paint_polar(MIDDLE, 54 * PX, hour), 9 * PX, GColorWhite);
  paint_line(ctx, MIDDLE, paint_polar(MIDDLE, 92 * PX, minute), 6 * PX, GColorWhite);
  paint_disc(ctx, MIDDLE, 8 * PX, GColorWhite);
  paint_disc(ctx, MIDDLE, 3 * PX, GColorBlack);
}
