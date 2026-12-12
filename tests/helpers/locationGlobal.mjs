// Importing this gives Studio's modules the page address they read when node loads them.
import location from '../fixtures/test-location.json' with { type: 'json' };

globalThis.location ??= location;
