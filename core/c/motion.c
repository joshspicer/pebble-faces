#include "motion.h"

#define SWELL 400 // ms

int32_t motion_left(int ms) {
  int32_t left = ms > 0 && ms < MOVE_FOR ? MOVE_FOR - ms : 0;
  return left * left / MOVE_FOR;
}

int motion_pass(int ms, int every, int lasts, int *times) {
  if (ms <= 0) return 0;
  if (times) *times = ms / every;
  return ms % every < lasts ? ms % every * 1000 / lasts : 0;
}

int32_t motion_wave(int ms, int period, int32_t lag, int32_t most) {
  int32_t swell = ms < SWELL ? ms : SWELL, angle = (int64_t)TRIG_MAX_ANGLE * (ms % period) / period - lag;
  return (int64_t)most * swell * sin_lookup(angle) / SWELL / TRIG_MAX_RATIO;
}

int32_t motion_nudge(int ms, int in, int hold, int out, int32_t most) {
  if (ms <= 0 || ms >= in + hold + out) return 0;
  if (ms > in && ms < in + hold) return most;
  int half = ms <= in ? ms * 500 / in : 500 + (ms - in - hold) * 500 / out; // thousandths of a turn
  return (int64_t)most * (TRIG_MAX_RATIO - cos_lookup(TRIG_MAX_ANGLE * half / 1000)) / (2 * TRIG_MAX_RATIO);
}
