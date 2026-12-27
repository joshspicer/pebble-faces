#pragma once
#include <pebble.h>

// The flashcards the phone sent (core/js/cards.js encode), which large.h keeps: the next ones to do, in order.
#define CARD_SIDE 200
typedef struct {
  char id[16];
  int reviews, deck;                       // its reviews when it was read; which deck
  char front[CARD_SIDE], back[CARD_SIDE];  // a gap in the front is "[...]"
} Card;

int cards_count(void);
bool cards_read(int i, Card *out);
