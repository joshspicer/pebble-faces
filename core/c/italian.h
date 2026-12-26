#pragma once
#include <pebble.h>

// Telling the time in Italian.
// The hour's own word, less its article: "dieci", "una", "mezzanotte" for 0 and "mezzogiorno" for 12.
const char *italian_hour(int hour);
// What goes before it in a sentence: "Sono le ", "È l’" (run into "una") or "È ".
const char *italian_is(int hour);
// A time to the nearest five minutes as people say it: the hour it's called by, on for "meno", and the rest: "e un
// quarto", "meno dieci", "in punto".
const char *italian_minutes(int minute, int *hour);
// 0 to 99 in words: "ventuno", "trentotto", "cinquantatré".
void italian_number(int n, char *out, size_t size);
