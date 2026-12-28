#include "life.h"
#include "core/app.h"
#include "core/motion.h"

#define EVERY 3400     // ms from one small thing to the next
#define FIRST 500      // ms to the first, as the light may not be on for long
#define NARROW 74      // hundredths its eyes shut when it's content, so two slits are left
#define LATE 900       // ms any may wait
#define SLOWLY 150     // ms a frame can last while it's only breathing and its tail hardly sways: that's under a pixel
#define FLICK 260      // ms an ear takes, there and back, and it does it twice

typedef enum { BLINK, SLOW_BLINK, EAR, OTHER_EAR, TILT, LOOK, WASH, SWISH, SIGH, NESTLE } Deed;
static const uint16_t kLasts[] = { [BLINK] = 690, [SLOW_BLINK] = 1290, [EAR] = 580, [OTHER_EAR] = 580, [TILT] = 1800, [LOOK] = 1700, [WASH] = 2300, [SWISH] = 1900, [SIGH] = 2450, [NESTLE] = 1700 }; // ms

typedef struct {
  int breath, breathing;    // Pose.breath at its fullest, and ms from one to the next
  int tail, swaying;        // degrees, and ms there and back
  uint8_t count, deeds[7];  // what it does: a prime number of them, so any step through them comes to all
} Habits;

static const Habits kHabits[POSES] = {
  [SIT] = { 16, 2600, 13, 2800, 7, { SLOW_BLINK, EAR, TILT, WASH, OTHER_EAR, LOOK, SWISH } },
  [LOAF] = { 34, 3000, 5, 3600, 5, { SLOW_BLINK, EAR, LOOK, OTHER_EAR, BLINK } },
  [SLEEP] = { 60, 3900, 0, 1000, 3, { EAR, SIGH, NESTLE } },
};

static int flicked(int ms, int most) { return motion_nudge(ms, FLICK / 3, 0, FLICK * 2 / 3, most) + motion_nudge(ms - FLICK - 60, FLICK / 3, 0, FLICK * 2 / 3, most * 2 / 3); }

static void act(Pose *cat, Deed deed, int ms) {
  switch (deed) {
    case BLINK: cat->shut = motion_nudge(ms, 90, 60, 120, 100) + motion_nudge(ms - 420, 90, 60, 120, 100); break;
    case SLOW_BLINK: cat->shut = motion_nudge(ms, 420, 350, 520, NARROW); break;
    case EAR: cat->ears[0] = flicked(ms, -430); break;
    case OTHER_EAR: cat->ears[1] = flicked(ms, 430); break;
    case TILT: cat->tilt = motion_nudge(ms, 380, 1000, 420, DEG(13)); break;
    case LOOK: // the eyes go first
      cat->gaze = motion_nudge(ms, 220, 1100, 300, -PX * 3);
      cat->nod.x = motion_nudge(ms - 100, 320, 900, 380, -PX * 2);
      break;
    case WASH: { // the paw up, three licks, and down
      int lick = ms > 400 && ms < 1900 ? (TRIG_MAX_RATIO - cos_lookup(TRIG_MAX_ANGLE * ((ms - 400) % 500) / 500)) * 100 / (2 * TRIG_MAX_RATIO) : 0;
      cat->paw = motion_nudge(ms, 400, 1500, 400, 100 - lick * 14 / 100);
      cat->tilt = motion_nudge(ms, 400, 1500, 400, -DEG(9));
      cat->nod.y = motion_nudge(ms, 400, 1500, 400, -PX) - lick * PX * 3 / 200;
      cat->shut = motion_nudge(ms, 400, 1500, 400, NARROW);
      break;
    }
    case SWISH: cat->tail += motion_nudge(ms, 500, 700, 700, DEG(16)); break;
    case SIGH: cat->breath += motion_nudge(ms, 900, 250, 1300, 60); break;
    case NESTLE:
      cat->nod = (Pt){ motion_nudge(ms, 500, 500, 700, PX * 3 / 2), motion_nudge(ms, 500, 500, 700, -PX) };
      cat->tilt = motion_nudge(ms, 500, 500, 700, DEG(5));
      break;
  }
}

void life(Pose *cat, CatPose pose, int ms, uint32_t mood) {
  if (!ms || pose >= POSES) return;
  const Habits *h = &kHabits[pose];
  mood = mood * 2654435761u >> 8;
  cat->breath = motion_wave(ms, h->breathing, 0, h->breath);
  cat->tail = DEG(h->tail) * (int)motion_nudge(ms, 700, 1 << 30, 1, 100) / 100;
  cat->wave = TRIG_MAX_ANGLE * (ms % h->swaying) / h->swaying;
  if (ms < FIRST) return;
  // One at a time, each after another than the last.
  uint32_t turn = (ms - FIRST) / EVERY, late = turn ? (mood + turn * 7919) * 2654435761u % LATE : 0;
  Deed deed = h->deeds[(mood + turn * (1 + mood / h->count % (h->count - 1))) % h->count];
  int at = (int)((ms - FIRST) % EVERY) - (int)late;
  act(cat, deed, at);
  if (pose != SIT && at < 0) app_rest(-at < SLOWLY ? -at : SLOWLY);
  if (pose != SIT && at >= kLasts[deed]) app_rest(SLOWLY);
}
