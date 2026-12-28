#pragma once
#include "core/app.h"
#include "core/cards.h"

// How studying goes, from what the phone sent (DATA, pkjs/study.js).
#define DECKS 5             // at most; the last stands for all the others
#define DAYS 91
typedef struct {
  bool known;               // the phone has had an answer, ever
  bool old;                 // but not since Anki's day began, so today's cards aren't in it
  time_t at;                // when it was
  int due, today;           // cards; reviews that day
  struct { int due; char name[20]; } decks[DECKS];
  int count;
  char problem[64];         // why it isn't known
} Study;
const Study *study(time_t now);

// How much was reviewed so many of Anki's days ago, 0 to 3; -1 if it isn't known.
int study_level(const Study *s, time_t now, int ago);
GColor study_color(int deck);
// What stands for all of a pile: "34 due", "All done", or whose they were, "34 on SAT 26".
void study_due(const Study *s, char *out, size_t size);

// The card the wearer is at, as they flick through them: every other time shows an answer, and one that's been seen makes way for
// the next. `resting` is for a style that shows a question all the time. False if there's no card to show.
#define OPT_CARD (OPT_OWN + 1) // whether One card has another each hour (pkjs/index.js)
bool study_card(const State *st, bool resting, Card *out, bool *turned);
