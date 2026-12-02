import { VehicleInputState } from '../physics/VehiclePhysics';

export class InputManager {
  private keys = new Set<string>();
  public touchState: VehicleInputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false
  };

  public onCameraToggle?: () => void;
  public onResetVehicle?: () => void;
  public onPauseToggle?: () => void;
  public onShiftUp?: () => void;
  public onShiftDown?: () => void;

  constructor() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (code === 'KeyC') this.onCameraToggle?.();
      if (code === 'KeyR') this.onResetVehicle?.();
      if (code === 'Escape') this.onPauseToggle?.();
      if (code === 'KeyE' || code === 'ShiftRight') this.onShiftUp?.();
      if (code === 'KeyQ' || code === 'ControlRight') this.onShiftDown?.();
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  public getVehicleInput(): VehicleInputState {
    const kbThrottle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kbBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const kbSteer = left - right; // +1 = left, -1 = right
    const kbHandbrake = this.keys.has('Space');

    return {
      throttle: Math.max(kbThrottle, this.touchState.throttle),
      brake: Math.max(kbBrake, this.touchState.brake),
      steer: Math.abs(kbSteer) > 0 ? kbSteer : this.touchState.steer,
      handbrake: kbHandbrake || this.touchState.handbrake
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}
