#pragma once
#include "app.h"
#include "paint.h"

// A chart of the land round the wearer, as the phone drew it up (core/js/chart.js): pale, to go under a face's own marks. Its
// bytes are its id (4, the highest first), then shapes, each its kind, how many points (2, the highest first) and an x and a y
// for each, 0 to 255 across a square CHART_SIDE px wide:
//   water, ground over the first height and over the second, class B, C and D airspace: outlines (a hole goes the other way)
//   an airport: its place, then its runway's heading and whether it has a tower
//   a line across the chart: 0 for a meridian or 1 for a parallel, then where
#define CHART_LEN 2048
#define CHART_SIDE 420

void chart_load(void);
// Keeps the chart a message has; true if it had one.
bool chart_receive(DictionaryIterator *iter);
uint32_t chart_id(void); // 0 for none

// Draws it with its northwest corner at `corner` (units), and the land beyond it; or, with none, a plain sheet.
void chart_draw(GContext *ctx, Pt corner);
