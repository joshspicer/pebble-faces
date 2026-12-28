#pragma once
#include "core/paint.h"

#define SOCK_ACROSS 34 // px it needs, however it stands

// A windsock seen from above, its middle at `at` and streaming towards `to`. It has a band for each 3 kt, as real ones do, and as many
// are filled as the wind can hold up: all five at 15 kt. The rest hang limp. As it waves, more wind makes it quicker, and gusts kick it.
void sock_draw(GContext *ctx, Pt at, int32_t to, int wind, int gust, int ms);
