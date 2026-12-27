#include "cards.h"
#include <string.h>

// A card's words, laid out here so that part of a line can be a bar or in another colour.
#define GAP "[...]"
#define BAR '\1'            // in the words: a gap's bar; and where an answer begins and ends
#define FROM '\2'
#define TO '\3'
#define MORE "\xe2\x80\xa6" // …
#define WORD 48             // bytes of one, at most

typedef struct { Font f; int line, bar, bar_h; } Size;
static const Size kSizes[] = { { F_GOTHIC_28B, 30, 48, 20 }, { F_GOTHIC_24B, 26, 42, 16 }, { F_GOTHIC_18B, 21, 34, 13 }, { F_GOTHIC_14B, 17, 28, 11 } };

typedef struct { GContext *ctx; const Size *size; GColor color, answer; bool in; } Pen; // without a ctx it only measures

static bool mark(char c) { return c == BAR || c == FROM || c == TO; }

// A run of letters and marks, up to a space; how wide it is.
static int word(Pen *p, const char *s, size_t n, int x, int y) {
  int w = 0;
  for (size_t i = 0; i < n;) {
    char part[WORD];
    size_t len = 0;
    if (s[i] == BAR) {
      if (p->ctx) {
        graphics_context_set_fill_color(p->ctx, p->answer);
        graphics_fill_rect(p->ctx, GRect(x + w + 1, y - p->size->bar_h / 2, p->size->bar - 2, p->size->bar_h), 4, GCornersAll);
      }
      w += p->size->bar;
      i++;
    } else if (s[i] == FROM || s[i] == TO) {
      p->in = s[i++] == FROM;
    } else {
      for (; i + len < n && len < WORD - 1 && !mark(s[i + len]); len++) part[len] = s[i + len];
      while (len && i + len < n && (s[i + len] & 0xC0) == 0x80) len--; // whole UTF-8 characters
      part[len] = '\0';
      if (p->ctx) text_draw(p->ctx, part, p->size->f, x + w, y, LEFT, p->in ? p->answer : p->color);
      w += text_width(part, p->size->f);
      i += len;
    }
  }
  return w;
}

// How much of a word that's too long, like an address, has room: up to a / or the like if there's one late in it.
static size_t piece(Pen *measure, const char *s, size_t n, int room) {
  size_t least = 1, most = n;
  while (least < most) {
    size_t half = (least + most + 1) / 2;
    if (word(measure, s, half, 0, 0) <= room) least = half; else most = half - 1;
  }
  while (least > 1 && (s[least] & 0xC0) == 0x80) least--;
  if (mark(s[least])) return least + 1;
  for (size_t k = least; k > least / 2; k--) if (strchr("/-_.?&=", s[k - 1])) return k;
  return least;
}

// One line of at most `room`, from *s on, which it moves to the next; how wide it is, whether or not that's too much. At the smallest
// size it never is.
static int line(Pen *p, const char **s, int room, int x, int y) {
  int space = text_width("a a", p->size->f) - 2 * text_width("a", p->size->f), w = 0;
  const char *at = *s;
  for (;;) {
    size_t n = strcspn(at, " \n");
    Pen measure = { .size = p->size };
    int more = word(&measure, at, n, 0, 0);
    if (w && w + space + more > room) break;
    if (!w && more > room && p->size == &kSizes[ARRAY_LENGTH(kSizes) - 1]) {
      n = piece(&measure, at, n, room);
      if (p->ctx) word(p, at, n, x, y);
      *s = at + n;
      return word(&measure, at, n, 0, 0);
    }
    if (w) w += space;
    if (p->ctx) word(p, at, n, x + w, y);
    w += more;
    at += n;
    if (!*at || *at++ == '\n') break;
  }
  *s = at;
  return w;
}

static int lines(const char *s, const Size *size, int room, bool *wide) {
  int n = 0;
  Pen measure = { .size = size };
  *wide = false;
  while (*s) {
    if (line(&measure, &s, room, 0, 0) > room) *wide = true;
    n++;
  }
  return n;
}

