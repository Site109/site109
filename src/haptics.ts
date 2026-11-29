import * as core from './core';

/* Gamepad rumble. Input marks the controller as active; gameplay sends pulses */
export const haptics = (() => {
  let index = -1;
  let level = 0;
  let until = 0;

  return {
    use(pad: Gamepad | null) { index = pad ? pad.index : -1; },
    pulse(strong: number, weak: number, ms: number) {
      if (index < 0 || !core.settings.rumble) return;
      const now = performance.now();
      const strength = Math.max(strong, weak);
      // A weaker pulse never cuts off a stronger one that is still playing.
      if (now < until && strength < level) return;
      const actuator = navigator.getGamepads?.()[index]?.vibrationActuator;
      if (!actuator?.playEffect) return;
      level = strength;
      until = now + ms;
      actuator.playEffect('dual-rumble', {
        duration: ms, strongMagnitude: core.clamp(strong, 0, 1), weakMagnitude: core.clamp(weak, 0, 1),
      }).catch(() => {});
    },
  };
})();
