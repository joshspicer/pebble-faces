#include "kinds.h"
#include "core/data.h"
#include <stdlib.h>
#include <string.h>

// By kind, 0 for any other: on white, on black.
static const GColor8 kColors[][2] = {
  { { GColorJaegerGreenARGB8 }, { GColorChromeYellowARGB8 } },
  { { GColorCobaltBlueARGB8 }, { GColorPictonBlueARGB8 } },
  { { GColorOrangeARGB8 }, { GColorYellowARGB8 } },
  { { GColorDarkCandyAppleRedARGB8 }, { GColorSunsetOrangeARGB8 } },
  { { GColorPurpureusARGB8 }, { GColorRichBrilliantLavenderARGB8 } },
  { { GColorTiffanyBlueARGB8 }, { GColorMediumAquamarineARGB8 } },
  { { GColorWindsorTanARGB8 }, { GColorBrassARGB8 } },
};

GColor kind_color(time_t start, bool on_black) {
  char s[16];
  unsigned kind = 0;
  for (int i = 1; !kind && data_field(data_text(SLOT_DATA), i, s, sizeof(s)); i++) {
    char *mark = strchr(s, ':');
    if (mark && strtol(s, NULL, 10) == start) kind = atoi(mark + 1);
  }
  return kColors[kind < ARRAY_LENGTH(kColors) ? kind : 0][on_black];
}
