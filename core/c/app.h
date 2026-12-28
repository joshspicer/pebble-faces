#pragma once
#include <pebble.h>
#include "motion.h"

// What every face shares: the window, the minute tick, the phone and the wrist gesture. A face is its `draw`,
// called each minute and whenever something it shows changes.
typedef struct {
  time_t now;
  struct tm t;      // local time
  int more;         // how often the wearer has just asked for more, with the face's flicks of the wrist (the first lights the screen); 0 again after `more_for`
  int ms;           // since the backlight came on, for what moves while it's on (motion.h); 0 at rest
  time_t lit;       // when that was, so it needn't move the same way each time
  bool events_shown, one_spot; // for spots.h, from a style that shows the next event itself, or has only the first spot
} State;

// The settings: OPTIONS has a digit each, in the order core/js/config.js sends them, the first five the same in
// every face: its style, its status icons, its spots (spots.h), and whether it moves.
typedef enum { OPT_STYLE, OPT_ICONS, OPT_SPOT_1, OPT_SPOT_2, OPT_STILL, OPT_OWN } Option;

typedef struct {
  void (*init)(void);                              // loads its style's fonts, if it has any (again for a new style)
  void (*draw)(GContext *ctx, const State *st);    // on black, 260 x 260
  int more_for;                                    // seconds `more` lasts; 0 for a face without it
  int flicks;                                      // how many ask for it, if it isn't two
  int (*ask_every)(time_t now);                    // seconds between asking the phone for more, if it isn't the usual
  int moves;                                       // which of its styles have something that moves while the light is on, a bit each
  int settles;                                     // and which of those are still again after MOVE_FOR
  Option turns;                                    // the setting that has its styles take turns: then it asks the phone as each hour begins
  bool italian;                                    // writes its days in Italian
  int frame;                                       // ms from one frame to the next, if what moves is slow enough to need fewer than the usual
  const char *options;                             // the settings' defaults (app_option)
} Face;

// Runs the face until the watch closes it.
void app_run(const Face *face);

// While it's drawn: nothing moves for so many ms, or not enough to see, so the next frame can wait.
void app_rest(int ms);

int app_option(int i); // a setting's value, or its default until the phone has sent it
int app_default(int i);
bool app_italian(void);             // the language of its days: Face.italian, unless it's been changed since
void app_set_italian(bool italian);

// The status icons (icons.h) as the settings say, at most `room` px of them, in a row whose top edge's middle is `top`.
// By default only the ones that mean something's wrong show. True if there were any.
typedef enum { ICONS_PROBLEMS, ICONS_ALL, ICONS_OFF } StatusIcons;
bool app_icons(GContext *ctx, GPoint top, int room);
int app_icons_width(int room); // how wide that row is, 0 for none
