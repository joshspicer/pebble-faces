#include "still.h"

#define SEEN 0xC0 // a color's two bits of alpha, which the screen doesn't use: while it's kept, only what's in front has them (paint.c and the system draw with them)

static uint8_t *s_kept; // the screen's rows, one after another
static bool s_ready;

typedef enum { SIZE, BEGIN, KEEP, ALL, FRONT } Way;

// Goes over the screen's pixels, and what's kept of them. How many there are; 0 if the screen isn't to be had.
static size_t go(GContext *ctx, Way way) {
  GBitmap *screen = graphics_capture_frame_buffer(ctx);
  size_t n = 0;
  if (!screen) return 0;
  for (int y = 0; y < gbitmap_get_bounds(screen).size.h; y++) {
    GBitmapDataRowInfo row = gbitmap_get_data_row_info(screen, y);
    uint8_t *p = row.data + row.min_x, *end = row.data + row.max_x + 1, *k = s_kept + n;
    n += end - p;
    switch (way) {
      case SIZE: break;
      case BEGIN: while (p < end) *p++ &= ~SEEN; break;
      case KEEP: for (; p < end; *p++ |= SEEN) *k++ = *p; break;
      case ALL: while (p < end) *p++ = *k++ | SEEN; break;
      case FRONT: for (; p < end; p++, k++) if (*k & SEEN) *p = *k; break;
    }
  }
  graphics_release_frame_buffer(ctx, screen);
  return n;
}

bool still_show(GContext *ctx) { return s_ready && go(ctx, ALL); }
bool still_front(GContext *ctx) { return s_ready && go(ctx, FRONT); }

bool still_begin(GContext *ctx) {
  size_t n = go(ctx, SIZE);
  if (!s_kept && n) s_kept = malloc(n);
  return s_kept && go(ctx, BEGIN);
}

void still_keep(GContext *ctx) { s_ready = go(ctx, KEEP); }

void still_drop(void) {
  free(s_kept);
  s_kept = NULL;
  s_ready = false;
}
