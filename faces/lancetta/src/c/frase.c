#include "styles.h"
#include "core/data.h"
#include "core/italian.h"
#include <stdlib.h>
#include <string.h>

// Una frase: the time, the weather and the next event as short Italian sentences, what matters in bold. The weather
// (DATA, from the phone: when it was, the WMO code, °C and whether it's day) goes unsaid once it's old, and so does an
// event when there's none.
#define WEATHER_FOR (2 * 3600)
#define EDGE 119            // px from the middle a line may reach

// Text to set: '*' turns bold on and off, '_' is a space a line doesn't end at, and '\n' ends one.
static char s_text[240];

typedef struct { Font plain, bold; int leading, space, half; } Size;
static const Size kSizes[] = { { F_GOTHIC_28, F_GOTHIC_28B, 36, 5, 10 }, { F_GOTHIC_24, F_GOTHIC_24B, 28, 4, 8 } };

static int isqrt(int n) { int r = 0; while ((r + 1) * (r + 1) <= n) r++; return r; }

// Measures a word from *s on, and draws it if there's a ctx; moves *s and *bold past it.
static int word(GContext *ctx, const char **s, bool *bold, const Size *z, int x, int y) {
  int from = x;
  while (**s && **s != ' ' && **s != '\n') {
    char piece[48];
    size_t n = 0;
    while (**s && !strchr(" \n*_", **s) && n < sizeof(piece) - 1) piece[n++] = *(*s)++;
    piece[n] = '\0';
    if (n) {
      if (ctx) text_draw(ctx, piece, *bold ? z->bold : z->plain, x, y, LEFT, *bold ? GColorWhite : GColorLightGray);
      x += text_width(piece, *bold ? z->bold : z->plain);
    }
    if (**s == '*') { *bold = !*bold; (*s)++; }
    else if (**s == '_') { x += z->space; (*s)++; }
  }
  return x - from;
}

// Sets the text in lines round the middle, `lines` of them; returns how many it takes, or 0 if one's too wide. It
// draws if there's a ctx.
static int set(GContext *ctx, const Size *z, int lines) {
  const char *s = s_text;
  bool bold = false;
  int line = 0;
  for (; *s; line++) {
    int y = 130 + (2 * line - lines + 1) * z->leading / 2 + 3, off = abs(y - 130) + z->half;
    int room = off < EDGE ? 2 * isqrt(EDGE * EDGE - off * off) : 0, w = 0;
    const char *start = s;
    bool start_bold = bold;
    while (*s && *s != '\n') { // as many words as fit
      const char *next = s;
      bool next_bold = bold;
      if (w) next++;
      int more = word(NULL, &next, &next_bold, z, 0, 0) + (w ? z->space : 0);
      if (w && w + more > room) break;
      if (more > room) return 0;
      w += more;
      s = next;
      bold = next_bold;
    }
    if (ctx) {
      int x = 130 - w / 2;
      for (const char *p = start; p < s; p++) {
        x += word(ctx, &p, &start_bold, z, x, y) + z->space;
        if (p >= s) break;
      }
    }
    if (*s) s++;
  }
  return line;
}

static void add(const char *s) { strncat(s_text, s, sizeof(s_text) - strlen(s_text) - 1); }

// The words with no line ending inside them.
static void add_together(const char *s) {
  size_t from = strlen(s_text);
  add(s);
  for (char *p = s_text + from; *p; p++) if (*p == ' ') *p = '_';
}

static void say_time(int hour, int minute) {
  const char *rest = italian_minutes(minute, &hour);
  add(italian_is(hour));
  add("*");
  add(italian_hour(hour));
  add(" ");
  add_together(rest);
  add("*.");
}

// What the sky's doing, by its WMO code (Open-Meteo's weather_code); NULL for one it doesn't use.
static const char *sky(int code, bool day) {
  if (code == 0) return day ? "c’è il sole" : "è sereno";
  if (code <= 2) return "è poco nuvoloso";
  if (code == 3) return "è nuvoloso";
  if (code == 45 || code == 48) return "c’è la nebbia";
  if (code >= 51 && code <= 57) return "pioviggina";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "piove";
  if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "nevica";
  return code >= 95 && code <= 99 ? "c’è un temporale" : NULL;
}

