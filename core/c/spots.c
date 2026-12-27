#include "spots.h"
#include "data.h"
#include <stdlib.h>
#include <string.h>

#define TITLE_ROOM 80
#define MOMENT '\1' // before a pick that's a time (core/js/picks.js)

// "14:00", with its day if that isn't today.
static void moment(const State *st, time_t when, char *out, size_t size) {
  char clock[8], day[8] = "";
  struct tm at = *localtime(&when);
  text_clock(when, clock, sizeof(clock));
  if (at.tm_yday != st->t.tm_yday) text_day(&at, day, sizeof(day));
  snprintf(out, size, "%s%s%s", day, day[0] ? " " : "", clock);
}

static void event(const State *st, int room, char *out, size_t size) {
  Event e;
  char clock[16];
  if (!data_next_event(st->now, &e)) return;
  if (room < TITLE_ROOM) { // no room to say what
    text_clock(e.start, clock, sizeof(clock));
    snprintf(out, size, app_italian() ? "alle %s" : "at %s", clock);
    return;
  }
  moment(st, e.start, clock, sizeof(clock));
  snprintf(out, size, "%s %s", clock, e.title);
}

// The one of the wearer's picks that goes in this spot: OPTIONS has until when they stand, then a text for each spot.
static void pick(const State *st, Option spot, char *out, size_t size) {
  const char *d = data_text(SLOT_OPTIONS);
  if (!data_field(d, 1, out, size) || strtol(out, NULL, 10) <= st->now) out[0] = '\0';
  else if (data_field(d, 2 + spot - OPT_SPOT_1, out, size) && out[0] == MOMENT) moment(st, strtol(out + 1, NULL, 10), out, size);
}

void spots_text(const State *st, Option spot, Font f, int room, char *out, size_t size) {
  char utc[8], date[12];
  int what = app_option(spot);
  out[0] = '\0';
  strftime(utc, sizeof(utc), "%H:%MZ", gmtime(&st->now));
  text_date(&st->t, date, sizeof(date));
  switch (what) {
    case SPOT_DATE: snprintf(out, size, "%s", date); break;
    case SPOT_UTC: snprintf(out, size, "%s", utc); break;
    case SPOT_DATE_UTC:
      snprintf(out, size, "%s · %s", date, utc);
      if (text_width(out, f) > room) snprintf(out, size, "%s", date);
      break;
    case SPOT_EVENT: event(st, room, out, size); break;
    case SPOT_PICKS: pick(st, spot, out, size); break;
    default: break;
  }
  if (what == SPOT_EVENT || what == SPOT_PICKS) text_cut(out, size, f, room);
}

bool spots_draw(GContext *ctx, const State *st, Option spot, Font f, int x, int y, Align align, int room, GColor color) {
  char s[64], small[64];
  Font less = text_smaller(f);
  spots_text(st, spot, f, room, s, sizeof(s));
  spots_text(st, spot, less, room, small, sizeof(small));
  if (strcmp(s, small)) {
    f = less;
    snprintf(s, sizeof(s), "%s", small);
  }
  if (s[0]) text_draw(ctx, s, f, x, y, align, color);
  return s[0];
}
