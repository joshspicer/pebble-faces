#pragma once
#include "paint.h"

// Pictures as data: a resource packed by tools/scenes.py from faces/<face>/props.txt, each a list of shapes, so new ones
// need no code. A picture's own point (0, 0) is the middle of its foot, y up.
typedef struct {
  Pt at;                    // where its foot goes
  int size;                 // hundredths
  bool flip;                // facing the other way
  // How it's moved from how it was drawn, all 0 at rest. Only what props.txt says is a tail, a head, an ear, an eye or a paw moves so.
  int breath;               // how much taller, thousandths
  int32_t tail, wave;       // its tail's bend, an angle at the tip and less towards the root, and where in its wave that is
  int32_t tilt;             // its head's, an angle
  Pt nod;                   // how far its head has moved, units
  int32_t gaze;             // how much further its eyes have, units across
  int32_t ears[2];          // how far the tips are to the side, thousandths of an ear's height
  int shut;                 // its eyes, hundredths
  int paw;                  // how high a raised one is, hundredths; 0 for none
} Pose;
typedef enum { PART_ALL, PART_BACK, PART_FRONT } Part; // a picture may have a front, for something to be in it

void pictures_load(uint32_t resource);
void pictures_draw(GContext *ctx, int picture, Part part, const Pose *pose);
