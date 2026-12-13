import device from '../../games/ashenspire/ui/settings/deviceKeys.json' with { type: 'json' };

// Serialize the configured names once so the sync model needs no game-package dependency.
export const DeviceKeys = Object.freeze([...new Set(device.deviceKeys)]);
