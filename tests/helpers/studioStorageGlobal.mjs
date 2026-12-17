// Importing this first gives Studio's modules the browser storage they read when node loads them.
import { MemoryStorage } from './studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
