#pragma once
#include "app.h"
#include "paint.h"

// A chart of the land round the wearer, as the phone drew it up (core/js/chart.js) and large.h keeps it: pale, to go
// under a face's own marks. Its bytes are shapes, each its kind, how many points (2, the highest first) and an x and a y
// for each, 0 to 255 across a square CHART_SIDE px wide:
//   water, ground over the first height and over the second, class B, C and D airspace: outlines (a hole goes the other way)
//   an airport: its place, then its runway's heading (255 if it isn't known) and whether it has a tower
//   a line across the chart: 0 for a meridian or 1 for a parallel, then where
#define CHART_SIDE 420

// Draws it with its northwest corner at `corner` (units), and the land beyond it; or, with none, a plain sheet.
void chart_draw(GContext *ctx, Pt corner);
