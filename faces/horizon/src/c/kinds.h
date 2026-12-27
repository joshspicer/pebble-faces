#pragma once
#include <pebble.h>

// The colour for the kind of the event that starts then (DATA, pkjs/kinds.js): one that shows on white, or on black.
GColor kind_color(time_t start, bool on_black);
