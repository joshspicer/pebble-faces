#include "low.h"
#include "core/motion.h"
#include <string.h>

#define W PBL_DISPLAY_WIDTH
#define H PBL_DISPLAY_HEIGHT
#define ONE 64              // the veil over a pixel, from none to all of it

// How much of it at each step. A ceiling is heaviest down to FROM and never quite gone below TO; fog is none within NEAR px of the plane and
// all it gets at `far`.
#define PART(x) ((int)((x) * ONE + 0.5))
static const struct { uint8_t top, low; } kCeiling[] = { { PART(.42), PART(.06) }, { PART(.56), PART(.10) }, { PART(.70), PART(.16) } };
static const struct { uint8_t far, most; } kFog[] = { { 190, PART(.66) }, { 150, PART(.76) }, { 120, PART(.84) } };
#define FROM 58
#define TO 165
#define NEAR 28

#define EDGE 2              // px of black round what's kept clear,
#define EASES 3             // and then as many steps back to the whole veil,
#define EASE 3              // each so many
#define RUNWAY_MOST PART(.5) // the runway's lit, and has to be read
#define CELL 8              // px from one sample of the gaps to the next
#define CELLS (W / CELL + 2)
#define GAP_FROM (-16)      // of the waves below, where a gap ends and the layer is whole
#define GAP_TO 16
#define UNEVEN 5            // fog is a little thicker in places: one part in so many

#define RING 4              // px wide,
#define RING_R 127          // and its middle
#define GLOW 16             // px the fog's reaches in
#define GLOW_MOST PART(.5)

#define BEACON PT(65, 37)
#define TURN 2400           // ms from one flash to the next, green and white in turn, 24 to 30 a minute (AIM 2-1, airport beacons)
#define FLASH 1100

// Bayer's order, 8 x 8: how much veil it takes for a pixel to go gray. Each is gray or what it was, so colors stay what they are.
static const uint8_t kOrder[8][8] = { { 0, 32, 8, 40, 2, 34, 10, 42 }, { 48, 16, 56, 24, 50, 18, 58, 26 }, { 12, 44, 4, 36, 14, 46, 6, 38 }, { 60, 28, 52, 20, 62, 30, 54, 22 },
                                      { 3, 35, 11, 43, 1, 33, 9, 41 }, { 51, 19, 59, 27, 49, 17, 57, 25 }, { 15, 47, 7, 39, 13, 45, 5, 37 }, { 63, 31, 55, 23, 61, 29, 53, 21 } };

#define WORDS ((W + 31) / 32)
typedef uint32_t Mask[H][WORDS]; // a bit for each pixel
static Mask s_edge, s_ease[EASES];

static int ramp(int v, int from, int to) { // 0 to ONE, gently at both ends
  int t = v <= from ? 0 : v >= to ? ONE : (v - from) * ONE / (to - from);
  return t * t * (3 * ONE - 2 * t) / (ONE * ONE);
}

// Every bit, and those beside it: with `corners`, diagonally too.
static void grow(Mask m, bool corners) {
  uint32_t above[WORDS] = { 0 };
  for (int y = 0; y < H; y++) {
    uint32_t row[WORDS], wide[WORDS];
    memcpy(row, m[y], sizeof(row));
    for (int i = 0; i < WORDS; i++) wide[i] = row[i] | row[i] << 1 | row[i] >> 1 | (i ? row[i - 1] >> 31 : 0) | (i + 1 < WORDS ? row[i + 1] << 31 : 0);
    for (int i = 0; i < WORDS; i++) {
      m[y][i] |= wide[i] | above[i];
      if (y) m[y - 1][i] |= corners ? wide[i] : row[i];
    }
    memcpy(above, corners ? wide : row, sizeof(above));
  }
}

void low_clear(GContext *ctx) {
  memset(s_edge, 0, sizeof(s_edge));
  Canvas cv = paint_begin(ctx);
  if (!cv.fb) return;
  for (int y = 0; y < H; y++) {
    GBitmapDataRowInfo row = gbitmap_get_data_row_info(cv.fb, y);
    for (int x = row.min_x; x <= row.max_x; x++) {
      if (row.data[x] & 0x3F) s_edge[y][x / 32] |= 1u << x % 32;
      row.data[x] = GColorBlackARGB8;
    }
  }
  paint_end(ctx, &cv);
  for (int i = 0; i < EDGE; i++) grow(s_edge, i % 2);
  for (int e = 0; e < EASES; e++) {
    memcpy(s_ease[e], e ? s_ease[e - 1] : s_edge, sizeof(Mask));
    for (int i = 0; i < EASE; i++) grow(s_ease[e], i % 2);
  }
}

// Large soft cells, wider than tall: three waves across each other, which drift at their own pace.
static int cells(int x, int y, int ms) {
  static const struct { int16_t across, down, from; int ms; } kWaves[] = { { 520, 86, 100, 47000 }, { 150, -900, 330, 31000 }, { 240, -120, 320, -23000 } }; // px; degrees
  int sum = 0;
  for (unsigned i = 0; i < ARRAY_LENGTH(kWaves); i++) {
    int32_t a = TRIG_MAX_ANGLE * x / kWaves[i].across + TRIG_MAX_ANGLE * y / kWaves[i].down + DEG(kWaves[i].from) + (int64_t)TRIG_MAX_ANGLE * ms / kWaves[i].ms;
    sum += sin_lookup(a) / (TRIG_MAX_RATIO / ONE);
  }
  return sum / 3;
}

