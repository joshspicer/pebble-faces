#pragma once
#include "text.h"

// The flashcards the phone sent (core/js/cards.js encode), which large.h keeps: the next ones to do, in order.
#define CARD_SIDE 200
typedef struct {
  char id[16];
  int reviews, deck;                       // its reviews when it was read; which deck
  char front[CARD_SIDE], back[CARD_SIDE];  // a gap in the front is "[...]"
} Card;

int cards_count(void);
bool cards_read(int i, Card *out);
// Its question in the middle of a box, a gap in it as a bar; or turned, with the answer in its gap or under it.
void cards_draw(GContext *ctx, const Card *card, bool turned, GRect box, GColor color, GColor answer);
// How large its question is in such a box.
GSize cards_size(const Card *card, GSize box);
// Any words the same way, from a bold Gothic down. Unlike text_box, only a space or a new line ends a line.
void cards_words(GContext *ctx, const char *s, Font f, GRect box, GColor color);
