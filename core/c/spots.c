#include "spots.h"
#include "clock.h"
#include "data.h"
#include <stdlib.h>
#include <string.h>

#define TITLE_ROOM 80
#define FORMAT '\2' // and before one that's a clock's format
#define UNCUT 1000
#define MOMENT '\1' // before a pick that's a time, and what it's of may follow (core/js/picks.js)

// What follows the digits of OPTIONS, a field each (core/js/picks.js tail): until when the picks stand, one for each spot; for those that pick
// for themselves, what each shows otherwise (a Spot each) and how many hours before it an event is near, then after a comma the same for one
// set to the next event, unless it shows that however far; until when the cards due stand, those, and the format (clock.h) of the date and UTC.
enum { PICKS_UNTIL = 1, PICKS, OTHERWISE = 4, CARDS_UNTIL, CARDS, DATED };
enum { NEAR_HOURS = 2 }; // where in OTHERWISE
#define SPOT_CARDS (SPOT_AUTO + 1) // what one that picks for itself may show besides

static bool field(int f, char *out, size_t size) { return data_field(data_text(SLOT_OPTIONS), f, out, size); }

// One that stands until the time in another field; "" once that's over.
static void standing(const State *st, int until, int f, char *out, size_t size) {
  char end[12];
  if (!field(until, end, sizeof(end)) || strtol(end, NULL, 10) <= st->now || !field(f, out, size)) out[0] = '\0';
}

// "14:00", with its day if that isn't today.
static void moment(const State *st, time_t when, char *out, size_t size) {
  char clock[8], day[8] = "";
  struct tm at = *localtime(&when);
  text_clock(when, clock, sizeof(clock));
  if (at.tm_yday != st->t.tm_yday) text_day(&at, day, sizeof(day));
  snprintf(out, size, "%s%s%s", day, day[0] ? " " : "", clock);
}

static void event(const State *st, time_t start, const char *title, int room, char *out, size_t size) {
  char clock[16];
  if (room < TITLE_ROOM) { // no room to say what
    text_clock(start, clock, sizeof(clock));
    snprintf(out, size, app_italian() ? "alle %s" : "at %s", clock);
    return;
  }
  moment(st, start, clock, sizeof(clock));
  snprintf(out, size, "%s%s%s", clock, title[0] ? " " : "", title);
}

// The one of the wearer's picks that goes in this spot.
static void pick(const State *st, Option spot, char *out, size_t size) { standing(st, PICKS_UNTIL, PICKS + spot - OPT_SPOT_1, out, size); }

// Whether that's the next event, the same thing as SPOT_EVENT then, or one the style shows.
static bool picks_event(const State *st, Option spot) {
  char s[80];
  Event e;
  pick(st, spot, s, sizeof(s));
  if (s[0] != MOMENT) return false;
  time_t at = strtol(s + 1, NULL, 10);
  return (data_next_event(st->now, &e) && e.start == at) || (st->events_shown && data_last_event(st->now, &e) && e.start == at);
}

static bool picks_clock(const State *st, Option spot) {
  char s[80];
  pick(st, spot, s, sizeof(s));
  return s[0] == FORMAT;
}

static void say_pick(const State *st, Option spot, int room, char *out, size_t size) {
  char s[80], *title;
  pick(st, spot, s, sizeof(s));
  if (s[0] == MOMENT) {
    time_t at = strtol(s + 1, &title, 10);
    if (*title == ' ') title++;
    if (title[0]) event(st, at, title, room, out, size);
    else moment(st, at, out, size);
  } else if (s[0] == FORMAT) clock_say(s + 1, st->now, out, size); // with no room for it
  else snprintf(out, size, "%s", s);
}

// The date and UTC, as much of them as isn't in `taken` already: a bit each.
enum { THE_DATE = 1, THE_UTC = 2 };
static int parts(int what) { return what == SPOT_DATE ? THE_DATE : what == SPOT_UTC ? THE_UTC : what == SPOT_DATE_UTC ? THE_DATE | THE_UTC : 0; }

