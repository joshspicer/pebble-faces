#include "styles.h"

// The stack: the time stands on the pile of what's due, a card each in its deck's colour, and comes down as they're done. As the wrist
// is raised the top one slides on. With none left it's in the middle, over a tick.
#define TABLE 230           // px down
#define LABEL 242
#define TALLEST 114
#define THICK 67            // 1/16 px a card, while the pile isn't too tall
#define MOST 50             // cards in it: past that it only says how many
#define WIDE 128
#define SLANT 4             // px that one may lie to a side
#define SLIDE 170           // px
#define CLEAR 116           // px down, the time with none left

static void slab(GContext *ctx, int x, int32_t bottom, int32_t thick, GColor color) {
  int32_t left = (x - WIDE / 2) * PX, top = bottom - thick + PX;
  paint_fill(ctx, (Pt[]){ { left, top }, { left + WIDE * PX, top }, { left + WIDE * PX, bottom }, { left, bottom } }, 4, color);
}

void pile_draw(GContext *ctx, const State *st, const Study *s) {
  Card card;
  bool turned;
  if (study_card(st, false, &card, &turned)) { card_draw(ctx, st, s, &card, turned); return; }

  char label[24];
  int n = s->due < MOST ? s->due : MOST, thick = n * THICK > TALLEST * PX ? TALLEST * PX / n : THICK;
  int next = cards_read(0, &card) && card.deck < s->count ? card.deck : s->count - 1; // its deck goes on top
  graphics_context_set_fill_color(ctx, GColorDarkGray);
  graphics_fill_rect(ctx, GRect(0, TABLE, 260, 260 - TABLE), 0, GCornerNone);
  for (int k = 0, i = 0, below = 0; k < s->count; k++) {
    int deck = (next + 1 + k) % s->count;
    below += s->decks[deck].due;
    for (int end = s->due > MOST ? below * MOST / s->due : below; i < end; i++) {
      int x = 130 + (i * 37 + i * i * 11) % (2 * SLANT + 1) - SLANT, left = MOVE_FOR - st->ms;
      if (i == n - 1 && st->ms) x += SLIDE * (left * left / MOVE_FOR) / MOVE_FOR;
      slab(ctx, x, TABLE * PX - i * thick, thick, s->old ? GColorLightGray : study_color(deck));
    }
  }
  study_due(s, label, sizeof(label));
  Font f = text_fit(label, sizeof(label), F_GOTHIC_18B, text_room(LABEL, F_GOTHIC_18B, SCREEN_R));
  text_draw(ctx, label, f, 130, LABEL, CENTER, GColorWhite);

  int y = n ? TABLE - n * thick / PX - 27 : CLEAR;
  clock_draw(ctx, st, n ? F_LECO_42 : F_LECO_60, y);
  if (!n && !s->old) check_draw(ctx, 130, CLEAR + 52, GColorCyan);
  if (!n) y -= 10; // the time is larger
  top_draw(ctx, st, OPT_SPOT_1, y - 32);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, y - 53, CENTER, text_room(y - 53, F_GOTHIC_18, SCREEN_R), GColorLightGray);
}
