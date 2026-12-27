#pragma once
#include "core/cards.h"

// The grades given, each kept until the phone says it has it, through a restart too; and until then or longer, which cards are done.
void grades_load(void);
void grades_add(const Card *card, const char *rating, int took);
bool grades_has(const Card *card);
int grades_waiting(void); // how many the phone's cards don't show yet
void grades_send(void);
void grades_receive(DictionaryIterator *iter); // for every message from the phone
// Forgets those the phone's new cards show it has taken in.
void grades_settle(void);
