#include "styles.h"

// La lancetta: ways to learn Italian from the time, as styles to pick in the settings, its own dial first.
static const Style *const kStyles[] = { &kLancetta, &kParole, &kFrase, &kCarta, &kItalica, &kConiugazione, &kMercato, &kTombola };

static const Style *style(void) { return kStyles[app_option(OPT_STYLE) % ARRAY_LENGTH(kStyles)]; }
static void init(void) { if (style()->init) style()->init(); }
static void draw(GContext *ctx, const State *st) { style()->draw(ctx, st); }

static const Glyphs *s_serif[SERIF_COUNT];

void serif_load(Serif from) {
  static const uint32_t kSizes[SERIF_COUNT] = { RESOURCE_ID_SERIF_50, RESOURCE_ID_SERIF_44, RESOURCE_ID_SERIF_38, RESOURCE_ID_SERIF_34,
                                                RESOURCE_ID_SERIF_30, RESOURCE_ID_SERIF_26, RESOURCE_ID_SERIF_22 };
  for (int i = from; i < SERIF_COUNT; i++) s_serif[i] = glyphs_load(kSizes[i]);
}

const Glyphs *serif_fit(const char *s, Serif from, int room) {
  int i = from;
  while (i + 1 < SERIF_COUNT && glyphs_size(s_serif[i], s).w > room) i++;
  return s_serif[i];
}

int main(void) { // Al mercato is the one that moves
  app_run(&(Face){ .init = init, .draw = draw, .more_for = ANSWER_FOR, .moves = 1 << 6, .italian = true, .turns = OPT_OWN, .options = "000300" });
}
