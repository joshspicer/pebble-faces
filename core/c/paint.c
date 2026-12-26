#include "paint.h"

#define SUB 4                    // samples across a pixel, and down it
#define STEP (PX / SUB)
#define MAX_CROSS 40             // edges a scanline may cross
#define MAX_NEAR 160             // edges a row of pixels may meet
#define MAX_PTS 64               // a turned shape's points
#define DISC_PTS 32
#define ARC_STEP DEG(4)

static int32_t mul(int32_t r, int32_t trig) { return (int32_t)(((int64_t)r * trig + TRIG_MAX_RATIO / 2) >> 16); }

Pt paint_polar(Pt c, int32_t r, int32_t a) { return (Pt){ c.x + mul(r, sin_lookup(a)), c.y - mul(r, cos_lookup(a)) }; }

Pt paint_turn(Pt p, Pt c, int32_t a) {
  int32_t s = sin_lookup(a), k = cos_lookup(a);
  return (Pt){ c.x + mul(p.x, k) - mul(p.y, s), c.y + mul(p.x, s) + mul(p.y, k) };
}

Canvas paint_begin(GContext *ctx) { return (Canvas){ graphics_capture_frame_buffer(ctx) }; }
void paint_end(GContext *ctx, Canvas *cv) { if (cv->fb) graphics_release_frame_buffer(ctx, cv->fb); }

static int mix(int under, int over, int cover) { return (under * (16 - cover) + over * cover + 8) / 16; }

static void dot(GBitmapDataRowInfo row, int x, int cover, GColor c) {
  if (x < row.min_x || x > row.max_x) return;
  GColor8 *p = (GColor8 *)&row.data[x];
  *p = cover >= 16 ? c : (GColor8){ .a = 3, .r = mix(p->r, c.r, cover), .g = mix(p->g, c.g, cover), .b = mix(p->b, c.b, cover) };
}

void paint_dot(const Canvas *cv, int x, int y, int cover, GColor color) {
  if (!cv->fb || cover <= 0 || y < 0 || y >= PBL_DISPLAY_HEIGHT) return;
  dot(gbitmap_get_data_row_info(cv->fb, y), x, cover, color);
}

// Adds the samples between two crossings of a scanline to each pixel's cover.
static void span(uint8_t *cover, int32_t from, int32_t to) {
  // Samples sit at STEP / 2, then every STEP: the first at or after `from`, and the first at or after `to`.
  int32_t a = (from + STEP / 2 - 1) >> 2, b = (to + STEP / 2 - 1) >> 2;
  if (a < 0) a = 0;
  if (b > PBL_DISPLAY_WIDTH * SUB) b = PBL_DISPLAY_WIDTH * SUB;
  while (a < b && a % SUB) cover[a++ / SUB]++;
  for (; a + SUB <= b; a += SUB) cover[a / SUB] += SUB;
  while (a < b) cover[a++ / SUB]++;
}

void paint_fill(GContext *ctx, const Pt *pts, int n, GColor color) { paint_rings(ctx, pts, &(uint16_t){ n }, 1, color); }

