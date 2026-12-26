#include "core/app.h"
#include "core/spots.h"
#include "scenes.h"

// Il gatto: a cat that sits somewhere new every hour, and the line that says where, so the small words that say where
// things are get practice. One spot is in the corner by the time and the other under the line.
#define SPACE 5 // Gothic 28 bold's

static void draw(GContext *ctx, const State *st) {
  const Scene *scene = &kScenes[(st->now - st->t.tm_min * 60) / 3600 % SCENES];
  char clock[8];
  graphics_context_set_fill_color(ctx, GColorPastelYellow);
  graphics_fill_rect(ctx, GRect(0, 0, 260, 260), 0, GCornerNone);
  graphics_context_set_fill_color(ctx, GColorWindsorTan);
  graphics_fill_rect(ctx, GRect(0, FLOOR, 260, 2), 0, GCornerNone);
  scene->draw(ctx);

  text_clock(st->now, clock, sizeof(clock));
  text_draw(ctx, clock, F_LECO_36, 130, 37, CENTER, GColorBlack);
  text_draw(ctx, "Il gatto è", F_GOTHIC_24, 130, 181, CENTER, GColorDarkGray);
  int where = text_width(scene->where, F_GOTHIC_28B) + SPACE, left = 130 - (where + text_width(scene->what, F_GOTHIC_28B)) / 2;
  text_draw(ctx, scene->where, F_GOTHIC_28B, left, 210, LEFT, GColorDarkCandyAppleRed);
  text_draw(ctx, scene->what, F_GOTHIC_28B, left + where, 210, LEFT, GColorBlack);

  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 55, 78, CENTER, 66, GColorDarkGray);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 236, CENTER, 122, GColorBlack);
  app_icons(ctx, GPoint(205, 70), 64);
}

int main(void) { app_run(&(Face){ .draw = draw, .italian = true, .options = "0003" }); }
