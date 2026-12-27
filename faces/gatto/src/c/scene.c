#include "scene.h"
#include "core/data.h"
#include "core/pictures.h"
#include <stdlib.h>
#include <string.h>

// PLACES.bin (tools/scenes.py): a count, where each starts and the last ends (16 bits), then for each its prop, how far that
// is moved over, whether it's in front of the cat, round it or behind, the cat's place and size, and its words, in Italian and in English.
typedef struct __attribute__((__packed__)) { uint8_t prop; int8_t shift; uint8_t order; int8_t x, y; uint8_t size; char words[88]; } Place;
enum { BEFORE, ROUND, BEHIND };
#define MIDDLE_X 130
#define SCARVES POSES        // the pictures after the poses, a scarf for each but the last
#define SWING (5 * PX)
#define SECOND 1000

static Place read_place(int i) {
  ResHandle h = resource_get_handle(RESOURCE_ID_PLACES);
  uint16_t at[2] = { 0, 0 };
  Place p = { 0 };
  resource_load_byte_range(h, 2 + 2 * i, (uint8_t *)at, sizeof(at));
  resource_load_byte_range(h, at[0], (uint8_t *)&p, at[1] - at[0] < (int)sizeof(p) ? at[1] - at[0] : (int)sizeof(p) - 1);
  return p;
}

void scene_load(void) { pictures_load(RESOURCE_ID_PICTURES); }

#define ENTRY 7              // characters: minutes since the plan's first (three), the place (two), the pose and verb, the layers
#define PLAN_STANDS (2 * 3600) // its last scene, this long

static int base36(const char *s, int n) {
  char digits[8];
  snprintf(digits, sizeof(digits), "%.*s", n, s);
  return strtol(digits, NULL, 36);
}

Scene scene_now(time_t now) {
  const char *plan = data_text(SLOT_DATA), *colon = strchr(plan, ':'), *found = NULL;
  time_t at = 0;
  if (colon) {
    time_t first = (time_t)base36(plan, colon - plan) * 60;
    for (const char *s = colon + 1; strlen(s) >= ENTRY; s += ENTRY) {
      time_t t = first + base36(s, 3) * 60;
      if (t > now) break;
      found = s;
      at = t;
    }
  }
  if (found && now - at < PLAN_STANDS) {
    int how = base36(found + 5, 1);
    return (Scene){ base36(found + 3, 2), how / VERBS, how % VERBS, base36(found + 6, 1) };
  }
  ResHandle alone = resource_get_handle(RESOURCE_ID_ALONE);
  uint8_t s[3] = { 0 };
  uint32_t hour = now / 3600, count = resource_size(alone) / sizeof(s);
  if (count) resource_load_byte_range(alone, (hour * 2654435761u >> 8) % count * sizeof(s), s, sizeof(s));
  return (Scene){ s[0], s[1], s[2], 0 };
}

static const char *next_word(const char *s) { return s + strlen(s) + 1; }

SceneWords scene_words(const Scene *s, bool english) {
  Place p = read_place(s->place);
  SceneWords w;
  const char *where = english ? next_word(next_word(p.words)) : p.words;
  snprintf(w.where, sizeof(w.where), "%.*s", (int)sizeof(w.where) - 1, where);
  snprintf(w.what, sizeof(w.what), "%.*s", (int)sizeof(w.what) - 1, next_word(where));
  return w;
}

const char *scene_verb(const Scene *s, bool english) {
  static const char *const kVerbs[VERBS][2] = { { "è", "is" }, { "aspetta", "is waiting" }, { "si nasconde", "is hiding" }, { "si riposa", "is resting" }, { "dorme", "is asleep" } };
  return kVerbs[s->verb % VERBS][english];
}

// The sky behind it: rain or snow either side, falling while it moves, and a moon at night.
static void sky(GContext *ctx, int layers, int ms) {
  static const uint8_t kDrops[][2] = { { 28, 100 }, { 22, 130 }, { 44, 112 }, { 40, 146 }, { 62, 124 }, { 232, 104 }, { 238, 132 }, { 216, 116 },
                                       { 220, 148 }, { 198, 128 }, { 78, 100 }, { 182, 104 } };
  if (layers & LAYER_NIGHT) {
    paint_disc(ctx, PT(42, 108), 10 * PX, GColorChromeYellow);
    paint_disc(ctx, PT(47, 105), 9 * PX, GColorPastelYellow);
    static const uint8_t kStars[][2] = { { 24, 126 }, { 66, 98 }, { 218, 104 }, { 234, 122 }, { 196, 96 } };
    for (unsigned i = 0; i < ARRAY_LENGTH(kStars); i++) paint_disc(ctx, PT(kStars[i][0], kStars[i][1]), 24, GColorChromeYellow);
  }
  if (!(layers & (LAYER_RAIN | LAYER_SNOW))) return;
  for (unsigned i = 0; i < ARRAY_LENGTH(kDrops); i++) {
    int fall = layers & LAYER_RAIN ? 3 : 1, y = 96 + (kDrops[i][1] - 96 + ms * fall * 20 / SECOND) % 58, x = kDrops[i][0];
    if (layers & LAYER_RAIN) paint_line(ctx, PT(x + 2, y), PT(x - 1, y + 8), 2 * PX, GColorPictonBlue);
    else paint_disc(ctx, PT(x, y), 30, GColorPictonBlue);
  }
}

void scene_draw(GContext *ctx, const Scene *s, int ms) {
  Place p = read_place(s->place);
  Pose prop = { .at = PT(MIDDLE_X + p.shift, FLOOR), .size = 100 };
  Pose cat = { .at = PT(MIDDLE_X + p.x, FLOOR - p.y), .size = p.size };
  if (ms) { // two swishes that die away, then a blink
    cat.swing = SWING * sin_lookup(TRIG_MAX_ANGLE * ms / (SECOND / 2) % TRIG_MAX_ANGLE) / TRIG_MAX_RATIO * (SECOND - ms) / SECOND;
    cat.blink = ms > 650 && ms < 800;
  }
  sky(ctx, s->layers, ms);
  if (p.order == BEHIND) pictures_draw(ctx, p.prop, PART_ALL, &prop);
  if (p.order == ROUND) pictures_draw(ctx, p.prop, PART_BACK, &prop);
  pictures_draw(ctx, s->pose, PART_ALL, &cat);
  if (s->layers & LAYER_SCARF && s->pose != SLEEP) pictures_draw(ctx, SCARVES + s->pose, PART_ALL, &cat);
  if (p.order == ROUND) pictures_draw(ctx, p.prop, PART_FRONT, &prop);
  if (p.order == BEFORE) pictures_draw(ctx, p.prop, PART_ALL, &prop);
}
