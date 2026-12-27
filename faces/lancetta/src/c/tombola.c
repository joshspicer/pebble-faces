#include "styles.h"
#include "core/italian.h"

// Tombola: the minute is the number drawn, on its ball, with its name and what it stands for in Naples: la Smorfia,
// the old book of what numbers mean. The rude ones (and a few unkind ones) have cleaner meanings here.
static const char *const kMeanings[60] = {
  "", "l’Italia", "la bambina", "la gatta", "il maiale", "la mano", "la terra", "il vaso", "la Madonna", "la famiglia",
  "i fagioli", "i topolini", "il soldato", "Sant’Antonio", "l’ubriaco", "il ragazzo", "la fortuna", "la disgrazia", "il sangue", "la risata",
  "la festa", "la donna", "il pazzo", "lo sciocco", "le guardie", "Natale", "Nanninella", "il vaso da notte", "il latte", "il papà",
  "il tenente", "il padrone", "il capitone", "gli anni di Cristo", "la testa", "l’uccellino", "le nacchere", "il monaco", "le botte", "la corda",
  "la pancia", "il coltello", "il caffè", "donna al balcone", "la prigione", "il vino buono", "i soldi", "il morto", "il morto che parla", "la carne",
  "il pane", "il giardino", "la madre", "il vecchio", "il cappello", "la musica", "la caduta", "il portafortuna", "il pacco", "i capelli" };

static const Glyphs *s_ball;

static void init(void) {
  s_ball = glyphs_load(RESOURCE_ID_BALL);
  serif_load(SERIF_34);
}

static void draw(GContext *ctx, const State *st) {
  int minute = st->t.tm_min;
  char s[24];
  paint_disc(ctx, PT(176, 98), 54 * PX, GColorLightGray);
  paint_disc(ctx, PT(171, 92), 45 * PX, GColorWhite);
  text_minute(&st->t, s, sizeof(s));
  glyphs_draw(ctx, s_ball, s, 171, 93, CENTER, GColorBlack);
  text_hour(&st->t, s, sizeof(s));
  text_draw(ctx, s, F_LECO_60, 72, 98, CENTER, GColorWhite);

  if (minute) italian_number(minute, s, sizeof(s));
  else snprintf(s, sizeof(s), "in punto");
  glyphs_on(ctx, serif_fit(s, SERIF_34, 200), s, 130, 185, CENTER, GColorWhite);
  glyphs_on(ctx, serif_fit(kMeanings[minute], SERIF_26, 176), kMeanings[minute], 130, 214, CENTER, GColorYellow);

  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 76, 60, CENTER, 74, GColorLightGray);
  app_icons(ctx, GPoint(72, 128), 60);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 234, CENTER, text_room(234, F_GOTHIC_18, SCREEN_R), GColorLightGray);
}

const Style kTombola = { init, draw };
