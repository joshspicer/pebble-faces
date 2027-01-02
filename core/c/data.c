#include "data.h"
#include <stdlib.h>
#include <string.h>

// Routine METARs come hourly (FMH-1), out a few minutes later, and the face asks every few minutes for one that's
// due (app.c), so a report older than this has been missed.
#define EVENT_AHEAD (24 * 3600)

static char s_slots[SLOT_COUNT][SLOT_LEN];

// Message keys come from package.json `messageKeys`, the same list in every face.
static uint32_t key(Slot s) {
  const uint32_t keys[SLOT_COUNT] = { MESSAGE_KEY_EVENTS, MESSAGE_KEY_SUN, MESSAGE_KEY_REPORT, MESSAGE_KEY_DATA,
                                      MESSAGE_KEY_OPTIONS };
  return keys[s];
}

void data_load(void) {
  for (Slot s = 0; s < SLOT_COUNT; s++) {
    if (persist_exists(key(s))) persist_read_string(key(s), s_slots[s], SLOT_LEN);
  }
}

bool data_receive(DictionaryIterator *iter) {
  bool any = false;
  for (Slot s = 0; s < SLOT_COUNT; s++) {
    Tuple *t = dict_find(iter, key(s));
    if (!t || t->type != TUPLE_CSTRING) continue;
    strncpy(s_slots[s], t->value->cstring, SLOT_LEN - 1);
    persist_write_string(key(s), s_slots[s]);
    any = true;
  }
  return any;
}

const char *data_text(Slot slot) { return s_slots[slot]; }

bool data_field(const char *line, int i, char *out, size_t size) {
  out[0] = '\0';
  for (; i > 0; i--) {
    line += strcspn(line, "\t\n");
    if (*line != '\t') return false;
    line++;
  }
  size_t n = strcspn(line, "\t\n");
  if (n >= size) n = size - 1;
  while (n && (line[n] & 0xC0) == 0x80) n--; // whole UTF-8 characters
  memcpy(out, line, n);
  out[n] = '\0';
  return n > 0;
}

static int number(const char *line, int i, int none) {
  char s[16];
  return data_field(line, i, s, sizeof(s)) ? atoi(s) : none;
}

static const char *next_line(const char *s) {
  s = strchr(s, '\n');
  return s && s[1] ? s + 1 : NULL;
}

static bool event(time_t now, bool next, Event *out) {
  bool found = false;
  const char *s = s_slots[SLOT_EVENTS];
  for (s = *s ? s : NULL; s; s = next_line(s)) {
    time_t start = strtol(s, NULL, 10);
    if ((start > now) != next) continue;
    if (next && start - now > EVENT_AHEAD) break;
    if (!next && now - start > EVENT_AHEAD) continue;
    out->start = start;
    data_field(s, 1, out->title, sizeof(out->title));
    found = true;
    if (next) break;
  }
  return found;
}

bool data_next_event(time_t now, Event *out) { return event(now, true, out); }
bool data_last_event(time_t now, Event *out) { return event(now, false, out); }

Sun data_sun(time_t now) {
  Sun sun = { 0 };
  const char *s = s_slots[SLOT_SUN];
  for (s = *s ? s : NULL; s; s = next_line(s)) {
    time_t at = strtol(s, NULL, 10);
    char kind[2];
    data_field(s, 1, kind, sizeof(kind));
    bool rise = kind[0] == 'R';
    if (at <= now) *(rise ? &sun.last_rise : &sun.last_set) = at;
    else if (!(rise ? sun.rise : sun.set)) *(rise ? &sun.rise : &sun.set) = at;
  }
  return sun;
}

Report data_report(time_t now) { return data_report_in(s_slots[SLOT_REPORT], now); }

Report data_report_in(const char *s, time_t now) {
  Report r = { .at = number(s, 0, 0), .wind_from = number(s, 6, VARIABLE), .wind = number(s, 7, -1), .gust = number(s, 8, 0),
               .heading = number(s, 10, 0), .head = number(s, 11, 0), .cross = number(s, 12, 0),
               .low_visibility = number(s, 14, 0), .low_ceiling = number(s, 15, 0) };
  char any[8];
  r.known = data_field(s, 1, r.id, sizeof(r.id));
  data_field(s, 2, r.faa, sizeof(r.faa));
  data_field(s, 3, r.name, sizeof(r.name));
  data_field(s, 4, r.category, sizeof(r.category));
  data_field(s, 5, r.altimeter, sizeof(r.altimeter));
  data_field(s, 9, r.runway, sizeof(r.runway));
  r.runways = data_field(s, 12, any, sizeof(any));
  data_field(s, 13, any, sizeof(any));
  r.traffic = any[0];
  data_field(s, 16, any, sizeof(any));
  r.cover = !strcmp(any, "BKN") ? COVER_BROKEN : !strcmp(any, "OVC") ? COVER_OVERCAST : !strcmp(any, "OVX") ? COVER_OBSCURED : COVER_NONE;
  r.fresh = r.known && r.at && now - r.at < REPORT_FOR;
  return r;
}
