#pragma once
#include "core/app.h"
#include "core/glyphs.h"
#include "core/spots.h"

// La lancetta's styles, in the order of the settings page (pkjs/index.js): each draws the whole face, with the fonts its
// `init` loads (only the chosen style's are in memory).
typedef struct { void (*init)(void); void (*draw)(GContext *ctx, const State *st); } Style;
extern const Style kLancetta, kParole, kFrase, kCarta, kItalica, kConiugazione, kMercato, kTombola;
#define ANSWER_FOR 12 // seconds a flick shows A parole's exact time, or a card's answer

// The settings' Italian serif at the largest size a text fits `room` at: its fonts, loaded by serif_load from the size
// `from` down.
typedef enum { SERIF_50, SERIF_44, SERIF_38, SERIF_34, SERIF_30, SERIF_26, SERIF_22, SERIF_COUNT } Serif;
void serif_load(Serif from);
const Glyphs *serif_fit(const char *s, Serif from, int room);
