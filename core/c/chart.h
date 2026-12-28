#pragma once
#include "app.h"
#include "paint.h"

// A chart of the land round the wearer, as the phone drew it up (core/js/chart.js) and large.h keeps it: pale, to go
// under a face's own marks. Its bytes are shapes, each its kind, how many points (2, the highest first) and an x and a y
// for each, 0 to 255 across a square CHART_SIDE px wide:
//   water, ground over the first height and over the second, class B, C and D airspace: outlines (a hole goes the other way)
//   an airport: its place, then its runway's heading (255 if it isn't known) and its flags
//   a line across the chart: 0 for a meridian or 1 for a parallel, then where
//   a ferry's route, end to end, and places on the water: not drawn here, for what a face has moving on it
#define CHART_SIDE 420

typedef enum { CHART_WATER, CHART_HIGH, CHART_HIGHER, CHART_B, CHART_C, CHART_D, CHART_AIRPORT, CHART_LINE, CHART_FERRY, CHART_WAVES } ChartKind;
typedef struct { ChartKind kind; int n; const uint8_t *points; } ChartShape;
enum { CHART_TOWER = 1, CHART_BEACON = 2 }; // an airport's flags

// Steps through the shapes: `at` starts at 0. False at the end, or where the bytes make no sense.
bool chart_next(int *at, ChartShape *out);
Pt chart_point(Pt corner, const ChartShape *s, int i);

// How it's drawn: `dark` for the night, and with `sky` each airport, in their order, in the color of its flight category's first letter, or
// gray for any other; without, by whether it has a tower.
typedef struct { bool dark; const char *sky; } ChartLook;

// Draws it with its northwest corner at `corner` (units), and the land beyond it; or, with none, a plain sheet.
void chart_draw(GContext *ctx, Pt corner, ChartLook look);
