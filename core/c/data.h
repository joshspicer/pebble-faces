#pragma once
#include <pebble.h>

// What the phone sent (core/js/phone.js), kept in persistent storage so a face still has it after a restart or
// with the phone away. Each slot is one string, at most 255 bytes (one persist string).
typedef enum {
  SLOT_EVENTS,  // calendar events, "start\ttitle\n" in time order: the last one started, then those to come
  SLOT_SUN,     // sunrises and sunsets, "unix\tR\n" or "unix\tS\n"
  SLOT_REPORT,  // the airport's report (Report below), tab-separated
  SLOT_DATA,    // whatever else a face's own phone side sends
  SLOT_OPTIONS, // the settings the watch needs (app.h app_option), and the wearer's picks (spots.c)
  SLOT_COUNT
} Slot;
#define SLOT_LEN 256

void data_load(void);
// Stores what a message has; true if it had any.
bool data_receive(DictionaryIterator *iter);
const char *data_text(Slot slot);
// The i-th tab-separated field of a line of a slot; false (and "") if there's none.
bool data_field(const char *line, int i, char *out, size_t size);

typedef struct { time_t start; char title[40]; } Event;
// The next event to start, within a day; or the last one started.
bool data_next_event(time_t now, Event *out);
bool data_last_event(time_t now, Event *out);

// The sun's day around `now`: the last sunrise or sunset and the next ones, 0 for unknown.
typedef struct { time_t rise, set, last_rise, last_set; } Sun;
Sun data_sun(time_t now);

// The airport's latest report. `fresh` is false once it's too old to stand for now; the airport itself stays.
#define REPORT_FOR (75 * 60)
#define VARIABLE (-1)
typedef struct {
  bool known, fresh;
  time_t at;                 // when it was observed
  char id[5], faa[5], name[16], category[5], altimeter[6];
  int wind_from, wind, gust; // true degrees (or VARIABLE); knots (below 0 when it isn't given); knots (0 for none)
  char runway[4];            // the one the wind favours, "16R"; "" when it favours none
  int heading, head, cross;  // that runway's true heading; the wind along and across it, cross in the gusts
  bool runways;              // whether the airport's runways are known, so head and cross are
  uint8_t low_visibility, low_ceiling; // how far under the wearer's limits, 0 (it isn't) to 3, for a face that asks (core/js/metar.js low)
  enum { COVER_NONE, COVER_BROKEN, COVER_OVERCAST, COVER_OBSCURED } cover; // what that low ceiling is; obscured is a sky that's hidden from the ground up
  char traffic;              // which way that runway's pattern turns, 'L' or 'R', for a face that asks; 0 if it isn't known
} Report;
Report data_report(time_t now);
Report data_report_in(const char *line, time_t now); // from a line like SLOT_REPORT's
