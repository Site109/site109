import * as core from './core';

/* Gamepad rumble + mobile touch vibration fallback. Input marks active device; gameplay sends pulses */
export const haptics = (() => {
  let index = -1;
  let touchEnabled = false;
  let level = 0;
  let until = 0;
  let lastVibe = 0;

  return {
    use(pad: Gamepad | null) { index = pad ? pad.index : -1; },
    setTouch(enabled: boolean) { touchEnabled = enabled; },
    pulse(strong: number, weak: number, ms: number) {
      if (!core.settings.rumble) return;
      const now = performance.now();
      const strength = Math.max(strong, weak);
      // A weaker pulse never cuts off a stronger one that is still playing.
      if (now < until && strength < level) return;
      if (index >= 0) {
        const actuator = navigator.getGamepads?.()[index]?.vibrationActuator;
        if (!actuator?.playEffect) return;
        level = strength;
        until = now + ms;
        actuator.playEffect('dual-rumble', {
          duration: ms, strongMagnitude: core.clamp(strong, 0, 1), weakMagnitude: core.clamp(weak, 0, 1),
        }).catch(() => {});
        return;
      }
      if (!touchEnabled || typeof navigator.vibrate !== 'function') return;
      if (strength < 0.14 || (now - lastVibe < 45 && strength <= level)) return;
      const dur = Math.round(core.clamp(ms * (0.28 + strength * 0.28), 10, 160));
      level = strength;
      until = now + Math.max(dur, 30);
      lastVibe = now;
      try {
        navigator.vibrate(ms >= 400 ? [dur, 40, Math.round(dur * 0.7)] : dur);
      } catch { /* ignore unsupported environments */ }
    },
  };
})();