static void say_weather(time_t now) {
  const char *data = data_text(SLOT_DATA);
  char s[16], number[24], degrees[48];
  if (!data_field(data, 0, s, sizeof(s)) || now - strtol(s, NULL, 10) > WEATHER_FOR) return;
  if (!data_field(data, 1, s, sizeof(s))) return;
  int code = atoi(s), temp = data_field(data, 2, s, sizeof(s)) ? atoi(s) : 0, size = abs(temp);
  const char *is = sky(code, data_field(data, 3, s, sizeof(s)) && s[0] == '1');
  if (!is) return;
  italian_number(size, number, sizeof(number));
  if (size > 20 && size % 10 == 1) number[strlen(number) - 1] = '\0'; // "ventun gradi"
  if (size == 1) snprintf(degrees, sizeof(degrees), " e c’è un grado");
  else snprintf(degrees, sizeof(degrees), " e_ci_sono %s_gradi", number);
  add(" Fuori ");
  add_together(is);
  add(degrees);
  if (temp < 0) add(" sotto_zero");
  add(".");
}

static void say_event(const State *st, const Event *e) {
  struct tm at = *localtime(&e->start);
  int hour = at.tm_hour, minute = at.tm_min;
  char number[24];
  const char *rest = minute % 5 ? NULL : italian_minutes(minute, &hour);
  add("\n");
  if (at.tm_yday != st->t.tm_yday) add("Domani ");
  bool capital = at.tm_yday == st->t.tm_yday;
  if (hour % 12 == 0) add(capital ? "A *" : "a *");
  else if (hour % 12 == 1) add(capital ? "All’*" : "all’*");
  else add(capital ? "Alle *" : "alle *");
  add(italian_hour(hour));
  if (minute) {
    add(" ");
    if (rest) add_together(rest);
    else { italian_number(minute, number, sizeof(number)); add("e_"); add(number); }
  }
  add("* hai:\n*");
  char title[40];
  strncpy(title, e->title, sizeof(title));
  for (char *p = title; *p; p++) if (strchr("*_", *p)) *p = ' ';
  add(title);
  add("*");
}

// The largest size the text fits at, if it does.
static const Size *fit(int *lines) {
  for (unsigned i = 0; i < ARRAY_LENGTH(kSizes); i++) {
    int most = 200 / kSizes[i].leading;
    for (*lines = 1; *lines <= most; ++*lines) if (set(NULL, &kSizes[i], *lines) == *lines) return &kSizes[i];
  }
  return NULL;
}

static void draw(GContext *ctx, const State *st) {
  Event e;
  int lines;
  bool busy = data_next_event(st->now, &e);
  s_text[0] = '\0';
  say_time(st->t.tm_hour, st->t.tm_min);
  size_t time_only = strlen(s_text);
  say_weather(st->now);
  if (busy) say_event(st, &e);
  const Size *z = fit(&lines);
  if (!z && busy) { // the title gives way first, then the weather
    text_cut(e.title, sizeof(e.title), F_GOTHIC_24B, 130);
    s_text[time_only] = '\0';
    say_weather(st->now);
    say_event(st, &e);
    z = fit(&lines);
  }
  if (!z) {
    s_text[time_only] = '\0';
    if (busy) say_event(st, &e);
    z = fit(&lines);
  }
  if (z) set(ctx, z, lines);
  // The next event has its sentence already.
  if (app_option(OPT_SPOT_1) != SPOT_EVENT) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, 238, CENTER, text_room(238, F_GOTHIC_18, SCREEN_R), GColorLightGray);
  bool icons = app_icons(ctx, GPoint(130, 12), 80);
  if (!icons && app_option(OPT_SPOT_2) != SPOT_EVENT) spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 24, CENTER, text_room(24, F_GOTHIC_18, SCREEN_R), GColorLightGray);
}

const Style kFrase = { NULL, draw };
