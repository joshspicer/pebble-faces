#include "styles.h"

// Horizon: what's coming, in a choice of styles: the sun crossing the sky, calipers on the gap to the next event, a
// station's name board with it as the next stop, or the countdown to a rocket launch.
static const Style *const kStyles[] = { &kSky, &kCalipers, &kStation, &kTminus };

static const Style *style(void) { return kStyles[app_option(OPT_STYLE) % ARRAY_LENGTH(kStyles)]; }
static void init(void) { if (style()->init) style()->init(); }
static void draw(GContext *ctx, const State *st) { style()->draw(ctx, st); }
static int ask_every(time_t now) { return style() == &kTminus ? tminus_ask_every(now) : 30 * 60; }

int main(void) { app_run(&(Face){ .init = init, .draw = draw, .ask_every = ask_every, .moves = 0xf, .settles = 1 << 1, .turns = OPT_OWN, .options = "000300" }); }
