#pragma once
#include <pebble.h>

// Where the cat is: a scene for each place, with the words that say it.
typedef struct {
  const char *where, *what;           // "sotto", "il tavolo": the first is the one to learn
  void (*draw)(GContext *ctx);
} Scene;

#define SCENES 13                     // not a divisor of 24, so each hour's changes from day to day
#define FLOOR 160
extern const Scene kScenes[SCENES];
