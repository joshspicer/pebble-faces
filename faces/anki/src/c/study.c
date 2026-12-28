#include "study.h"
#include "core/data.h"
#include "core/large.h"
#include "core/text.h"
#include <stdlib.h>

#define DAY (24 * 3600)
#define NEW_DAY (4 * 3600)  // o'clock, as Anki comes set

typedef enum { WHEN, REVIEWED, LEVELS, PROBLEM } Field;

// Which of Anki's days a time is in, counted from any one.
static int day(time_t t) {
  struct tm local = *localtime(&t);
  return (t + local.tm_gmtoff - NEW_DAY) / DAY;
}

static int number(const char *line, int field) {
  char s[16];
  return data_field(line, field, s, sizeof(s)) ? atoi(s) : 0;
}

const Study *study(time_t now) {
  static Study s;
  const char *line = data_text(SLOT_DATA);
  s = (Study){ .at = number(line, WHEN), .today = number(line, REVIEWED) };
  data_field(line, PROBLEM, s.problem, sizeof(s.problem));
  s.known = s.at > 0;
  s.old = s.known && day(now) > day(s.at);
  while (s.count < DECKS && (line = strchr(line, '\n')) && *++line) {
    s.decks[s.count].due = number(line, 0);
    data_field(line, 1, s.decks[s.count].name, sizeof(s.decks[0].name));
    s.due += s.decks[s.count++].due;
  }
  return &s;
}

int study_level(const Study *s, time_t now, int ago) {
  char levels[DAYS + 1];
  int i = DAYS - 1 - ago + day(now) - day(s->at);
  if (!data_field(data_text(SLOT_DATA), LEVELS, levels, sizeof(levels)) || i < 0 || i >= (int)strlen(levels)) return -1;
  return levels[i] - '0';
}

GColor study_color(int deck) {
  const GColor kColors[DECKS] = { GColorWhite, GColorRajah, GColorCyan, GColorBrightGreen, GColorRichBrilliantLavender };
  return kColors[deck >= 0 && deck < DECKS ? deck : DECKS - 1];
}

void study_due(const Study *s, char *out, size_t size) {
  char date[12];
  struct tm t = *localtime(&s->at);
  text_date(&t, date, sizeof(date));
  if (s->old) snprintf(out, size, "%d on %s", s->due, date);
  else if (s->due) snprintf(out, size, "%d due", s->due);
  else snprintf(out, size, "All done");
}

bool study_card(const State *st, bool resting, Card *out, bool *turned) {
  static int from, last, hour;
  static uint32_t lot;
  int count = cards_count();
  if (lot != large_id()) from = last = 0;
  lot = large_id();
  if (!st->more && last) {
    from += (last + resting) / 2;
    last = 0;
  }
  if (st->more) last = st->more;
  if (!count || (!st->more && !resting)) return false;
  if (!st->more) hour = app_option(OPT_CARD) && resting ? st->now / 3600 : 0; // each has its hour before any comes again; not while flicked
  *turned = st->more && st->more % 2 == resting;
  return cards_read((hour + from + (st->more - !resting) / 2) % count, out);
}
