#include "glyphs.h"
#include <stdlib.h>

// A resource (tools/glyphs.py): the count, then each glyph, then their bitmaps, rows of bits, the first the lowest.
struct Glyphs {
  uint16_t count, _pad;
  struct __attribute__((__packed__)) Glyph {
    uint16_t code;
    uint8_t w, h;
    int8_t left, top;   // the ink from the pen, and its top from the baseline (up is negative)
    uint16_t advance;   // sixteenths of a px
    uint16_t at;        // the bitmap, from the end of the glyphs
  } glyph[];
};
#define MAX_FONTS 16
#define MAX_TEXT 24
#define KEYLINE 3

static Glyphs *s_fonts[MAX_FONTS];
static int s_count;

const Glyphs *glyphs_load(uint32_t resource) {
  ResHandle h = resource_get_handle(resource);
  size_t size = resource_size(h);
  Glyphs *g = s_count < MAX_FONTS ? malloc(size) : NULL;
  if (!g) { APP_LOG(APP_LOG_LEVEL_ERROR, "no room for a font of %d bytes", (int)size); return NULL; }
  resource_load(h, (uint8_t *)g, size);
  s_fonts[s_count++] = g;
  return g;
}

void glyphs_unload(void) { while (s_count) free(s_fonts[--s_count]); }

// A text laid out: each glyph with its ink's place, and the ink of them all.
typedef struct { const struct Glyph *g; int16_t x, y; } Placed;
typedef struct { Placed glyph[MAX_TEXT]; int count; int x0, y0, x1, y1; } Layout;

static uint32_t next_code(const char **s) {
  const uint8_t *p = (const uint8_t *)*s;
  int more = *p >= 0xE0 ? 2 : *p >= 0xC0 ? 1 : 0;
  uint32_t c = more == 2 ? *p & 0x0F : more ? *p & 0x1F : *p;
  for (p++; more && *p; more--, p++) c = c << 6 | (*p & 0x3F);
  *s = (const char *)p;
  return c;
}

static Layout lay_out(const Glyphs *g, const char *s) {
  Layout l = { .x0 = 999, .y0 = 999, .x1 = -999, .y1 = -999 };
  int32_t pen = 0;
  while (g && *s && l.count < MAX_TEXT) {
    uint32_t code = next_code(&s);
    for (int i = 0; i < g->count; i++) {
      const struct Glyph *c = &g->glyph[i];
      if (c->code != code) continue;
      int x = (pen + 8) / 16 + c->left, y = c->top;
      pen += c->advance;
      if (!c->w) break;
      l.glyph[l.count++] = (Placed){ c, x, y };
      if (x < l.x0) l.x0 = x;
      if (y < l.y0) l.y0 = y;
      if (x + c->w > l.x1) l.x1 = x + c->w;
      if (y + c->h > l.y1) l.y1 = y + c->h;
      break;
    }
  }
  return l;
}

static bool ink(const Glyphs *g, const struct Glyph *c, int x, int y) {
  if (x < 0 || y < 0 || x >= c->w || y >= c->h) return false;
  int bit = y * c->w + x;
  return ((const uint8_t *)&g->glyph[g->count])[c->at + bit / 8] >> (bit % 8) & 1;
}

GSize glyphs_size(const Glyphs *g, const char *s) {
  Layout l = lay_out(g, s);
  return l.count ? GSize(l.x1 - l.x0, l.y1 - l.y0) : GSizeZero;
}

static void draw(GContext *ctx, const Glyphs *g, const Layout *l, int left, int top, GColor color) {
  Canvas cv = paint_begin(ctx);
  for (int i = 0; i < l->count; i++) {
    const Placed *p = &l->glyph[i];
    for (int y = 0; cv.fb && y < p->g->h; y++) {
      int at = top + p->y - l->y0 + y, from = left + p->x - l->x0;
      if (at < 0 || at >= PBL_DISPLAY_HEIGHT) continue;
      GBitmapDataRowInfo row = gbitmap_get_data_row_info(cv.fb, at);
      for (int x = 0; x < p->g->w; x++) {
        if (from + x >= row.min_x && from + x <= row.max_x && ink(g, p->g, x, y)) row.data[from + x] = color.argb;
      }
    }
  }
  paint_end(ctx, &cv);
}

static void place(GContext *ctx, const Glyphs *g, const char *s, int x, int y, Align align, GColor color, const GColor *key) {
  Layout l = lay_out(g, s);
  if (!l.count) return;
  int w = l.x1 - l.x0, left = align == LEFT ? x : align == CENTER ? x - w / 2 : x - w, top = y - (l.y1 - l.y0) / 2;
  for (int dy = -KEYLINE; key && dy <= KEYLINE; dy++) {
    for (int dx = -KEYLINE; dx <= KEYLINE; dx++) {
      int far = dx * dx + dy * dy; // only the rim: strokes are thicker than what's inside it
      if (far <= KEYLINE * KEYLINE + 1 && far > (KEYLINE - 1) * (KEYLINE - 1)) draw(ctx, g, &l, left + dx, top + dy, *key);
    }
  }
  draw(ctx, g, &l, left, top, color);
}

void glyphs_draw(GContext *ctx, const Glyphs *g, const char *s, int x, int y, Align align, GColor color) {
  place(ctx, g, s, x, y, align, color, NULL);
}

void glyphs_on(GContext *ctx, const Glyphs *g, const char *s, int x, int baseline, Align align, GColor color) {
  Layout l = lay_out(g, s);
  if (l.count) glyphs_draw(ctx, g, s, x, baseline + l.y0 + (l.y1 - l.y0) / 2, align, color);
}

void glyphs_keyed(GContext *ctx, const Glyphs *g, const char *s, int x, int y, Align align, GColor color, GColor key) {
  place(ctx, g, s, x, y, align, color, &key);
}

// Each pixel it may reach, turned back to the text and sampled 4 x 4.
void glyphs_turned(GContext *ctx, const Glyphs *g, const char *s, Pt c, int32_t angle, GColor color) {
  Layout l = lay_out(g, s);
  if (!l.count) return;
  int reach = (l.x1 - l.x0 + l.y1 - l.y0) / 2 + 1, cx = c.x / PX, cy = c.y / PX;
  Pt middle = { (l.x0 + l.x1) * PX / 2, (l.y0 + l.y1) * PX / 2 };
  Canvas cv = paint_begin(ctx);
  for (int y = cy - reach; y <= cy + reach; y++) {
    for (int x = cx - reach; x <= cx + reach; x++) {
      int cover = 0;
      for (int k = 0; k < 16; k++) {
        Pt p = { x * PX + (k % 4) * 4 + 2 - c.x, y * PX + (k / 4) * 4 + 2 - c.y };
        p = paint_turn(p, middle, -angle);
        for (int i = 0; i < l.count; i++) {
          const Placed *q = &l.glyph[i];
          if (ink(g, q->g, (p.x >> 4) - q->x, (p.y >> 4) - q->y)) { cover++; break; }
        }
      }
      paint_dot(&cv, x, y, cover, color);
    }
  }
  paint_end(ctx, &cv);
}
