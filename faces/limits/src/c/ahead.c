#include "ahead.h"
#include "core/data.h"
#include <stdlib.h>

#define HOUR 3600
#define LOOK (6 * HOUR)
#define FORECAST_FOR (7 * HOUR) // a new forecast comes every six hours (FAA AIM 7-1-29); a while to reach the watch
#define PER_HOUR (2 * COLUMNS)  // characters

static const char *line(int n) {
  const char *s = data_text(SLOT_DATA);
  while (n-- > 0 && s) {
    s = strchr(s, '\n');
    if (s) s++;
  }
  return s ? s : "";
}

static int32_t number(const char *s, int field, int32_t none) {
  char v[12];
  return data_field(s, field, v, sizeof(v)) ? strtol(v, NULL, 10) : none;
}

void ahead_limits(int limits[COLUMNS]) {
  for (int i = 0; i < COLUMNS; i++) limits[i] = number(line(0), i, 0);
}

Ahead ahead_forecast(time_t now, const int limits[COLUMNS]) {
  Ahead out = { .worst = { UNKNOWN, UNKNOWN, UNKNOWN } };
  const char *s = line(1), *hours = s;
  time_t issued = number(s, 0, 0), start = number(s, 1, 0), lesson = number(s, 2, 0), lesson_end = number(s, 3, 0);
  if (!start || now - issued >= FORECAST_FOR) return out;
  time_t end = now + LOOK;
  if (lesson > now && lesson <= end && lesson_end > lesson) end = lesson_end;
  for (int tabs = 0; tabs < 4 && hours; tabs++) {
    hours = strchr(hours, '\t');
    if (hours) hours++;
  }
  for (time_t at = start; hours && hours[0] && hours[0] != '\n' && at < end; at += HOUR, hours += PER_HOUR) {
    if (at + HOUR <= now) continue;
    for (int i = 0; i < COLUMNS; i++) {
      const char *two = hours + 2 * i;
      if (two[0] == '-') continue;
      int value = (two[0] - '0') * 10 + two[1] - '0';
      if (value > out.worst[i]) out.worst[i] = value;
      if (limits[i] && value > limits[i] && !out.from[i]) out.from[i] = at;
    }
  }
  return out;
}

bool ahead_near(time_t now, Near *out) {
  const char *s = line(2);
  time_t at = number(s, 0, 0);
  if (!at || now - at >= REPORT_FOR) return false;
  for (int i = 0; i < COLUMNS; i++) {
    out->worst[i] = number(s, 1 + 2 * i, UNKNOWN);
    data_field(s, 2 + 2 * i, out->airport[i], sizeof(out->airport[i]));
  }
  return true;
}
