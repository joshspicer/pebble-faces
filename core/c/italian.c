#include "italian.h"
#include <string.h>

static const char *const kUnits[] = { "zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove", "dieci",
  "undici", "dodici", "tredici", "quattordici", "quindici", "sedici", "diciassette", "diciotto", "diciannove" };
static const char *const kTens[] = { "venti", "trenta", "quaranta", "cinquanta", "sessanta", "settanta", "ottanta", "novanta" };

const char *italian_hour(int hour) {
  hour %= 24;
  return hour == 0 ? "mezzanotte" : hour == 12 ? "mezzogiorno" : hour % 12 == 1 ? "una" : kUnits[hour % 12];
}

const char *italian_is(int hour) { return hour % 12 == 0 ? "È " : hour % 12 == 1 ? "È l’" : "Sono le "; }

const char *italian_minutes(int minute, int *hour) {
  static const char *const kSaid[] = { "in punto", "e cinque", "e dieci", "e un quarto", "e venti", "e venticinque", "e mezza",
    "meno venticinque", "meno venti", "meno un quarto", "meno dieci", "meno cinque", "in punto" };
  int five = (minute + 2) / 5;
  if (five > 6) *hour = (*hour + 1) % 24;
  return kSaid[five];
}

void italian_number(int n, char *out, size_t size) {
  if (n < 20 || n > 99) { snprintf(out, size, "%s", n < 20 && n >= 0 ? kUnits[n] : ""); return; }
  int unit = n % 10;
  const char *ten = kTens[n / 10 - 2];
  int whole = strlen(ten) - (unit == 1 || unit == 8); // "ventuno", "ventotto"
  snprintf(out, size, "%.*s%s", whole, ten, unit == 0 ? "" : unit == 3 ? "tré" : kUnits[unit]);
}
