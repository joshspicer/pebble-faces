#include "large.h"

#define PART PERSIST_DATA_MAX_LENGTH
#define PARTS (LARGE_LEN / PART)
#define KEY(i) (0x63680000 + (i)) // clear of the message keys, which data.c keeps the slots under
#define HEAD 4

static uint8_t s_bytes[LARGE_LEN + 1];
static int s_len;

void large_load(void) {
  s_len = 0;
  for (int i = 0; i < PARTS && persist_exists(KEY(i)); i++) {
    int got = persist_read_data(KEY(i), s_bytes + s_len, PART);
    if (got > 0) s_len += got;
    if (got < PART) break;
  }
  s_bytes[s_len] = 0;
}

bool large_receive(DictionaryIterator *iter) {
  Tuple *t = dict_find(iter, MESSAGE_KEY_LARGE);
  if (!t || t->type != TUPLE_BYTE_ARRAY || t->length < HEAD || t->length > LARGE_LEN) return false;
  s_len = t->length;
  memcpy(s_bytes, t->value->data, s_len);
  s_bytes[s_len] = 0;
  for (int i = 0; i < PARTS; i++) {
    int left = s_len - i * PART;
    if (left > 0) persist_write_data(KEY(i), s_bytes + i * PART, left < PART ? left : PART);
    else persist_delete(KEY(i));
  }
  return true;
}

uint32_t large_id(void) {
  return s_len < HEAD ? 0 : (uint32_t)s_bytes[0] << 24 | s_bytes[1] << 16 | s_bytes[2] << 8 | s_bytes[3];
}

const uint8_t *large_bytes(int *len) {
  *len = s_len < HEAD ? 0 : s_len - HEAD;
  return s_len < HEAD ? s_bytes + s_len : s_bytes + HEAD;
}
