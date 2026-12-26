#pragma once
#include <pebble.h>

// What every face shares: the window, the minute tick, the phone and the wrist gesture. A face is its `draw`,
// called each minute and whenever something it shows changes.
typedef struct {
  time_t now;
  struct tm t;      // local time
  bool more;        // the wearer has just asked for more: two wrist flicks (the first lights the screen)
} State;

typedef struct {
  void (*init)(void);                              // loads its fonts, if it has any
  void (*draw)(GContext *ctx, const State *st);    // on black, 260 x 260
  int more_for;                                    // seconds `more` lasts; 0 for a face without it
  bool alone;                                      // needs nothing from the phone, so it doesn't mind it gone
} Face;

// Runs the face until the watch closes it.
void app_run(const Face *face);

// The status icons that mean something's wrong (icons.h), in a row whose top edge's middle is `top`.
void app_problems(GContext *ctx, GPoint top);
