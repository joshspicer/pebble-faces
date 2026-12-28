#include "core/app.h"
#include "core/icons.h"
#include "core/spots.h"
#include "scene.h"
#include <string.h>

// Il gatto: a cat, and a line of Italian that says where it is and what it's doing, so the small words that say where
// things are get practice. Where it goes is what matters to the wearer next, planned on the phone (core/js/moments.js). One
// spot is under the time, for the next event, and the other under the line, for the date and the status icons. Three
// flicks of the wrist say it all in English for a moment.
#define SPACE 5             // between words, in Gothic 28 bold and 24 bold alike
#define LINE_ROOM 176
#define TIME_Y 34
#define EVENT_Y 61
#define VERB_Y 186
#define LINE_Y 211
#define DATE_Y 236
#define BOTTOM_ROOM 112     // for the date and the icons, which are taller
#define ICONS_ROOM 40       // two
#define ICONS_SPACE 9
#define ENGLISH_FOR 4       // s

// The line, its small word in red: "sul tavolo", "accanto alla pianta", "sull’albero".
static void line(GContext *ctx, const SceneWords *w, int y) {
  size_t n = strlen(w->where);
  int gap = n > 2 && !strcmp(w->where + n - 3, "’") ? 0 : SPACE;
  Font f = text_width(w->where, F_GOTHIC_28B) + gap + text_width(w->what, F_GOTHIC_28B) <= LINE_ROOM ? F_GOTHIC_28B : F_GOTHIC_24B;
  int where = text_width(w->where, f) + gap, left = 130 - (where + text_width(w->what, f)) / 2;
  text_draw(ctx, w->where, f, left, y, LEFT, GColorDarkCandyAppleRed);
  text_draw(ctx, w->what, f, left + where, y, LEFT, GColorBlack);
}

// The bottom spot and the status icons, one row in the middle, clear of the scene.
static void bottom(GContext *ctx, const State *st) {
  char s[32];
  int icons = app_icons_width(ICONS_ROOM), gap = icons ? ICONS_SPACE : 0, room = (icons ? BOTTOM_ROOM : text_room(DATE_Y, F_GOTHIC_18B, SCREEN_R)) - icons - gap;
  spots_text(st, OPT_SPOT_1, F_GOTHIC_18B, room, s, sizeof(s));
  int words = text_width(s, F_GOTHIC_18B), left = 130 - (words + (words ? gap : 0) + icons) / 2;
  text_draw(ctx, s, F_GOTHIC_18B, left, DATE_Y, LEFT, GColorDarkGray);
  app_icons(ctx, GPoint(left + words + (words ? gap : 0) + icons / 2, DATE_Y - ICONS_H / 2 - 1), ICONS_ROOM);
}

static void draw(GContext *ctx, const State *st) {
  Scene scene = scene_now(st->now);
  bool english = st->more;
  SceneWords words = scene_words(&scene, english);
  char s[32];
  app_set_italian(!english);
  graphics_context_set_fill_color(ctx, GColorPastelYellow);
  graphics_fill_rect(ctx, GRect(0, 0, 260, 260), 0, GCornerNone);
  graphics_context_set_fill_color(ctx, GColorWindsorTan);
  graphics_fill_rect(ctx, GRect(0, FLOOR, 260, 2), 0, GCornerNone);
  scene_draw(ctx, &scene, st->ms, st->lit);

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_36, 130, TIME_Y, CENTER, GColorBlack);
  snprintf(s, sizeof(s), "%s %s", english ? "The cat" : "Il gatto", scene_verb(&scene, english));
  text_draw(ctx, s, F_GOTHIC_24, 130, VERB_Y, CENTER, GColorBlack);
  line(ctx, &words, LINE_Y);

  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18B, 130, EVENT_Y, CENTER, text_room(EVENT_Y, F_GOTHIC_18B, SCREEN_R), GColorDarkGray);
  bottom(ctx, st);
}

int main(void) { app_run(&(Face){ .init = scene_load, .draw = draw, .more_for = ENGLISH_FOR, .flicks = 3, .moves = true, .italian = true, .options = "00030" }); }
