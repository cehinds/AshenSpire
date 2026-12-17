// One explicit compatibility edge for the fixed-Evasion correction. Keep the
// immutable original profile and digest; only its rules are normalized on read.
import {
  hostRuntimes,
  previousRuntimes,
} from '../content/generated/runtimeHistory.js';

const PREVIOUS_RUNTIMES = new Set(previousRuntimes);
const COMPATIBLE_HOST_RUNTIMES = new Set(hostRuntimes);

export function coreEvasionCompatibleRuntime(profile, currentRuntime) {
  return COMPATIBLE_HOST_RUNTIMES.has(currentRuntime)
    && PREVIOUS_RUNTIMES.has(profile?.lock?.runtimeHash)
    && profile.lock.runtimeABI === 'ashen.runtime@1'
    && profile.lock.numericPolicy === 'ashen.adapter-numbers@1'
    && profile.lock.core === 'ashen.core@2.0.0'
    && profile.foundation?.mode === 'configured'
    && profile.modules?.effects?.fixCoreVersion === 1
    ? profile.lock.runtimeHash : currentRuntime;
}
