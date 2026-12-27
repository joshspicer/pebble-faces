#pragma once
#include <pebble.h>

// The one thing a face keeps that's too long for a slot (data.h): a chart (chart.h) or a stack of cards (cards.h), kept in persistent
// storage. The phone makes it, headed by four bytes that tell it from another, so it's only sent when it's new (core/js/phone.js).
#define LARGE_LEN 2048

void large_load(void);
// Stores the one a message has; true if it had one.
bool large_receive(DictionaryIterator *iter);
uint32_t large_id(void); // 0 for none
const uint8_t *large_bytes(int *len); // what comes after its head; always ends in a zero, not counted