static bool near(const State *st, int hours) {
  Event e;
  return data_next_event(st->now, &e) && e.start - st->now <= hours * 3600;
}

// Whether that's so for a spot set to the next event.
static bool in_reach(const State *st) {
  char s[80], *hours = field(OTHERWISE, s, sizeof(s)) ? strchr(s, ',') : NULL;
  return !hours || near(st, atoi(hours + 1));
}

// What one that picks for itself shows, beside one that shows `taken`: an event that's near, cards if any are due, what the wearer
// chose for otherwise, and if that's there already what's left of the date and UTC, or the next event however far.
static int choose(const State *st, Option spot, int taken) {
  char s[80] = "";
  bool have = field(OTHERWISE, s, sizeof(s)) && strlen(s) > NEAR_HOURS, free = taken != SPOT_EVENT && !st->events_shown;
  int otherwise = have ? s[spot - OPT_SPOT_1] - '0' : SPOT_DATE_UTC;
  if (free && near(st, have ? atoi(s + NEAR_HOURS) : 0)) return SPOT_EVENT;
  standing(st, CARDS_UNTIL, CARDS, s, sizeof(s));
  if (s[0] && taken != SPOT_CARDS) return SPOT_CARDS;
  if (otherwise == SPOT_PICKS) {
    pick(st, spot, s, sizeof(s));
    if (s[0] && (free || !picks_event(st, spot)) && !(parts(taken) && picks_clock(st, spot))) return SPOT_PICKS;
    otherwise = SPOT_DATE_UTC;
  }
  if (otherwise == SPOT_NOTHING) return SPOT_NOTHING;
  int left = parts(otherwise) & ~parts(taken);
  return left == THE_DATE ? SPOT_DATE : left == THE_UTC ? SPOT_UTC : left ? SPOT_DATE_UTC : free && near(st, 24) ? SPOT_EVENT : SPOT_NOTHING;
}

// What a spot shows now. When both pick for themselves, the one the face has for events goes first.
static int showing(const State *st, Option spot) {
  int what = app_option(spot);
  Option other = spot == OPT_SPOT_1 ? OPT_SPOT_2 : OPT_SPOT_1;
  if (what == SPOT_EVENT && (st->events_shown || !in_reach(st))) return SPOT_NOTHING;
  if (what != SPOT_AUTO) return what;
  int beside = st->one_spot ? SPOT_NOTHING : app_option(other);
  if (beside == SPOT_AUTO) beside = app_default(spot) == SPOT_EVENT ? SPOT_NOTHING : choose(st, other, SPOT_NOTHING);
  if (beside == SPOT_PICKS && picks_event(st, other)) beside = SPOT_EVENT;
  if (beside == SPOT_PICKS && picks_clock(st, other)) beside = SPOT_DATE_UTC;
  return choose(st, spot, beside);
}

// The format of what it shows, if the wearer's plugin has one for it.
static bool format(const State *st, Option spot, int what, char *out, size_t size) {
  if (what == SPOT_DATE_UTC) return app_option(spot) == SPOT_AUTO && field(DATED, out, size) && out[0];
  if (what != SPOT_PICKS || !picks_clock(st, spot)) return false;
  pick(st, spot, out, size);
  memmove(out, out + 1, strlen(out)); // without the FORMAT
  return true;
}

