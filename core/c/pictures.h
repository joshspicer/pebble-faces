#pragma once
#include "paint.h"

// Pictures as data: a resource packed by tools/scenes.py from faces/<face>/props.txt, each a list of shapes, so new ones
// need no code. A picture's own point (0, 0) is the middle of its foot, y up.
typedef struct {
  Pt at;                    // where its foot goes
  int size;                 // hundredths
  bool flip;                // facing the other way
  int swing;                // how far its tail is swung, units; 0 at rest
  bool blink;               // its eyes are shut
} Pose;
typedef enum { PART_ALL, PART_BACK, PART_FRONT } Part; // a picture may have a front, for something to be in it

void pictures_load(uint32_t resource);
void pictures_draw(GContext *ctx, int picture, Part part, const Pose *pose);
