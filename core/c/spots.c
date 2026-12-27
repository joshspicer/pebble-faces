#include "spots.h"
#include "data.h"

#define TITLE_ROOM 80

static void event(const State *st, int room, char *out, size_t size) {
  Event e;
  char clock[8], day[8] = "";
  if (!data_next_event(st->now, &e)) return;
  struct tm at = *localtime(&e.start);
  text_clock(e.start, clock, sizeof(clock));
  if (room < TITLE_ROOM) { // no room to say what
    snprintf(out, size, app_italian() ? "alle %s" : "at %s", clock);
    return;
  }
  if (at.tm_yday != st->t.tm_yday) text_day(&at, day, sizeof(day));
  snprintf(out, size, "%s%s%s %s", day, day[0] ? " " : "", clock, e.title);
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
    default: break;
  }
  if (what == SPOT_EVENT) text_cut(out, size, f, room);
}

static Font smaller(Font f) {
  switch (f) {
    case F_GOTHIC_18: return F_GOTHIC_14;
    case F_GOTHIC_18B: return F_GOTHIC_14B;
    case F_GOTHIC_24: return F_GOTHIC_18;
    case F_GOTHIC_24B: return F_GOTHIC_18B;
    default: return f;
  }
}

bool spots_draw(GContext *ctx, const State *st, Option spot, Font f, int x, int y, Align align, int room, GColor color) {
  char s[64], small[64];
  Font less = smaller(f);
  spots_text(st, spot, f, room, s, sizeof(s));
  spots_text(st, spot, less, room, small, sizeof(small));
  if (strcmp(s, small)) {
    f = less;
    snprintf(s, sizeof(s), "%s", small);
  }
  if (s[0]) text_draw(ctx, s, f, x, y, align, color);
  return s[0];
}
