#include "core/app.h"
#include "core/spots.h"
#include "scene.h"
#include <string.h>

// Il gatto: a cat, and a line of Italian that says where it is and what it's doing, so the small words that say where
// things are get practice. Where it goes is what matters to the wearer next, planned on the phone (core/js/moments.js). One
// spot is in the corner by the time and the other under the line.
#define SPACE 5             // between words, in Gothic 28 bold and 24 bold alike
#define LINE_ROOM 176

// The line, its small word in red: "sul tavolo", "accanto alla pianta", "sull’albero".
static void line(GContext *ctx, const SceneWords *w, int y) {
  size_t n = strlen(w->where);
  int gap = n > 2 && !strcmp(w->where + n - 3, "’") ? 0 : SPACE;
  Font f = text_width(w->where, F_GOTHIC_28B) + gap + text_width(w->what, F_GOTHIC_28B) <= LINE_ROOM ? F_GOTHIC_28B : F_GOTHIC_24B;
  int where = text_width(w->where, f) + gap, left = 130 - (where + text_width(w->what, f)) / 2;
  text_draw(ctx, w->where, f, left, y, LEFT, GColorDarkCandyAppleRed);
  text_draw(ctx, w->what, f, left + where, y, LEFT, GColorBlack);
}

static void draw(GContext *ctx, const State *st) {
  Scene scene = scene_now(st->now);
  SceneWords words = scene_words(&scene);
  char s[32];
  graphics_context_set_fill_color(ctx, GColorPastelYellow);
  graphics_fill_rect(ctx, GRect(0, 0, 260, 260), 0, GCornerNone);
  graphics_context_set_fill_color(ctx, GColorWindsorTan);
  graphics_fill_rect(ctx, GRect(0, FLOOR, 260, 2), 0, GCornerNone);
  scene_draw(ctx, &scene, st->ms);

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_36, 130, 37, CENTER, GColorBlack);
  snprintf(s, sizeof(s), "Il gatto %s", scene_verb(&scene));
  text_draw(ctx, s, F_GOTHIC_24, 130, 181, CENTER, GColorDarkGray);
  line(ctx, &words, 210);

  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 55, 78, CENTER, 66, GColorDarkGray);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 236, CENTER, 122, GColorBlack);
  app_icons(ctx, GPoint(205, 70), 64);
}

int main(void) { app_run(&(Face){ .init = scene_load, .draw = draw, .moves = true, .italian = true, .options = "00030" }); }