void low_veil(GContext *ctx, Pt plane, Low low, GRect runway, int ms) {
  int px = plane.x / PX, py = plane.y / PX;
  uint8_t fog[2 * W]; // by the distance
  for (int d = 0; d < 2 * W && low.fog; d++) fog[d] = ramp(d, NEAR, kFog[low.fog - 1].far) * kFog[low.fog - 1].most / ONE;
  bool uneven = low.fog || low.broken;
  int8_t rows[2][CELLS];
  Canvas cv = paint_begin(ctx);
  if (!cv.fb) return;
  for (int y = 0; y < H; y++) {
    GBitmapDataRowInfo row = gbitmap_get_data_row_info(cv.fb, y);
    if (uneven && y % CELL == 0) {
      for (int i = 0; i < CELLS; i++) {
        rows[0][i] = y ? rows[1][i] : cells(i * CELL, 0, ms);
        rows[1][i] = cells(i * CELL, y + CELL, ms);
      }
    }
    int layer = 0, d = 0, dy = (y - py) * (y - py), down = y % CELL;
    if (low.layer) layer = kCeiling[low.layer - 1].low + (kCeiling[low.layer - 1].top - kCeiling[low.layer - 1].low) * (ONE - ramp(y, FROM, TO)) / ONE;
    for (int x = row.min_x; x <= row.max_x; x++) {
      int a = layer, wave = 0;
      if (uneven) {
        int i = x / CELL, along = x % CELL;
        int left = rows[0][i] * (CELL - down) + rows[1][i] * down, right = rows[0][i + 1] * (CELL - down) + rows[1][i + 1] * down;
        wave = (left * (CELL - along) + right * along) / (CELL * CELL);
      }
      if (low.broken) a = a * ramp(wave, GAP_FROM, GAP_TO) / ONE;
      if (low.fog) {
        int far = (x - px) * (x - px) + dy;
        while (d * d < far) d++; // it's a pixel nearer or farther than the one before, so this is soon found
        while (d && (d - 1) * (d - 1) >= far) d--;
        int thick = fog[d] + fog[d] * wave / (ONE * UNEVEN);
        if (thick > a) a = thick;
      }
      uint32_t bit = 1u << x % 32;
      if (s_edge[y][x / 32] & bit) {
        row.data[x] = GColorBlackARGB8;
        continue;
      }
      for (int e = 0; e < EASES; e++) if (s_ease[e][y][x / 32] & bit) a -= a / (4 + e);
      if (a > RUNWAY_MOST && grect_contains_point(&runway, &GPoint(x, y))) a = RUNWAY_MOST;
      if (a > kOrder[y & 7][x & 7]) row.data[x] = GColorDarkGrayARGB8;
    }
  }
  paint_end(ctx, &cv);
}

void low_ring(GContext *ctx, Low low) {
  static const int16_t kParts[][2] = { { 12, 78 }, { 92, 168 }, { 182, 236 }, { 290, 348 } }; // degrees: broken is most of the sky, with one clear gap
  if (!low.layer) {
    Canvas cv = paint_begin(ctx);
    for (int y = 0; y < H && cv.fb; y++) {
      GBitmapDataRowInfo row = gbitmap_get_data_row_info(cv.fb, y);
      for (int x = row.min_x; x <= row.max_x; x++) {
        int dx = 2 * x + 1 - W, dy = 2 * y + 1 - H, far = dx * dx + dy * dy, in = W - 2 * GLOW; // from the middle, in half pixels
        if (far <= in * in || s_edge[y][x / 32] >> x % 32 & 1) continue;
        int a = ramp(far, in * in, W * W) * GLOW_MOST / ONE;
        if (a > kOrder[y & 7][x & 7]) row.data[x] = GColorLightGrayARGB8;
      }
    }
    paint_end(ctx, &cv);
  }
  if (low.layer && !low.broken) paint_arc(ctx, MIDDLE, RING_R * PX, 0, TRIG_MAX_ANGLE, RING * PX, GColorLightGray);
  for (unsigned i = 0; low.layer && low.broken && i < ARRAY_LENGTH(kParts); i++) paint_arc(ctx, MIDDLE, RING_R * PX, DEG(kParts[i][0]), DEG(kParts[i][1]), RING * PX, GColorLightGray);
}

void low_glow(GContext *ctx, Pt at, int r, GColor color) {
  int cx = at.x / PX, cy = at.y / PX;
  Canvas cv = paint_begin(ctx);
  for (int y = cy - r; y <= cy + r; y++) {
    for (int x = cx - r; x <= cx + r; x++) {
      int off = lap_length(x - cx, y - cy);
      bool lit = off <= r / 2 ? !((x - cx + y - cy) & 1) : !((x - cx) & 1 || (y - cy) & 1); // every other one, then one in four
      if (off <= r && lit) paint_dot(&cv, x, y, 16, color);
    }
  }
  paint_end(ctx, &cv);
}

void low_beacon(GContext *ctx, int ms) {
  int turn = 0, flash = motion_nudge(motion_pass(ms, TURN, FLASH, &turn), 200, 100, 700, 2);
  GColor color = flash && turn % 2 ? GColorWhite : GColorGreen;
  low_glow(ctx, BEACON, 9 + flash, color);
  paint_disc(ctx, BEACON, 3 * PX, color);
}
