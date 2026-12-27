#pragma once
#include "core/cards.h"

// The grades given, each kept until the phone says it has it, through a restart too; and until then or longer, which cards are done.
void grades_load(void);
void grades_add(const Card *card, const char *rating, int took);
// Takes back the last one given, once; false if there's none to.
bool grades_undo(void);
// Whether the phone has just said it was too late for that, and if it was a grade of this card.
bool grades_late(const Card *card, bool *its);
bool grades_has(const Card *card);
int grades_waiting(void); // how many the phone's cards don't show yet
void grades_send(void);
void grades_receive(DictionaryIterator *iter); // for every message from the phone
// Forgets those the phone's new cards show it has taken in.
void grades_settle(void);