// One that has shorter ways to say it, the longest first; false when there's no such one.
static bool form(const State *st, Option spot, int what, int n, char *out, size_t size) {
  char own[80];
  if (format(st, spot, what, own, sizeof(own))) {
    if (!n) clock_say(own, st->now, out, size);
    if (!n || !strstr(own, "%d") || !strstr(own, "%H")) return !n;
    what = SPOT_DATE_UTC;
    n++;
  }
  if (what == SPOT_DATE_UTC) {
    static const char *const kForms[] = { "%s · %s", "%s %s", "%s · %s", "%s %s" }; // the last two without the day of the week
    char utc[8], date[12];
    if (n >= (int)ARRAY_LENGTH(kForms)) return false;
    strftime(utc, sizeof(utc), "%H:%MZ", gmtime(&st->now));
    if (n < 2) text_date(&st->t, date, sizeof(date));
    else snprintf(date, sizeof(date), "%d", st->t.tm_mday);
    snprintf(out, size, kForms[n], date, utc);
    return true;
  }
  if (what != SPOT_CARDS || n > 1) return false;
  char due[8];
  standing(st, CARDS_UNTIL, CARDS, due, sizeof(due));
  bool one = !strcmp(due, "1");
  if (app_italian()) snprintf(out, size, "%s %s", due, one ? "carta" : "carte");
  else snprintf(out, size, "%s %sdue", due, n ? "" : one ? "card " : "cards ");
  return true;
}

// The longest of those that fits, smaller if that's what it takes, before a shorter one.
static bool fit(const State *st, Option spot, int what, Font *f, int room, char *out, size_t size) {
  for (int n = 0; form(st, spot, what, n, out, size); n++) {
    for (Font g = *f, last = F_COUNT; g != last; last = g, g = text_smaller(g)) {
      if (text_width(out, g) > room) continue;
      *f = g;
      return true;
    }
  }
  return false;
}

static void say(const State *st, Option spot, int what, Font f, int room, char *out, size_t size) {
  Event e;
  out[0] = '\0';
  switch (what) {
    case SPOT_DATE: text_date(&st->t, out, size); break;
    case SPOT_UTC: strftime(out, size, "%H:%MZ", gmtime(&st->now)); break;
    case SPOT_DATE_UTC: text_date(&st->t, out, size); break; // with no room for both (fit)
    case SPOT_EVENT: if (data_next_event(st->now, &e)) event(st, e.start, e.title, room, out, size); break;
    case SPOT_PICKS: say_pick(st, spot, room, out, size); break;
    default: break;
  }
  text_cut(out, size, f, room);
}

Font spots_text(const State *st, Option spot, Font f, int room, char *out, size_t size) {
  int what = showing(st, spot);
  char small[64];
  Font less = text_smaller(f);
  if (fit(st, spot, what, &f, room, out, size)) return f;
  say(st, spot, what, f, room, out, size);
  say(st, spot, what, less, room, small, sizeof(small));
  if (!strcmp(out, small)) return f;
  snprintf(out, size, "%s", small);
  return less;
}

bool spots_draw(GContext *ctx, const State *st, Option spot, Font f, int x, int y, Align align, int room, GColor color) {
  char s[64];
  f = spots_text(st, spot, f, room, s, sizeof(s));
  if (s[0]) text_draw(ctx, s, f, x, y, align, color);
  return s[0];
}

// Breaks s at the space that leaves the longer half shortest. False if a half is still wider than `room`: the second is cut then.
static bool halve(const char *s, Font f, int room, SpotLines *out) {
  int best = 0, least = 0;
  char half[64];
  for (int i = 1; s[i]; i++) {
    if (s[i] != ' ') continue;
    snprintf(half, sizeof(half), "%.*s", i, s);
    int a = text_width(half, f), b = text_width(s + i + 1, f), longer = a > b ? a : b;
    if (a <= room && (!best || longer < least)) best = i, least = longer;
  }
  snprintf(out->line[0], sizeof(out->line[0]), "%.*s", best ? best : (int)strlen(s), s);
  snprintf(out->line[1], sizeof(out->line[1]), "%s", best ? s + best + 1 : "");
  out->count = best ? 2 : 1;
  out->font = f;
  if (best && least <= room) return true;
  text_cut(out->line[best ? 1 : 0], sizeof(out->line[0]), f, room);
  return false;
}

SpotLines spots_lines(const State *st, Option spot, Font f, int room) {
  SpotLines out = { .font = f };
  char s[64];
  int what = showing(st, spot);
  if (!form(st, spot, what, 0, s, sizeof(s))) say(st, spot, what, f, UNCUT, s, sizeof(s));
  if (text_width(s, f) > room) {
    if (!halve(s, f, room, &out)) halve(s, text_smaller(f), room, &out);
  } else if (s[0]) {
    out.count = 1;
    snprintf(out.line[0], sizeof(out.line[0]), "%s", s);
  }
  return out;
}

