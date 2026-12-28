#include "styles.h"

// What's due in Anki, in a choice of styles. Flicking the wrist twice turns up a card, and twice more its answer; it never grades one.
static const Style kStyles[] = { pile_draw, card_style_draw, sixty_draw, heatmap_draw };
#define SHOWN_FOR 20        // s, from the last flick

void clock_draw(GContext *ctx, const State *st, Font f, int y) {
  char s[8];
  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, f, 130, y, CENTER, GColorWhite);
}

void check_draw(GContext *ctx, int x, int y, GColor color) {
  paint_line(ctx, PT(x - 11, y), PT(x - 3, y + 8), 5 * PX, color);
  paint_line(ctx, PT(x - 3, y + 8), PT(x + 12, y - 9), 5 * PX, color);
}

void top_draw(GContext *ctx, const State *st, Option spot, int y) {
  if (!app_icons(ctx, GPoint(130, y - 9), 84)) spots_draw(ctx, st, spot, F_GOTHIC_18B, 130, y, CENTER, text_room(y, F_GOTHIC_18B, SCREEN_R), GColorLightGray);
}

void card_draw(GContext *ctx, const State *st, const Study *s, const Card *card, bool turned) {
  int deck = card->deck < s->count ? card->deck : s->count - 1;
  clock_draw(ctx, st, F_LECO_42, 50);
  cards_draw(ctx, card, turned, GRect(28, 80, 204, 116), GColorWhite, GColorCyan);
  if (deck >= 0) text_draw(ctx, s->decks[deck].name, F_GOTHIC_18B, 130, 216, CENTER, study_color(deck));
}

// Before there's any answer, or when there can't be one.
static void none_draw(GContext *ctx, const State *st, const Study *s) {
  top_draw(ctx, st, OPT_SPOT_1, 48);
  clock_draw(ctx, st, F_LECO_60, 98);
  cards_words(ctx, s->problem[0] ? s->problem : "Getting your cards", F_GOTHIC_24B, GRect(40, 134, 180, 82), GColorLightGray);
}

static void draw(GContext *ctx, const State *st) {
  const Study *s = study(st->now);
  if (s->known) kStyles[app_option(OPT_STYLE) % ARRAY_LENGTH(kStyles)](ctx, st, s);
  else none_draw(ctx, st, s);
}

int main(void) { app_run(&(Face){ .draw = draw, .more_for = SHOWN_FOR, .moves = 0xd, .settles = 0xd, .turns = OPT_OWN, .options = "0003000" }); }