void paint_rings(GContext *ctx, const Pt *pts, const uint16_t *ends, int rings, GColor color) {
  int n = ends[rings - 1];
  int32_t top = INT32_MAX, bottom = INT32_MIN;
  for (int i = 0; i < n; i++) {
    if (pts[i].y < top) top = pts[i].y;
    if (pts[i].y > bottom) bottom = pts[i].y;
  }
  int y0 = top < 0 ? 0 : top / PX, y1 = bottom < 0 ? -1 : bottom / PX;
  if (y1 >= PBL_DISPLAY_HEIGHT) y1 = PBL_DISPLAY_HEIGHT - 1;
  Canvas cv = paint_begin(ctx);
  if (!cv.fb) return;
  for (int y = y0; y <= y1; y++) {
    uint8_t cover[PBL_DISPLAY_WIDTH] = { 0 };
    struct { uint16_t a, b; } near[MAX_NEAR]; // the edges this row meets, so its four lines needn't look at them all
    int some = 0;
    for (int i = 0, ring = 0, first = 0; i < n && some < MAX_NEAR; i++) {
      int then = i + 1 < ends[ring] ? i + 1 : first;
      if (i + 1 == ends[ring]) first = ends[ring++];
      int32_t a = pts[i].y, b = pts[then].y;
      if ((a < y * PX && b < y * PX) || (a >= (y + 1) * PX && b >= (y + 1) * PX)) continue;
      near[some].a = i;
      near[some++].b = then;
    }
    if (!some) continue;
    for (int s = 0; s < SUB; s++) {
      int32_t line = y * PX + s * STEP + STEP / 2;
      struct { int32_t x; int8_t way; } cross[MAX_CROSS];
      int found = 0;
      for (int i = 0; i < some && found < MAX_CROSS; i++) {
        Pt a = pts[near[i].a], b = pts[near[i].b];
        if ((a.y <= line) == (b.y <= line)) continue;
        int32_t x = a.x + (int32_t)((int64_t)(line - a.y) * (b.x - a.x) / (b.y - a.y));
        int at = found++;
        for (; at > 0 && cross[at - 1].x > x; at--) cross[at] = cross[at - 1];
        cross[at].x = x;
        cross[at].way = a.y < b.y ? 1 : -1;
      }
      for (int i = 0, wound = 0; i + 1 < found; i++) {
        wound += cross[i].way;
        if (wound) span(cover, cross[i].x, cross[i + 1].x);
      }
    }
    GBitmapDataRowInfo row = gbitmap_get_data_row_info(cv.fb, y);
    for (int x = row.min_x; x <= row.max_x; x++) if (cover[x]) dot(row, x, cover[x], color);
  }
  paint_end(ctx, &cv);
}

void paint_line(GContext *ctx, Pt a, Pt b, int32_t width, GColor color) {
  int32_t angle = atan2_lookup((b.y - a.y) / 4, (b.x - a.x) / 4); // from 3 o'clock: so its sides are square to it
  Pt side = { mul(width, sin_lookup(angle)) / 2, -mul(width, cos_lookup(angle)) / 2 };
  Pt quad[] = { { a.x + side.x, a.y + side.y }, { b.x + side.x, b.y + side.y }, { b.x - side.x, b.y - side.y }, { a.x - side.x, a.y - side.y } };
  paint_fill(ctx, quad, 4, color);
}

void paint_disc(GContext *ctx, Pt c, int32_t r, GColor color) {
  paint_oval(ctx, c, r, r, 0, color);
}

void paint_oval(GContext *ctx, Pt c, int32_t rx, int32_t ry, int32_t angle, GColor color) {
  Pt pts[DISC_PTS];
  for (int i = 0; i < DISC_PTS; i++) {
    int32_t a = TRIG_MAX_ANGLE * i / DISC_PTS;
    pts[i] = paint_turn((Pt){ mul(rx, sin_lookup(a)), -mul(ry, cos_lookup(a)) }, c, angle);
  }
  paint_fill(ctx, pts, DISC_PTS, color);
}

void paint_arc(GContext *ctx, Pt c, int32_t r, int32_t from, int32_t to, int32_t width, GColor color) {
  while (from < to) {
    int32_t end = from + ARC_STEP * 7 < to ? from + ARC_STEP * 7 : to, over = end < to ? ARC_STEP / 8 : 0; // no seams
    Pt pts[16];
    for (int i = 0; i < 8; i++) {
      int32_t a = from + (end + over - from) * i / 7;
      pts[i] = paint_polar(c, r + width / 2, a);
      pts[15 - i] = paint_polar(c, r - width / 2, a);
    }
    paint_fill(ctx, pts, 16, color);
    from = end;
  }
}

void paint_shape(GContext *ctx, const Pt *shape, int n, Pt c, int32_t angle, GColor color, int32_t key, GColor key_color) {
  Pt pts[MAX_PTS];
  if (n > MAX_PTS) n = MAX_PTS;
  for (int i = 0; i < n; i++) pts[i] = paint_turn(shape[i], c, angle);
  if (key) {
    for (int i = 0; i < n; i++) {
      paint_line(ctx, pts[i], pts[(i + 1) % n], 2 * key, key_color);
      paint_disc(ctx, pts[i], key, key_color);
    }
  }
  paint_fill(ctx, pts, n, color);
}

void paint_ticks(GContext *ctx, int n, int skip, int32_t from, int32_t r0, int32_t r1, int32_t width, GColor color) {
  for (int i = 0; i < n; i++) {
    int32_t a = from + TRIG_MAX_ANGLE * i / n;
    if (!skip || i % skip) paint_line(ctx, paint_polar(MIDDLE, r0, a), paint_polar(MIDDLE, r1, a), width, color);
  }
}
