#include "styles.h"
#include <string.h>

// Coniugazione: a verb an hour, in the present, one that goes with what's on (words.c). The minutes pick the person round the ring, ten each, and the middle
// has the form that goes with it. The spots stay clear of the hand.
#define NEAR DEG(50)        // the hand is this close to the top or the bottom for a spot not to fit there

static const char *const kPeople[] = { "io", "tu", "lei", "noi", "voi", "loro" };
// The infinitive, then the form for each of them.
static const char *const kVerbs[] = {
  "essere|sono|sei|è|siamo|siete|sono",
  "avere|ho|hai|ha|abbiamo|avete|hanno",
  "andare|vado|vai|va|andiamo|andate|vanno",
  "fare|faccio|fai|fa|facciamo|fate|fanno",
  "dire|dico|dici|dice|diciamo|dite|dicono",
  "venire|vengo|vieni|viene|veniamo|venite|vengono",
  "potere|posso|puoi|può|possiamo|potete|possono",
  "volere|voglio|vuoi|vuole|vogliamo|volete|vogliono",
  "dovere|devo|devi|deve|dobbiamo|dovete|devono",
  "sapere|so|sai|sa|sappiamo|sapete|sanno",
  "stare|sto|stai|sta|stiamo|state|stanno",
  "dare|do|dai|dà|diamo|date|danno",
  "uscire|esco|esci|esce|usciamo|uscite|escono",
  "bere|bevo|bevi|beve|beviamo|bevete|bevono",
  "tenere|tengo|tieni|tiene|teniamo|tenete|tengono",
  "rimanere|rimango|rimani|rimane|rimaniamo|rimanete|rimangono",
  "salire|salgo|sali|sale|saliamo|salite|salgono",
  "scegliere|scelgo|scegli|sceglie|scegliamo|scegliete|scelgono",
  "togliere|tolgo|togli|toglie|togliamo|togliete|tolgono",
  "spegnere|spengo|spegni|spegne|spegniamo|spegnete|spengono",
  "parlare|parlo|parli|parla|parliamo|parlate|parlano",
  "mangiare|mangio|mangi|mangia|mangiamo|mangiate|mangiano",
  "giocare|gioco|giochi|gioca|giochiamo|giocate|giocano",
  "pagare|pago|paghi|paga|paghiamo|pagate|pagano",
  "cercare|cerco|cerchi|cerca|cerchiamo|cercate|cercano",
  "studiare|studio|studi|studia|studiamo|studiate|studiano",
  "lavorare|lavoro|lavori|lavora|lavoriamo|lavorate|lavorano",
  "abitare|abito|abiti|abita|abitiamo|abitate|abitano",
  "amare|amo|ami|ama|amiamo|amate|amano",
  "cantare|canto|canti|canta|cantiamo|cantate|cantano",
  "ballare|ballo|balli|balla|balliamo|ballate|ballano",
  "cominciare|comincio|cominci|comincia|cominciamo|cominciate|cominciano",
  "viaggiare|viaggio|viaggi|viaggia|viaggiamo|viaggiate|viaggiano",
  "volare|volo|voli|vola|voliamo|volate|volano",
  "leggere|leggo|leggi|legge|leggiamo|leggete|leggono",
  "scrivere|scrivo|scrivi|scrive|scriviamo|scrivete|scrivono",
  "vedere|vedo|vedi|vede|vediamo|vedete|vedono",
  "prendere|prendo|prendi|prende|prendiamo|prendete|prendono",
  "mettere|metto|metti|mette|mettiamo|mettete|mettono",
  "credere|credo|credi|crede|crediamo|credete|credono",
  "correre|corro|corri|corre|corriamo|correte|corrono",
  "vivere|vivo|vivi|vive|viviamo|vivete|vivono",
  "ridere|rido|ridi|ride|ridiamo|ridete|ridono",
  "perdere|perdo|perdi|perde|perdiamo|perdete|perdono",
  "conoscere|conosco|conosci|conosce|conosciamo|conoscete|conoscono",
  "chiudere|chiudo|chiudi|chiude|chiudiamo|chiudete|chiudono",
  "dormire|dormo|dormi|dorme|dormiamo|dormite|dormono",
  "sentire|sento|senti|sente|sentiamo|sentite|sentono",
  "aprire|apro|apri|apre|apriamo|aprite|aprono",
  "partire|parto|parti|parte|partiamo|partite|partono",
  "capire|capisco|capisci|capisce|capiamo|capite|capiscono",
  "finire|finisco|finisci|finisce|finiamo|finite|finiscono",
  "preferire|preferisco|preferisci|preferisce|preferiamo|preferite|preferiscono",
  "offrire|offro|offri|offre|offriamo|offrite|offrono",
  "comprare|compro|compri|compra|compriamo|comprate|comprano",
  "cucinare|cucino|cucini|cucina|cuciniamo|cucinate|cucinano",
  "guidare|guido|guidi|guida|guidiamo|guidate|guidano",
  "guardare|guardo|guardi|guarda|guardiamo|guardate|guardano",
  "ascoltare|ascolto|ascolti|ascolta|ascoltiamo|ascoltate|ascoltano",
  "camminare|cammino|cammini|cammina|camminiamo|camminate|camminano",
  "lavare|lavo|lavi|lava|laviamo|lavate|lavano",
  "arrivare|arrivo|arrivi|arriva|arriviamo|arrivate|arrivano",
  "aspettare|aspetto|aspetti|aspetta|aspettiamo|aspettate|aspettano",
  "incontrare|incontro|incontri|incontra|incontriamo|incontrate|incontrano",
  "telefonare|telefono|telefoni|telefona|telefoniamo|telefonate|telefonano",
  "festeggiare|festeggio|festeggi|festeggia|festeggiamo|festeggiate|festeggiano",
  "nuotare|nuoto|nuoti|nuota|nuotiamo|nuotate|nuotano",
  "sognare|sogno|sogni|sogna|sogniamo|sognate|sognano",
  "decollare|decollo|decolli|decolla|decolliamo|decollate|decollano",
  "atterrare|atterro|atterri|atterra|atterriamo|atterrate|atterrano",
  "preparare|preparo|prepari|prepara|prepariamo|preparate|preparano",
  "imparare|imparo|impari|impara|impariamo|imparate|imparano",
  "portare|porto|porti|porta|portiamo|portate|portano",
  "tornare|torno|torni|torna|torniamo|tornate|tornano",
  "ordinare|ordino|ordini|ordina|ordiniamo|ordinate|ordinano",
  "gridare|grido|gridi|grida|gridiamo|gridate|gridano",
  "suonare|suono|suoni|suona|suoniamo|suonate|suonano",
  "pulire|pulisco|pulisci|pulisce|puliamo|pulite|puliscono",
  "spendere|spendo|spendi|spende|spendiamo|spendete|spendono",
  "decidere|decido|decidi|decide|decidiamo|decidete|decidono",
};
#define VERB_ROOM 118       // px for the form, clear of the hand on either side
#define INSIDE 106          // px between the people, at the spots
#define STRIDE 17           // from one hour's verb to the next, so alike ones aren't together

