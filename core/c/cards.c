#include "cards.h"
#include "data.h"
#include "large.h"
#include <stdlib.h>

static const char *line(int i) {
  int len;
  const char *s = (const char *)large_bytes(&len);
  for (; i > 0 && *s; i--) s += strcspn(s, "\n") + 1;
  return s;
}

int cards_count(void) {
  int n = 0;
  for (const char *s = line(0); *s; s += strcspn(s, "\n") + 1) n++;
  return n;
}

static void side(const char *from, int field, char *out) {
  data_field(from, field, out, CARD_SIDE);
  for (; *out; out++) if (*out == '\r') *out = '\n';
}

bool cards_read(int i, Card *out) {
  const char *s = i < cards_count() ? line(i) : "";
  char n[8];
  if (!data_field(s, 0, out->id, sizeof(out->id))) return false;
  out->reviews = data_field(s, 1, n, sizeof(n)) ? atoi(n) : 0;
  out->deck = data_field(s, 2, n, sizeof(n)) ? atoi(n) : 0;
  side(s, 3, out->front);
  side(s, 4, out->back);
  return true;
}
