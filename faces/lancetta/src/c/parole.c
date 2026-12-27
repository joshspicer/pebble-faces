#include "styles.h"
#include "core/italian.h"

// A parole: the time in Italian the way people say it, to the nearest five minutes. Two wrist flicks give the exact one
// for a moment, in words with its digits under it.

static const Glyphs *s_hours[5], *s_minutes[6], *s_intro;

static void init(void) {
  static const uint32_t kHours[] = { RESOURCE_ID_HOUR_78, RESOURCE_ID_HOUR_76, RESOURCE_ID_HOUR_68, RESOURCE_ID_HOUR_44, RESOURCE_ID_HOUR_38 };
  static const uint32_t kMinutes[] = { RESOURCE_ID_MINUTE_40, RESOURCE_ID_MINUTE_38, RESOURCE_ID_MINUTE_34, RESOURCE_ID_MINUTE_32,
                                       RESOURCE_ID_MINUTE_26, RESOURCE_ID_MINUTE_24 };
  for (unsigned i = 0; i < ARRAY_LENGTH(kHours); i++) s_hours[i] = glyphs_load(kHours[i]);
  for (unsigned i = 0; i < ARRAY_LENGTH(kMinutes); i++) s_minutes[i] = glyphs_load(kMinutes[i]);
  s_intro = glyphs_load(RESOURCE_ID_INTRO);
}

// The largest size each fits at: by the hour (midnight, then one to noon), and by the five minutes.
static const uint8_t kHourSize[] = { 3, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0, 4 };
static const uint8_t kMinuteSize[] = { 0, 0, 0, 1, 0, 3, 0, 5, 1, 4, 0, 2, 0 };

static void draw(GContext *ctx, const State *st) {
  int hour = st->t.tm_hour, minute = st->t.tm_min;
  const Glyphs *size = s_minutes[kMinuteSize[(minute + 2) / 5]];
  char said[40], clock[8];
  if (st->more && minute) {
    char number[24];
    italian_number(minute, number, sizeof(number));
    snprintf(said, sizeof(said), "e %s", number);
    size = s_minutes[5];
  } else {
    snprintf(said, sizeof(said), "%s", italian_minutes(minute, &hour));
  }
  // "È l’" stays by itself above "una"
  glyphs_draw(ctx, s_intro, italian_is(hour), 130, 66, CENTER, GColorLightGray);
  glyphs_draw(ctx, s_hours[kHourSize[hour > 12 ? hour - 12 : hour]], italian_hour(hour), 130, 122, CENTER, GColorWhite);
  glyphs_draw(ctx, size, said, 130, 180, CENTER, GColorYellow);
  if (st->more) {
    text_clock(st->now, clock, sizeof(clock));
    text_draw(ctx, clock, F_GOTHIC_24B, 130, 214, CENTER, GColorWhite);
  }
  spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, 32, CENTER, text_room(32, F_GOTHIC_18B, SCREEN_R), GColorLightGray);
  if (!st->more) spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 219, CENTER, text_room(219, F_GOTHIC_18, SCREEN_R), GColorLightGray);
  app_icons(ctx, GPoint(130, 232), 80);
}

const Style kParole = { init, draw };
