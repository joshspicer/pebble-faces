#include "styles.h"
#include <string.h>

// Carta: a card of Italian to fill in, a new one every hour. Two wrist flicks turn it over for a moment: the missing
// word, and why. The deck is cards.txt (tools/cards.py packs it), the card one that goes
// with what's on (words.c).
#define STRIDE 71           // from one hour's card to the next: shares no factor with the deck's size, so all come round
#define LEFT_X 50
#define SPACE 5             // Gothic 28's
#define BLANK 32            // the least a blank is wide

typedef struct { char text[132]; const char *lines[2], *answer, *hint, *reason; } Card;

// The card of an hour; false if the deck can't be read.
static bool read_card(const State *st, Card *card) {
  ResHandle deck = resource_get_handle(RESOURCE_ID_CARDS);
  uint16_t count = 0, at[2] = { 0, 0 };
  resource_load_byte_range(deck, 0, (uint8_t *)&count, sizeof(count));
  if (!count) return false;
  resource_load_byte_range(deck, 2 + 2 * words_pick("carta", st, count, STRIDE), (uint8_t *)at, sizeof(at));
  size_t size = at[1] - at[0];
  if (size >= sizeof(card->text)) return false;
  resource_load_byte_range(deck, at[0], (uint8_t *)card->text, size);
  card->text[size] = '\0';
  const char **parts[] = { &card->lines[0], &card->lines[1], &card->answer, &card->hint, &card->reason };
  char *s = card->text;
  for (unsigned i = 0; i < ARRAY_LENGTH(parts); i++) {
    *parts[i] = s;
    s += strcspn(s, "|");
    if (*s) *s++ = '\0';
  }
  return true;
}

// A line, with its blank if it has it, or the answer in its place.
static void line(GContext *ctx, const char *s, const char *answer, bool turned, int y) {
  char before[40];
  size_t n = strcspn(s, "_");
  snprintf(before, sizeof(before), "%.*s", (int)n, s);
  text_draw(ctx, before, F_GOTHIC_28, LEFT_X, y, LEFT, GColorBlack);
  if (!s[n]) return;
  if (n && before[n - 1] == ' ') before[n - 1] = '\0';
  int x = LEFT_X + (n ? text_width(before, F_GOTHIC_28) + (s[n - 1] == ' ' ? SPACE : 0) : 0), w = text_width(answer, F_GOTHIC_28B) + 10;
  if (w < BLANK) w = BLANK;
  graphics_context_set_fill_color(ctx, GColorBlack);
  if (turned) {
    graphics_fill_rect(ctx, GRect(x, y - 15, w, 30), 5, GCornersAll);
    text_draw(ctx, answer, F_GOTHIC_28B, x + w / 2, y, CENTER, GColorYellow);
  } else {
    graphics_fill_rect(ctx, GRect(x, y + 11, w, 3), 0, GCornerNone);
  }
  const char *after = s + n + 1;
  bool gap = *after == ' ';
  text_draw(ctx, after + gap, F_GOTHIC_28, x + w + (gap ? SPACE : 1), y, LEFT, GColorBlack);
}

static void draw(GContext *ctx, const State *st) {
  static Card card;
  char clock[8];
  text_clock(st->now, clock, sizeof(clock));
  text_draw(ctx, clock, F_LECO_42, 130, 54, CENTER, GColorWhite);

  graphics_context_set_fill_color(ctx, GColorDarkGray); // the next card, under it
  graphics_fill_rect(ctx, GRect(33, 91, 194, 102), 13, GCornersAll);
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, GRect(35, 93, 190, 98), 11, GCornersAll);
  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, GRect(26, 84, 208, 100), 12, GCornersAll);
  if (!read_card(st, &card)) return;
  line(ctx, card.lines[0], card.answer, st->more, 112);
  line(ctx, card.lines[1], card.answer, st->more, 143);
  text_draw(ctx, st->more ? card.reason : card.hint, F_GOTHIC_18, LEFT_X, 167, LEFT, GColorDarkGray);
  text_draw(ctx, st->more ? "RISPOSTA" : "SCUOTI PER LA RISPOSTA", F_GOTHIC_14B, 130, 212, CENTER, GColorLightGray);
  if (!app_icons(ctx, GPoint(130, 14), 100)) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, 23, CENTER, text_room(23, F_GOTHIC_18B, SCREEN_R), GColorLightGray);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 231, CENTER, text_room(231, F_GOTHIC_18, SCREEN_R), GColorLightGray);
}

const Style kCarta = { NULL, draw };
