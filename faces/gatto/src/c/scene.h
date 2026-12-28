#pragma once
#include <pebble.h>

// A scene: a place for the cat (props.txt), its pose, the verb that says what it's doing, and what the real weather adds.
typedef enum { SIT, LOAF, SLEEP, POSES } CatPose;
typedef enum { LAYER_RAIN = 1, LAYER_SNOW = 2, LAYER_NIGHT = 4, LAYER_SCARF = 8 } Weather;
typedef struct { uint8_t place, pose, verb, layers; } Scene;
#define VERBS 5
#define FLOOR 168

typedef struct { char where[16], what[28]; } SceneWords; // "sotto", "il tavolo": the first is the one to learn

void scene_load(void);
// The scene for now: the one the phone's plan has (DATA, core/js/moments.js), or once that's run out, one for the hour.
Scene scene_now(time_t now);
SceneWords scene_words(const Scene *s, bool english);
const char *scene_verb(const Scene *s, bool english); // "è", "dorme"
// Draws it between y 68 and the floor; `ms` into its movement, or 0 at rest, and `mood` for which it is (life.h).
void scene_draw(GContext *ctx, const Scene *s, int ms, uint32_t mood);
