#include "pictures.h"
#include <stdlib.h>
#include <string.h>

// The resource: a count, where each picture starts and the last ends (16 bits each), then the shapes. A shape is its kind,
// colour and how many numbers follow (a byte each, the kind's high bits saying which part it is), then those numbers,
// 16 bits, sixteenths of a px.
enum { BOX, POLYGON, OVAL, LINE };
#define KIND 0x03
#define PARTS 0x74
enum { HEAD = 0x04, FRONT = 0x08, TAIL = 0x10, EYE = 0x20, EAR = 0x40, PAW = 0x50 }; // an eye and an ear are of the head too
#define MAX_POINTS 24
#define SLIT 20       // hundredths an eye's open: any less and it's shut

static ResHandle s_pictures;
static uint16_t s_count;

void pictures_load(uint32_t resource) {
  s_pictures = resource_get_handle(resource);
  resource_load_byte_range(s_pictures, 0, (uint8_t *)&s_count, sizeof(s_count));
}

// What's true of a shape as it's drawn: its picture's head's middle, which it turns about, and for an ear where that's joined on.
typedef struct { int part; Pt head; int32_t base, lean; } Joint;

static Pt place(const Pose *p, const Joint *j, int32_t x, int32_t y) {
  if (j->part == EAR && y > j->base) {
    int32_t up = y - j->base;
    x += up * j->lean / 1000;
    y -= up * abs(j->lean) / 3000;
  }
  if (j->part == EYE) x += p->gaze;
  if (j->part == HEAD || j->part == EYE || j->part == EAR) {
    Pt turned = paint_turn((Pt){ x - j->head.x, j->head.y - y }, (Pt){ 0, 0 }, p->tilt);
    x = j->head.x + turned.x + p->nod.x;
    y = j->head.y - turned.y + p->nod.y;
  }
  y += y * p->breath / 1000;
  return (Pt){ p->at.x + (p->flip ? -x : x) * p->size / 100, p->at.y - y * p->size / 100 };
}

// A tail's points, each stretch of it turned a little more than the one before, a wave running down it.
static void bend(const Pose *p, const int16_t *n, int points, Pt *out) {
  out[0] = (Pt){ n[0], n[1] };
  for (int i = 1; i < points; i++) {
    int32_t angle = (int64_t)p->tail * i / (points - 1) * sin_lookup(p->wave - DEG(110) * i / points) / TRIG_MAX_RATIO;
    out[i] = paint_turn((Pt){ n[2 * i] - n[2 * i - 2], n[2 * i + 1] - n[2 * i - 1] }, out[i - 1], angle);
  }
}

static void shape(GContext *ctx, const Pose *p, Joint *j, int kind, GColor color, const int16_t *n, int count) {
  Pt pts[MAX_POINTS], last;
  int size = p->size, open = 100 - p->shut;
  switch (kind) {
    case BOX:
      pts[0] = place(p, j, n[0], n[1]);
      pts[1] = place(p, j, n[2], n[1]);
      pts[2] = place(p, j, n[2], n[3]);
      pts[3] = place(p, j, n[0], n[3]);
      paint_fill(ctx, pts, 4, color);
      break;
    case POLYGON:
      j->base = n[1];
      for (int i = 1; i < count / 2; i++) j->base = n[2 * i + 1] < j->base ? n[2 * i + 1] : j->base;
      for (int i = 0; i < count / 2; i++) pts[i] = place(p, j, n[2 * i], n[2 * i + 1]);
      paint_fill(ctx, pts, count / 2, color);
      break;
    case OVAL:
      if (j->part == EYE && open < SLIT) break;
      paint_oval(ctx, place(p, j, n[0], n[1]), n[2] * size / 100, n[3] * size / 100 * (j->part == EYE ? open : 100) / 100,
                 (p->flip ? -1 : 1) * (DEG(n[4] / PX) + (j->part ? p->tilt : 0)), color);
      break;
    case LINE: // its width, then its points, with round ends and corners
      if (j->part == TAIL) bend(p, n + 1, count / 2, pts);
      for (int i = 0; i < count / 2; i++) {
        Pt a = j->part == TAIL ? pts[i] : (Pt){ n[1 + 2 * i], n[2 + 2 * i] };
        if (j->part == PAW) a = (Pt){ n[1] + (a.x - n[1]) * p->paw / 100, n[2] + (a.y - n[2]) * p->paw / 100 }; // out from its shoulder
        a = place(p, j, a.x, a.y);
        paint_disc(ctx, a, n[0] * size / 200, color);
        if (i) paint_line(ctx, last, a, n[0] * size / 100, color);
        last = a;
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
  Joint joint = { 0 };
  bool headed = false;
  int ears = 0;
  for (int i = 0; i + 3 <= at[1] - at[0]; ) {
    int kind = data[i], count = data[i + 2];
    int16_t numbers[2 * MAX_POINTS + 1];
    memcpy(numbers, &data[i + 3], count * 2);
    bool front = kind & FRONT;
    joint.part = kind & PARTS;
    if (joint.part == HEAD && !headed) {
      joint.head = (Pt){ numbers[0], numbers[1] };
      headed = true;
    }
    if (joint.part == EAR) joint.lean = pose->ears[ears++ % 2];
    if ((part == PART_ALL || (part == PART_FRONT) == front) && (joint.part != PAW || pose->paw)) {
      shape(ctx, pose, &joint, kind & KIND, (GColor){ .argb = data[i + 1] }, numbers, count);
    }
    i += 3 + count * 2;
  }
  free(data);
}
