import { Capacitor } from '@capacitor/core';
import { Haptics as NativeHaptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

type Pulse = 'pickup' | 'place' | 'invalid' | 'clear' | 'bigClear' | 'win' | 'lose';

const VIBRATION: Record<Pulse, number | number[]> = {
  pickup: 8, place: 15, invalid: [10, 28, 10], clear: 24, bigClear: [26, 27, 33],
  win: [22, 40, 30, 35, 45], lose: [40, 30, 40],
};

export class Haptics {
  enabled = true;

  trigger(pulse: Pulse): void {
    if (this.enabled) void this.notify(pulse);
  }

  private async notify(pulse: Pulse): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      try {
        if (pulse === 'win' || pulse === 'lose' || pulse === 'invalid') {
          const type = pulse === 'win' ? NotificationType.Success : pulse === 'lose' ? NotificationType.Error : NotificationType.Warning;
          await NativeHaptics.notification({ type });
        } else {
          const style = pulse === 'bigClear' ? ImpactStyle.Heavy : pulse === 'clear' ? ImpactStyle.Medium : ImpactStyle.Light;
          await NativeHaptics.impact({ style });
        }
      } catch {
        // Haptics are optional on devices without a working plugin or vibrator.
      }
      return;
    }
    if (typeof navigator !== 'undefined') {
      try { navigator.vibrate?.(VIBRATION[pulse]); } catch { /* No vibration permission or hardware. */ }
    }
  }
}
