#include "pictures.h"
#include <stdlib.h>
#include <string.h>

// The resource: a count, where each picture starts and the last ends (16 bits each), then the shapes. A shape is its kind,
// colour and how many numbers follow (a byte each, the kind's high bits saying which part it is), then those numbers,
// 16 bits, sixteenths of a px.
enum { BOX, POLYGON, OVAL, LINE };
#define KIND 0x07
#define FRONT 0x08
#define TAIL 0x10
#define EYE 0x20
#define MAX_POINTS 24

static ResHandle s_pictures;
static uint16_t s_count;

void pictures_load(uint32_t resource) {
  s_pictures = resource_get_handle(resource);
  resource_load_byte_range(s_pictures, 0, (uint8_t *)&s_count, sizeof(s_count));
}

static Pt place(const Pose *p, int32_t x, int32_t y, bool tail) {
  if (tail) x += p->swing * y / (30 * PX); // more, the further up it
  return (Pt){ p->at.x + (p->flip ? -x : x) * p->size / 100, p->at.y - y * p->size / 100 };
}

static void shape(GContext *ctx, const Pose *p, int kind, GColor color, const int16_t *n, int count) {
  bool tail = kind & TAIL;
  Pt pts[MAX_POINTS];
  switch (kind & KIND) {
    case BOX:
      pts[0] = place(p, n[0], n[1], tail);
      pts[1] = place(p, n[2], n[1], tail);
      pts[2] = place(p, n[2], n[3], tail);
      pts[3] = place(p, n[0], n[3], tail);
      paint_fill(ctx, pts, 4, color);
      break;
    case POLYGON:
      for (int i = 0; i < count / 2; i++) pts[i] = place(p, n[2 * i], n[2 * i + 1], tail);
      paint_fill(ctx, pts, count / 2, color);
      break;
    case OVAL:
      paint_oval(ctx, place(p, n[0], n[1], tail), n[2] * p->size / 100, n[3] * p->size / 100, DEG(p->flip ? -n[4] / PX : n[4] / PX), color);
      break;
    case LINE: // its width, then its points, with round ends and corners
      for (int i = 0; i < count / 2; i++) {
        Pt a = place(p, n[1 + 2 * i], n[2 + 2 * i], tail);
        paint_disc(ctx, a, n[0] * p->size / 200, color);
        if (i) paint_line(ctx, pts[0], a, n[0] * p->size / 100, color);
        pts[0] = a;
      }
      break;
  }
}

void pictures_draw(GContext *ctx, int picture, Part part, const Pose *pose) {
  uint16_t at[2];
  if (picture < 0 || picture >= s_count) return;
  resource_load_byte_range(s_pictures, 2 + 2 * picture, (uint8_t *)at, sizeof(at));
  uint8_t *data = malloc(at[1] - at[0]);
  if (!data) return;
  resource_load_byte_range(s_pictures, at[0], data, at[1] - at[0]);
  for (int i = 0; i + 3 <= at[1] - at[0]; ) {
    int kind = data[i], count = data[i + 2];
    int16_t numbers[2 * MAX_POINTS + 1];
    memcpy(numbers, &data[i + 3], count * 2);
    bool front = kind & FRONT;
    if ((part == PART_ALL || (part == PART_FRONT) == front) && !(pose->blink && kind & EYE)) {
      shape(ctx, pose, kind, (GColor){ .argb = data[i + 1] }, numbers, count);
    }
    i += 3 + count * 2;
  }
  free(data);
}
