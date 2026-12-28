#pragma once
#include <pebble.h>

// Text in the watch's own fonts, placed by its capitals: y is the middle of their height, so lines sit where they're
// meant to whatever the font's own spacing. Text in the fonts a face brings is glyphs.h.
typedef enum {
  F_GOTHIC_14, F_GOTHIC_14B, F_GOTHIC_18, F_GOTHIC_18B, F_GOTHIC_24, F_GOTHIC_24B, F_GOTHIC_28, F_GOTHIC_28B,
  F_LECO_32, F_LECO_36, F_LECO_42, F_LECO_60, F_COUNT
} Font;
typedef enum { LEFT, CENTER, RIGHT } Align; // what x is of the text

int text_w(const char *s, GFont f); // icons.c measures with this
int text_width(const char *s, Font f);
void text_draw(GContext *ctx, const char *s, Font f, int x, int y, Align align, GColor color);
// The same with a keyline, for text in front of something.
void text_keyed(GContext *ctx, const char *s, Font f, int x, int y, Align align, GColor color, GColor key);
// How wide a line centred at y can be and stay within `radius` px of the middle of the screen: SCREEN_R clears its edge.
#define SCREEN_R 126
int text_room(int y, Font f, int radius);
// Cuts s, in a buffer of `size`, to as much as `room` px holds, ending in "…".
void text_cut(char *s, size_t size, Font f, int room);

// The next size down, or the same if there's none.
Font text_smaller(Font f);
// The same size, bold.
Font text_bold(Font f);
// The font for s in `room` px: f, or a size smaller, and then cut.
Font text_fit(char *s, size_t size, Font f, int room);

// As many lines as it takes, in the middle of a box: in f, one of the bold Gothics, or the largest under it that fits.
void text_box(GContext *ctx, const char *s, Font f, GRect box, GColor color);

void text_upcase(char *s);
// "10:10" as the watch's 12/24-hour setting has it, and its two halves ("9", "05").
void text_clock(time_t at, char *out, size_t size);
void text_hour(const struct tm *t, char *out, size_t size);
void text_minute(const struct tm *t, char *out, size_t size);
// "SAT" and "SAT 26", or "SAB" in a face that's in Italian.
void text_day(const struct tm *t, char *out, size_t size);
void text_date(const struct tm *t, char *out, size_t size);
