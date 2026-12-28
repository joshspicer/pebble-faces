#pragma once
#include <pebble.h>

// What doesn't move while the backlight is on, drawn once and then put back for each frame, in front of what moves as well as behind it.
// It takes some 60 KB of memory; without that much there's none, and the face draws it all each time. app.c forgets it whenever anything
// but time moves on. In a face's draw:
//   if (!still_show(ctx)) { what's behind; if (still_begin(ctx)) { what's in front; still_keep(ctx); } }
//   what moves; if (!still_front(ctx)) what's in front;
bool still_show(GContext *ctx);  // puts all of it back; false if there's none
bool still_begin(GContext *ctx); // what's drawn from here is in front; false if there's no room to keep it
void still_keep(GContext *ctx);
bool still_front(GContext *ctx); // puts back what's in front; false if there's none
void still_drop(void);           // forgets it, and frees its memory
