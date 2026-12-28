#include "text.h"
#include "app.h"
#include <stdlib.h>
#include <string.h>

// Each font's key, line height, and where its digits' ink starts and how tall it is (the PebbleOS .pbf files).
static const struct { const char *key; uint8_t line, top, caps; } kFonts[F_COUNT] = {
  [F_GOTHIC_14] = { FONT_KEY_GOTHIC_14, 14, 5, 9 }, [F_GOTHIC_14B] = { FONT_KEY_GOTHIC_14_BOLD, 14, 5, 9 },
  [F_GOTHIC_18] = { FONT_KEY_GOTHIC_18, 18, 7, 11 }, [F_GOTHIC_18B] = { FONT_KEY_GOTHIC_18_BOLD, 18, 7, 11 },
  [F_GOTHIC_24] = { FONT_KEY_GOTHIC_24, 24, 10, 14 }, [F_GOTHIC_24B] = { FONT_KEY_GOTHIC_24_BOLD, 24, 10, 14 },
  [F_GOTHIC_28] = { FONT_KEY_GOTHIC_28, 28, 10, 18 }, [F_GOTHIC_28B] = { FONT_KEY_GOTHIC_28_BOLD, 28, 10, 18 },
  [F_LECO_32] = { FONT_KEY_LECO_32_BOLD_NUMBERS, 32, 10, 22 }, [F_LECO_36] = { FONT_KEY_LECO_36_BOLD_NUMBERS, 36, 11, 25 },
  [F_LECO_42] = { FONT_KEY_LECO_42_NUMBERS, 42, 13, 29 }, [F_LECO_60] = { FONT_KEY_LECO_60_BOLD_NUMBERS_AM_PM, 60, 18, 42 },
};
#define KEYLINE 2

static GFont font(Font f) {
  static GFont fonts[F_COUNT];
  if (!fonts[f]) fonts[f] = fonts_get_system_font(kFonts[f].key);
  return fonts[f];
}

int text_w(const char *s, GFont f) {
  return graphics_text_layout_get_content_size(s, f, GRect(0, 0, 500, 80), GTextOverflowModeFill, GTextAlignmentLeft).w;
}

int text_width(const char *s, Font f) { return text_w(s, font(f)); }

void text_draw(GContext *ctx, const char *s, Font f, int x, int y, Align align, GColor color) {
  int w = text_width(s, f), left = align == LEFT ? x : align == CENTER ? x - w / 2 : x - w;
  graphics_context_set_text_color(ctx, color);
  graphics_draw_text(ctx, s, font(f), GRect(left, y - kFonts[f].caps / 2 - kFonts[f].top, w + 4, kFonts[f].line + 8),
                     GTextOverflowModeFill, GTextAlignmentLeft, NULL);
}

void text_keyed(GContext *ctx, const char *s, Font f, int x, int y, Align align, GColor color, GColor key) {
  for (int dy = -KEYLINE; dy <= KEYLINE; dy += KEYLINE) {
    for (int dx = -KEYLINE; dx <= KEYLINE; dx += KEYLINE) {
      if (dx || dy) text_draw(ctx, s, f, x + dx, y + dy, align, key);
    }
  }
  text_draw(ctx, s, f, x, y, align, color);
}

int text_room(int y, Font f, int radius) {
  int off = abs(y - PBL_DISPLAY_HEIGHT / 2) + kFonts[f].caps / 2 + 1, left = radius * radius - off * off, half = 0;
  while ((half + 1) * (half + 1) <= left) half++;
  return 2 * half;
}

void text_cut(char *s, size_t size, Font f, int room) {
  size_t len = strlen(s);
  if (text_width(s, f) <= room) return;
  while (len > 0) {
    char with[72];
    do len--; while (len > 0 && ((s[len] & 0xC0) == 0x80 || s[len - 1] == ' ')); // not mid UTF-8 sequence, nor after a space
    s[len] = '\0';
    snprintf(with, sizeof(with), "%s\xe2\x80\xa6", s);
    if (strlen(with) < size && text_width(with, f) <= room) { strcpy(s, with); return; }
  }
}

void text_upcase(char *s) { for (; *s; s++) if (*s >= 'a' && *s <= 'z') *s -= 32; }

void text_hour(const struct tm *t, char *out, size_t size) {
  if (clock_is_24h_style()) snprintf(out, size, "%02d", t->tm_hour);
  else snprintf(out, size, "%d", (t->tm_hour + 11) % 12 + 1);
}

void text_minute(const struct tm *t, char *out, size_t size) { snprintf(out, size, "%02d", t->tm_min); }

void text_clock(time_t at, char *out, size_t size) {
  struct tm t = *localtime(&at);
  char h[4], m[4];
  text_hour(&t, h, sizeof(h));
  text_minute(&t, m, sizeof(m));
  snprintf(out, size, "%s:%s", h, m);
}

void text_day(const struct tm *t, char *out, size_t size) {
  static const char *const kItalian[] = { "DOM", "LUN", "MAR", "MER", "GIO", "VEN", "SAB" };
  if (app_italian()) snprintf(out, size, "%s", kItalian[t->tm_wday]);
  else strftime(out, size, "%a", t);
  text_upcase(out);
}

void text_date(const struct tm *t, char *out, size_t size) {
  char day[8];
  text_day(t, day, sizeof(day));
  snprintf(out, size, "%s %02d", day, t->tm_mday);
}

Font text_smaller(Font f) {
  switch (f) {
    case F_GOTHIC_18: return F_GOTHIC_14;
    case F_GOTHIC_18B: return F_GOTHIC_14B;
    case F_GOTHIC_24: return F_GOTHIC_18;
    case F_GOTHIC_24B: return F_GOTHIC_18B;
    default: return f;
  }
}

Font text_bold(Font f) { return f <= F_GOTHIC_28 && !((f - F_GOTHIC_14) % 2) ? f + 1 : f; }

Font text_fit(char *s, size_t size, Font f, int room) {
  if (text_width(s, f) > room) f = text_smaller(f);
  text_cut(s, size, f, room);
  return f;
}

void text_box(GContext *ctx, const char *s, Font f, GRect box, GColor color) {
  static const Font kSizes[] = { F_GOTHIC_28B, F_GOTHIC_24B, F_GOTHIC_18B, F_GOTHIC_14B };
  GSize size = GSizeZero;
  GRect big = GRect(0, 0, box.size.w, 1000);
  unsigned i = 0;
  while (i < ARRAY_LENGTH(kSizes) - 1 && kSizes[i] != f) i++;
  for (;; i++) {
    size = graphics_text_layout_get_content_size(s, font(kSizes[i]), big, GTextOverflowModeWordWrap, GTextAlignmentCenter);
    if (size.h <= box.size.h || i == ARRAY_LENGTH(kSizes) - 1) break;
  }
  int above = kFonts[kSizes[i]].top - 4; // the font's own space over its letters
  int h = size.h < box.size.h ? size.h : box.size.h;
  graphics_context_set_text_color(ctx, color);
  graphics_draw_text(ctx, s, font(kSizes[i]), GRect(box.origin.x, box.origin.y + (box.size.h - h - above) / 2, box.size.w, h + 6),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
}