static void init(void) { serif_load(SERIF_50); }

// The i-th word of a verb's line.
static void word(const char *line, int i, char *out, size_t size) {
  while (i--) line = strchr(line, '|') + 1;
  snprintf(out, size, "%.*s", (int)strcspn(line, "|"), line);
}

static void draw(GContext *ctx, const State *st) {
  const char *verb = kVerbs[words_pick("coniugazione", st, ARRAY_LENGTH(kVerbs), STRIDE)];
  int person = st->t.tm_min / 10;
  char s[20];

  paint_arc(ctx, MIDDLE, 109 * PX, DEG(person * 60 + 1.5), DEG(person * 60 + 58.5), 42 * PX, GColorWhite);
  for (int i = 0; i < 6; i++) {
    int32_t a = DEG(i * 60);
    if (i != person && i != (person + 1) % 6) paint_line(ctx, paint_polar(MIDDLE, 88 * PX, a), paint_polar(MIDDLE, 130 * PX, a), 3 * PX, GColorDarkGray);
    Pt at = paint_polar(MIDDLE, 108 * PX, a + DEG(30));
    text_draw(ctx, kPeople[i], F_GOTHIC_28B, at.x / PX, at.y / PX, CENTER, i == person ? GColorBlack : GColorLightGray);
  }
  static const Pt hand[] = { PT(-9, -70), PT(9, -70), PT(0, -86) };
  int32_t a = DEG(st->t.tm_min * 6 + 3);
  paint_shape(ctx, hand, 3, MIDDLE, a, GColorYellow, 0, GColorBlack);

  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_32, 130, 92, CENTER, GColorWhite);
  word(verb, person + 1, s, sizeof(s));
  glyphs_on(ctx, serif_fit(s, SERIF_50, VERB_ROOM), s, 130, 146, CENTER, GColorYellow);
  word(verb, 0, s, sizeof(s));
  text_draw(ctx, s, F_GOTHIC_24, 130, 172, CENTER, GColorLightGray);

  // The first spot is over the time and the second under the verb. While the hand's at one of them, the other has what
  // matters more: an icon, or the second.
  bool top = a > NEAR && a < TRIG_MAX_ANGLE - NEAR, bottom = a < DEG(180) - NEAR || a > DEG(180) + NEAR;
  bool icons = top && app_icons(ctx, GPoint(130, 57), 80);
  if (bottom) {
    if (!spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 190, CENTER, INSIDE, GColorLightGray) && !top) {
      spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, 190, CENTER, INSIDE, GColorLightGray);
    }
  }
  if (top && !icons && (bottom || !spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, 66, CENTER, INSIDE, GColorLightGray))) {
    spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, 66, CENTER, INSIDE, GColorLightGray);
  }
}

const Style kConiugazione = { init, draw };