// The event a spot shows, or the wearer's pick that's one: when it is and what it's called.
static bool the_event(const State *st, Option spot, char *time, size_t size, char *title, size_t room) {
  char s[80], *of;
  int what = showing(st, spot);
  Event e;
  if (what == SPOT_EVENT && data_next_event(st->now, &e)) snprintf(title, room, "%s", e.title);
  else if (what == SPOT_PICKS) {
    pick(st, spot, s, sizeof(s));
    if (s[0] != MOMENT) return false;
    e.start = strtol(s + 1, &of, 10);
    if (!of[0] && !picks_event(st, spot)) return false; // a time of something else
    snprintf(title, room, "%s", of + (of[0] == ' '));
  } else return false;
  moment(st, e.start, time, size);
  return true;
}

static int space(Font f) { return text_width("a a", f) - 2 * text_width("a", f); }

// As wide as spots_line draws it.
static int line_width(const SpotLines *l, int i) {
  char time[16];
  const char *rest = l->line[i];
  if (i || !l->time) return text_width(rest, l->font);
  snprintf(time, sizeof(time), "%.*s", l->time, rest);
  rest += l->time;
  return text_width(time, text_bold(l->font)) + (rest[0] ? space(l->font) + text_width(rest + 1, l->font) : 0);
}

// Breaks it at the space that leaves the longer line shortest, after a word or more; only before the first if that doesn't fit. False if it had to be cut.
static bool event_lines(SpotLines *out, const char *time, const char *title, Font f, int room, int below) {
  *out = (SpotLines){ .count = 1, .font = f, .time = strlen(time) };
  snprintf(out->line[0], sizeof(out->line[0]), "%s%s%s", time, title[0] ? " " : "", title);
  if (!title[0] || line_width(out, 0) <= room) return true;
  int taken = 0, least = 0; // of the title, by the first line
  for (int i = 1; title[i]; i++) {
    if (title[i] != ' ') continue;
    snprintf(out->line[0], sizeof(out->line[0]), "%s %.*s", time, i, title);
    int first = line_width(out, 0), rest = text_width(title + i + 1, f), longer = first > rest ? first : rest;
    if (first > room) break;
    if (!taken || longer < least || least > below) taken = i, least = longer;
  }
  snprintf(out->line[0], sizeof(out->line[0]), "%s%s%.*s", time, taken ? " " : "", taken, title);
  snprintf(out->line[1], sizeof(out->line[1]), "%s", title + taken + (taken > 0));
  out->count = 2;
  bool whole = text_width(out->line[1], f) <= below;
  text_cut(out->line[1], sizeof(out->line[1]), f, below);
  return whole;
}

SpotLines spots_event(const State *st, Option spot, Font f, int room, int below) {
  char time[16], title[64];
  SpotLines out = { .count = 0 }, small;
  Font less = text_smaller(f);
  if (!the_event(st, spot, time, sizeof(time), title, sizeof(title))) return out;
  if (!event_lines(&out, time, title, f, room, below) && less >= F_GOTHIC_18 && event_lines(&small, time, title, less, room, below)) return small; // any less is too small
  return out;
}

void spots_line(GContext *ctx, const SpotLines *l, int i, int x, int y, GColor color, GColor time) {
  const char *rest = l->line[i];
  x -= line_width(l, i) / 2;
  if (!i && l->time) {
    char s[16];
    snprintf(s, sizeof(s), "%.*s", l->time, rest);
    text_draw(ctx, s, text_bold(l->font), x, y, LEFT, time);
    x += text_width(s, text_bold(l->font)) + space(l->font);
    rest += l->time;
    if (rest[0]) rest++;
  }
  if (rest[0]) text_draw(ctx, rest, l->font, x, y, LEFT, color);
}
