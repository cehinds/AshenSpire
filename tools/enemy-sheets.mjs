#!/usr/bin/env node
// Old name of tools/character-sheets.mjs, kept so a remembered command still works.
import { RunCli } from './character-sheets.mjs';

RunCli(process.argv.slice(2));
