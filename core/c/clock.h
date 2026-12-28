#pragma once
#include <pebble.h>

// What a format from the Date and Zulu plugin says at `now` (core/js/clock.js has how they're written): "MON 28 · 14:05Z".
void clock_say(const char *format, time_t now, char *out, size_t size);