// The largest size, from one on, that words fit a box in, or the smallest; and how many of their lines do.
static const Size *fitting(const char *s, unsigned from, GSize box, int *shown) {
  unsigned i = from;
  bool wide;
  int n = lines(s, &kSizes[i], box.w, &wide);
  while ((wide || n * kSizes[i].line > box.h) && i + 1 < ARRAY_LENGTH(kSizes)) n = lines(s, &kSizes[++i], box.w, &wide);
  int fit = box.h / kSizes[i].line;
  *shown = n < fit ? n : fit;
  return &kSizes[i];
}

// The words in the middle of a box, as large as they fit, from a size on. What doesn't fit at the smallest is cut.
static void flow(GContext *ctx, const char *s, unsigned from, GRect box, GColor color, GColor answer) {
  int shown;
  const Size *z = fitting(s, from, box.size, &shown);
  int y = box.origin.y + (box.size.h - shown * z->line) / 2 + z->line / 2, middle = box.origin.x + box.size.w / 2;
  Pen pen = { .ctx = ctx, .size = z, .color = color, .answer = answer };
  for (int k = 0; k < shown; k++, y += z->line) {
    const char *start = s, *end = s;
    Pen measure = { .size = z };
    int w = line(&measure, &s, box.size.w, 0, 0), more = k == shown - 1 && *s ? text_width(MORE, z->f) : 0;
    if (more) w = line(&measure, &end, box.size.w - more, 0, 0);
    int x = middle - (w + more) / 2;
    line(&pen, &start, box.size.w - more, x, y);
    if (more) text_draw(ctx, MORE, z->f, x + w, y, LEFT, pen.in ? answer : color);
  }
}

// The question with its gaps as bars, or with the answer in them: each its own part of "a, b" if there are as many.
static void fill(const Card *card, bool turned, char *out, size_t size) {
  int gaps = 0, parts = 1;
  for (const char *g = card->front; (g = strstr(g, GAP)); g += strlen(GAP)) gaps++;
  for (const char *c = card->back; (c = strstr(c, ", ")); c += 2) parts++;
  const char *s = card->front, *back = card->back, *g;
  size_t n = 0;
  while ((g = strstr(s, GAP))) {
    size_t len = strlen(back);
    if (gaps == parts && strstr(back, ", ")) len = strstr(back, ", ") - back;
    if (turned) n += snprintf(out + n, size - n, "%.*s%c%.*s%c", (int)(g - s), s, FROM, (int)len, back, TO);
    else n += snprintf(out + n, size - n, "%.*s%c", (int)(g - s), s, BAR);
    if (n >= size) return;
    if (gaps == parts && back[len]) back += len + 2;
    s = g + strlen(GAP);
  }
  snprintf(out + n, size - n, "%s", s);
}

void cards_words(GContext *ctx, const char *s, Font f, GRect box, GColor color) {
  unsigned i = 0;
  while (i + 1 < ARRAY_LENGTH(kSizes) && kSizes[i].f != f) i++;
  flow(ctx, s, i, box, color, color);
}

static char words[3 * CARD_SIDE]; // of the card being drawn or measured

GSize cards_size(const Card *card, GSize box) {
  int shown, widest = 0;
  fill(card, false, words, sizeof(words));
  Pen measure = { .size = fitting(words, 0, box, &shown) };
  const char *s = words;
  for (int i = 0; i < shown; i++) {
    int w = line(&measure, &s, box.w, 0, 0);
    if (w > widest) widest = w;
  }
  return GSize(widest, shown * measure.size->line);
}

void cards_draw(GContext *ctx, const Card *card, bool turned, GRect box, GColor color, GColor answer) {
  fill(card, turned, words, sizeof(words));
  if (!turned || strstr(card->front, GAP)) {
    flow(ctx, words, 0, box, color, answer);
    return;
  }
  const Size *least = &kSizes[ARRAY_LENGTH(kSizes) - 1];
  int q = box.size.h * 2 / 5;
  bool wide;
  if (lines(card->back, least, box.size.w, &wide) * least->line > box.size.h - q) q = 0; // a long answer has it all
  else flow(ctx, words, 2, GRect(box.origin.x, box.origin.y, box.size.w, q), GColorLightGray, answer);
  flow(ctx, card->back, 0, GRect(box.origin.x, box.origin.y + q, box.size.w, box.size.h - q), answer, answer);
}
