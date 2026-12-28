#pragma once
#include "core/pictures.h"
#include "scene.h"

// How the cat moves: it breathes and its tail sways all the while, and every few seconds it does one small thing, such as flick an ear.
// `ms` is since it began, 0 for a cat at rest, and `mood` any number: another one, other things in another order.
void life(Pose *cat, CatPose pose, int ms, uint32_t mood);
