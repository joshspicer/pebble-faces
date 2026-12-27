#pragma once
#include "core/app.h"
#include "core/paint.h"
#include "core/spots.h"
#include "study.h"

// The face's styles, in the order of the settings page (pkjs/index.js). Each draws the whole face for what's known of the studying.
typedef void (*Style)(GContext *ctx, const State *st, const Study *s);
void pile_draw(GContext *ctx, const State *st, const Study *s);
void card_style_draw(GContext *ctx, const State *st, const Study *s);
void sixty_draw(GContext *ctx, const State *st, const Study *s);
void heatmap_draw(GContext *ctx, const State *st, const Study *s);

// A card in place of the style's own picture, with the deck it's from.
void card_draw(GContext *ctx, const State *st, const Study *s, const Card *card, bool turned);
void clock_draw(GContext *ctx, const State *st, Font f, int y);
void check_draw(GContext *ctx, int x, int y, GColor color);
// The status icons, or while there are none a spot, in the middle at y.
void top_draw(GContext *ctx, const State *st, Option spot, int y);
