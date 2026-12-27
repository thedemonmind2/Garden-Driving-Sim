export type VehicleId = 'f1' | 'swift' | 'fortuner' | 'bullet' | 'bicycle' | 'tractor';

export type GameMode = 'free_drive' | 'practice' | 'time_trial' | 'vehicle_testing' | 'race';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type WeatherPreset = 'sunny' | 'golden_hour' | 'cloudy' | 'overcast' | 'night';

export type TransmissionMode = 'auto' | 'manual';

export interface DriverAssists {
  abs: boolean;
  tc: boolean;
  esc: boolean;
  steeringAssist: boolean;
}

export type CameraMode = 'chase' | 'close' | 'cockpit';

export interface WheelSpec {
  name: string;
  isFront: boolean;
  isSteerable: boolean;
  isDriven: boolean;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  radius: number;
  width: number;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  category: string;
  description: string;
  twoWheeler: boolean;
  mass: number;
  chassisSize: { x: number; y: number; z: number };
  chassisOffsetY: number;
  maxSpeedKmh: number;
  engineForce: number;
  brakeForce: number;
  reverseForce: number;
  maxSteerAngle: number;
  steerSpeed: number;
  steerSensitivity: number;
  suspensionRestLength: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  downforceCoeff: number;
  lateralGrip: number;
  dragCoeff: number;
  rollingResistance: number;
  leanAngleMax: number;
  gears: number;
  maxRpm: number;
  idleRpm: number;
  engineType: 'f1' | 'sedan' | 'suv' | 'thumper' | 'bicycle' | 'tractor';
  cockpitOffset: { x: number; y: number; z: number };
  cameraDistance: number;
  cameraHeight: number;
  stats: {
    topSpeed: number; // 0-100
    acceleration: number; // 0-100
    handling: number; // 0-100
    braking: number; // 0-100
  };
  wheels: WheelSpec[];
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number; // 0 = N, -1 = R, 1..N
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1
  fuel: number; // 0..100
  damage: number; // 0..100 (0 = pristine, 100 = wrecked)
  groundedWheels: number;
  leanAngle: number;
  isDrifting: boolean;
  absActive: boolean;
  tcActive: boolean;
  escActive: boolean;
  transmissionMode: TransmissionMode;
  tyreTemp: number;
  tyreLife: number;
}

export interface LapState {
  lapNumber: number;
  currentLapMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  lapValid: boolean;
  sectorIndex: number;
  totalCheckpoints: number;
  passedCheckpoints: number;
}

export interface NetworkVehicleState {
  id: string;
  vehicleId: VehicleId;
  pos: [number, number, number];
  quat: [number, number, number, number];
  linvel: [number, number, number];
  angvel: [number, number, number];
  steer: number;
  wheelSpin: number;
}

export interface GameSettings {
  graphics: GraphicsQuality;
  weather: WeatherPreset;
  transmission: TransmissionMode;
  assists: DriverAssists;
  bloom: boolean;
  muted: boolean;
  masterVolume: number;
  showTouchControls: boolean;
  rearViewMirror: boolean;
}
