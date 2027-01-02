#include "low.h"
#include "core/motion.h"

#define SHADES 16
static const uint8_t kDither[4][4] = { { 0, 8, 2, 10 }, { 12, 4, 14, 6 }, { 3, 11, 1, 9 }, { 15, 7, 13, 5 } }; // Bayer's: which pixels go first

#define BANKS 64            // px from one bank of fog to the next
#define BANK 3              // shades it's thicker there, and thinner between them
#define HAZE 7              // shades of it where it hides everything
#define HAZE_ROOM 20        // px each side of the lap that it spreads
#define DRIFT 9000          // ms a bank takes to come round
static const struct { uint8_t clear, gone; } kFog[] = { { 90, 200 }, { 65, 150 }, { 45, 105 } }; // px from the plane

#define CLOUD 20            // px each way from its middle that one takes, and the sway
#define PLANE_ROOM 21       // and the plane (face.c)
#define SWAY (3 * PX)
#define SWAYS 7000          // ms there and back
// Where they can be, between the lap's marks, and how large (percent); a negative one is the other way round.
static const struct { uint8_t x, y; int8_t size; } kSky[] = { { 229, 103, 100 }, { 91, 195, -100 }, { 31, 148, 85 }, { 208, 180, 100 }, { 45, 76, -95 },
                                                              { 229, 148, -80 }, { 47, 180, 100 }, { 159, 196, 80 }, { 215, 71, 75 }, { 30, 106, 80 } };
static const uint8_t kClouds[] = { 3, 5, 8 }; // how many of them
static const struct { int8_t x, y, r; } kPuffs[] = { { -10, 3, 5 }, { -3, -2, 8 }, { 6, 0, 7 }, { 12, 4, 4 } };

#define BEACON PT(63, 36)
#define TURN 2400           // ms from one flash to the next, green and white in turn, 24 to 30 a minute (AIM 2-1, airport beacons)
#define FLASH 1100

static int within(int32_t v, int32_t most) { return v < 0 ? 0 : v > most ? most : v; }

void low_fog(GContext *ctx, Pt plane, int step, int ms) {
  int px = plane.x / PX, py = plane.y / PX, clear = kFog[step - 1].clear, gone = kFog[step - 1].gone;
  int8_t bank[BANKS];
  for (int i = 0; i < BANKS; i++) bank[i] = BANK * sin_lookup(TRIG_MAX_ANGLE * i / BANKS) / TRIG_MAX_RATIO;
  Canvas cv = paint_begin(ctx);
  if (!cv.fb) return;
  for (int y = 0; y < PBL_DISPLAY_HEIGHT; y++) {
    GBitmapDataRowInfo row = gbitmap_get_data_row_info(cv.fb, y);
    for (int x = row.min_x; x <= row.max_x; x++) {
      int off = lap_off(x, y);
      if (off >= HAZE_ROOM) continue;
      int hides = within((lap_length(x - px, y - py) - clear) * SHADES / (gone - clear), SHADES), at = kDither[y & 3][x & 3];
      if (at >= hides) continue;
      int haze = (HAZE + bank[(x + y / 2 + BANKS * (ms % DRIFT) / DRIFT) % BANKS]) * hides * (HAZE_ROOM - off) / (SHADES * HAZE_ROOM);
      row.data[x] = at < haze ? GColorDarkGrayARGB8 : GColorBlackARGB8;
    }
  }
  paint_end(ctx, &cv);
}

void low_clouds(GContext *ctx, Pt plane, int step, int ms) {
  for (unsigned i = 0, n = 0; i < ARRAY_LENGTH(kSky) && n < kClouds[step - 1]; i++) {
    if (lap_length(kSky[i].x - plane.x / PX, kSky[i].y - plane.y / PX) < CLOUD + PLANE_ROOM) continue;
    n++;
    Pt c = { kSky[i].x * PX + (ms ? motion_wave(ms, SWAYS, i * DEG(77), SWAY) : 0), kSky[i].y * PX };
    for (int rim = 2; rim >= 0; rim -= 2) {
      for (unsigned p = 0; p < ARRAY_LENGTH(kPuffs); p++) {
        int32_t size = kSky[i].size * PX, large = abs(size);
        paint_disc(ctx, (Pt){ c.x + kPuffs[p].x * size / 100, c.y + kPuffs[p].y * large / 100 }, kPuffs[p].r * large / 100 + rim * PX, rim ? GColorLightGray : GColorDarkGray);
      }
    }
  }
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
  int turn = 0, flash = motion_nudge(motion_pass(ms, TURN, FLASH, &turn), 200, 100, 700, 4);
  GColor color = flash && turn % 2 ? GColorWhite : GColorGreen;
  low_glow(ctx, BEACON, 9 + flash, color);
  paint_disc(ctx, BEACON, 3 * PX, color);
}
