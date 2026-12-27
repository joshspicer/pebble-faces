#include "styles.h"
#include "core/data.h"
#include <stdlib.h>

// DATA for a style that chooses its words, as src/pkjs/words.js writes it.
int words_pick(const char *style, const State *st, int count, int stride) {
  time_t hour = st->now - st->t.tm_min * 60 - st->t.tm_sec;
  const char *data = data_text(SLOT_DATA), *words = strchr(data, '\t');
  size_t name = strlen(style);
  if (!strncmp(data, style, name) && words++) {
    int i = (hour - strtol(data + name, NULL, 10)) / 3600; // a zone half an hour off starts its first a little early
    if (i >= 0 && 2 * i + 1 < (int)strlen(words)) {
      char two[3] = { words[2 * i], words[2 * i + 1], '\0' };
      int pick = strtol(two, NULL, 36);
      if (pick < count) return pick;
    }
  }
  return hour / 3600 * stride % count;
}
