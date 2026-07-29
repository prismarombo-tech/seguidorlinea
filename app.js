(() => {
  "use strict";

  const canvas = document.getElementById("simCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });

  const sensorSurface = document.createElement("canvas");
  sensorSurface.width = canvas.width;
  sensorSurface.height = canvas.height;
  const sensorCtx = sensorSurface.getContext("2d", { willReadFrequently: true });

  const baseSurface = document.createElement("canvas");
  baseSurface.width = canvas.width;
  baseSurface.height = canvas.height;
  const baseCtx = baseSurface.getContext("2d");

  const ui = Object.fromEntries([
    "playerName", "playerCourse", "trackSelect", "lineMode", "connectionBadge",
    "startBtn", "stopBtn", "resetBtn", "reviewBtn", "calibrateBtn",
    "eraseCalibrationBtn", "virtualButtonBtn", "obstacleEditorBtn",
    "clearObstaclesBtn", "modeText", "timeText", "positionText", "errorText",
    "correctionText", "leftMotorText", "rightMotorText", "lineDetectedText",
    "obstacleText", "avoidanceText", "penaltyText", "progressText",
    "statusMessage", "sensorGrid", "calibrationBadge", "serialLog",
    "clearLogBtn", "recordsBody", "reloadRecordsBtn", "saveSettingsBtn",
    "restoreSettingsBtn", "trackTitle", "trackDescription", "editorOverlay",
    "batteryText", "averageErrorText", "lineLossText", "oscillationText",
    "diagnosticMessage", "stabilityBadge", "applyRealismBtn", "randomizeRobotBtn",
    "resultModal", "resultTitle", "resultTime", "resultRecord", "resultPosition",
    "resultGeneral", "resultScore", "resultLosses", "resultOscillations",
    "resultPenalties", "resultAdvice", "closeResultBtn", "retryResultBtn",
    "welcomeScreen", "enterSimulatorBtn"
  ].map(id => [id, document.getElementById(id)]));

  const CONFIG_IDS = [
    "kp", "ki", "kd", "startSpeed", "baseSpeed", "maxSpeed",
    "maxCorrection", "searchSpeed", "testSpeed", "rampTimeMs",
    "lineThreshold", "serialIntervalMs", "calibrationTimeMs",
    "invertCorrection", "invertSensorDirection", "physicalButtonEnabled",
    "buttonDebounceMs", "obstacleAction", "avoidanceDirection",
    "obstacleConfirmMs", "avoidReverseSpeed", "avoidTurnSpeed",
    "avoidForwardSpeed", "avoidFindLineSpeed", "avoidBrakeMs",
    "avoidReverseMs", "avoidTurnMs", "avoidMoveOutMs", "avoidPassMs",
    "avoidFindLineTimeoutMs", "avoidLineConfirmMs", "realismPreset",
    "motorMismatch", "sensorNoise", "motorResponseMs", "batteryPercent",
    "gripPercent", "sensorLagMs", "controlJitterMs", "motorDeadZone"
  ];

  for (const id of CONFIG_IDS) ui[id] = document.getElementById(id);

  const STORAGE = {
    config: "prisma-simulator-config-v4",
    calibration: "prisma-simulator-calibration-v4",
    obstacles: "prisma-simulator-obstacles-v4",
    hardware: "prisma-simulator-hardware-v4"
  };

  const MODE = Object.freeze({
    STOPPED: "stopped",
    REVIEW: "review",
    CALIBRATION: "calibration",
    TEST: "test",
    FOLLOWING: "following",
    AVOIDING: "avoiding",
    FINISHED: "finished"
  });

  const AVOID = Object.freeze({
    IDLE: "idle",
    BRAKE: "brake",
    REVERSE: "reverse",
    TURN_OUT: "turn_out",
    MOVE_OUT: "move_out",
    TURN_PARALLEL: "turn_parallel",
    PASS_OBJECT: "pass_object",
    TURN_TO_LINE: "turn_to_line",
    FIND_LINE: "find_line",
    ALIGN: "align",
    COMPLETE: "complete"
  });

  const DEFAULT_CONFIG = Object.freeze({
    kp: 0.018,
    ki: 0,
    kd: 0.055,
    startSpeed: 32,
    baseSpeed: 52,
    maxSpeed: 82,
    maxCorrection: 60,
    searchSpeed: 38,
    testSpeed: 50,
    rampTimeMs: 1400,
    lineThreshold: 250,
    serialIntervalMs: 250,
    calibrationTimeMs: 3000,
    invertCorrection: false,
    invertSensorDirection: false,
    physicalButtonEnabled: true,
    buttonDebounceMs: 70,
    obstacleAction: 2,
    avoidanceDirection: 2,
    obstacleConfirmMs: 80,
    avoidReverseSpeed: 35,
    avoidTurnSpeed: 44,
    avoidForwardSpeed: 40,
    avoidFindLineSpeed: 30,
    avoidBrakeMs: 120,
    avoidReverseMs: 280,
    avoidTurnMs: 470,
    avoidMoveOutMs: 520,
    avoidPassMs: 850,
    avoidFindLineTimeoutMs: 2800,
    avoidLineConfirmMs: 45,
    realismPreset: "realistic",
    motorMismatch: 10,
    sensorNoise: 32,
    motorResponseMs: 175,
    batteryPercent: 86,
    gripPercent: 84,
    sensorLagMs: 28,
    controlJitterMs: 4,
    motorDeadZone: 14
  });

  const SENSOR_COUNT = 8;
  const SENSOR_OFFSETS = [-29, -21, -13, -5, 5, 13, 21, 29];
  const SENSOR_FORWARD = 31;
  const ROBOT_LENGTH = 48;
  const ROBOT_WIDTH = 38;
  const WHEEL_BASE = 56;
  const MAX_FORWARD_PX_S = 215;
  const MAX_REVERSE_PX_S = 135;
  const CONTROL_PERIOD_MS = 7;
  const INTEGRAL_LIMIT = 80000;
  const TRACK_WIDTH = 10;
  const SENSOR_ACTIVE_LIMIT = 2;
  const SENSOR_SAMPLE_RADIUS = 1;
  const SPLIT_X = canvas.width / 2;
  const OFF_TRACK_LIMIT_PX = 98;
  const OFF_TRACK_STOP_MS = 650;
  const BATTERY_DRAIN_PER_SECOND = 0.035;

  const nf = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
  const tf = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const state = {
    config: { ...DEFAULT_CONFIG },
    mode: MODE.STOPPED,
    statusMessage: "Sistema listo.",
    trackIndex: 0,
    lineMode: "hybrid",
    sensorPixels: null,
    calibrated: true,
    calibration: {
      valid: true,
      min: Array(SENSOR_COUNT).fill(25),
      max: Array(SENSOR_COUNT).fill(975),
      updatedAt: Date.now()
    },
    hardware: null,
    batteryLevel: 88,
    nextControlDelayMs: CONTROL_PERIOD_MS,
    offTrackMs: 0,
    lineMissingMs: 0,
    previousLineDetected: false,
    metrics: {
      samples: 0,
      sumAbsError: 0,
      maxAbsError: 0,
      lineLosses: 0,
      lineLostMs: 0,
      oscillations: 0,
      saturationSamples: 0,
      previousCorrectionSign: 0,
      completed: false,
      failureReason: ""
    },
    calibrationElapsedMs: 0,
    elapsedMs: 0,
    modeElapsedMs: 0,
    controlAccumulatorMs: 0,
    lastReviewLogMs: 0,
    testEndMs: 0,
    finishSaved: false,
    penalties: 0,
    maxProgress: 0,
    obstacleDetected: false,
    obstacleActiveMs: 0,
    lastButtonMs: 0,
    editorEnabled: false,
    dragObstacleIndex: -1,
    dragMoved: false,
    alternateAvoidanceRight: false,
    recordsOnline: false,
    robot: {
      x: 0,
      y: 0,
      angle: 0,
      leftSpeed: 0,
      rightSpeed: 0,
      actualLeftSpeed: 0,
      actualRightSpeed: 0,
      yawRate: 0,
      lateralVelocity: 0,
      filteredRaw: Array(SENSOR_COUNT).fill(500),
      sensorReady: false,
      linePosition: 3500,
      lineDetected: false,
      sensorValues: Array(SENSOR_COUNT).fill(0),
      rawValues: Array(SENSOR_COUNT).fill(0),
      error: 0,
      previousError: 0,
      integralError: 0,
      correction: 0,
      lastSeenSide: 1,
      trail: []
    },
    avoidance: {
      phase: AVOID.IDLE,
      elapsedMs: 0,
      lineConfirmMs: 0,
      right: false
    },
    obstaclesByTrack: Array.from({ length: 13 }, () => [])
  };

  const tracks = createTracks();
  let pathSamples = [];
  let lastFrame = performance.now();

  function createTracks() {
    return [
      track("Pista 1 · Iniciación", "Curvas amplias para ajustar Kp.", [[75,350],[180,350],[285,275],[400,275],[510,360],[625,360],[750,265],[885,265],[1020,350]]),
      track("Pista 2 · Onda", "Cambios de dirección suaves y continuos.", [[75,145],[190,145],[300,245],[410,245],[520,145],[635,145],[745,275],[860,275],[1020,430]]),
      track("Pista 3 · Zigzag", "Curvas más rápidas para observar Kd.", [[75,540],[185,540],[290,420],[400,420],[505,535],[615,535],[725,380],[845,380],[1020,215]]),
      track("Pista 4 · Escalera suave", "Tramos rectos enlazados con curvas redondeadas.", [[75,570],[190,570],[265,470],[380,470],[455,340],[575,340],[650,205],[790,205],[875,120],[1020,120]]),
      track("Pista 5 · Serpiente", "Una S larga con transición de color en plena curva.", [[75,350],[175,350],[280,185],[415,185],[540,510],[690,510],[810,310],[925,310],[1020,400]]),
      track("Pista 6 · Doble retorno", "Exige recuperar la línea después de giros enlazados.", [[75,135],[195,135],[290,300],[410,300],[500,500],[620,500],[710,310],[825,310],[910,155],[1020,155]]),
      track("Pista 7 · Técnica", "Mayor variación de curvatura y rectas cortas.", [[75,570],[170,570],[250,455],[355,455],[440,255],[550,255],[640,470],[760,470],[845,250],[1020,250]]),
      track("Pista 8 · Gran onda", "Permite probar velocidad máxima y corrección.", [[75,350],[180,205],[315,205],[430,430],[555,430],[680,170],[810,170],[915,350],[1020,350]]),
      track("Pista 9 · Competencia", "Curvas alternadas y una llegada estrecha.", [[75,140],[190,140],[285,285],[405,285],[505,135],[625,135],[720,315],[835,315],[915,505],[1020,505]]),
      track("Pista 10 · Experta", "Recorrido largo para PID, búsqueda y evasión.", [[75,560],[175,560],[260,390],[370,390],[455,170],[575,170],[660,420],[780,420],[865,200],[1020,120]]),
      track("Pista 11 · Maratón de horquillas", "Pista superlarga con seis retornos, curvas de 180° y cambios repetidos entre línea negra y blanca.", [[70,90],[330,90],[620,105],[1005,90],[1030,160],[820,180],[500,160],[90,175],[70,250],[350,270],[680,245],[1015,270],[1028,350],[760,365],[420,340],[85,365],[70,445],[300,465],[640,440],[1015,465],[1028,545],[760,565],[450,540],[85,565],[70,630],[350,625],[700,640],[1020,620]]),
      track("Pista 12 · Espiral extrema", "Recorrido de resistencia que entra progresivamente hacia el centro con curvas cercanas y poco tiempo para estabilizarse.", [[70,620],[1000,620],[1030,540],[1030,100],[940,70],[120,70],[70,130],[70,520],[150,570],[900,570],[960,510],[960,150],[890,120],[190,120],[130,190],[130,470],[210,520],[830,520],[900,450],[900,210],[830,160],[250,160],[190,230],[190,420],[260,470],[770,470],[840,400],[840,260],[770,210],[310,210],[250,280],[250,370],[320,420],[710,420],[780,350],[780,310],[710,260],[370,260],[310,315],[370,370],[650,370],[710,325],[650,310],[430,310],[400,340],[540,340]]),
      track("Pista 13 · Gran final PRISMA", "Slalom vertical superlargo con horquillas sucesivas; exige un PID estable durante todo el recorrido.", [[70,620],[70,100],[145,70],[145,610],[220,640],[220,110],[295,80],[295,600],[370,635],[370,120],[445,85],[445,590],[520,630],[520,130],[595,95],[595,580],[670,625],[670,140],[745,100],[745,570],[820,620],[820,150],[895,110],[895,560],[970,610],[970,160],[1030,130]])
    ];
  }

  function track(name, description, points) {
    const startAngle = Math.atan2(points[1][1] - points[0][1], points[1][0] - points[0][0]);
    return {
      name,
      description,
      points,
      start: { x: points[0][0], y: points[0][1], angle: startAngle },
      finish: { x: points.at(-1)[0], y: points.at(-1)[1] }
    };
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function boolFrom(value) {
    return value === true || value === "1" || value === 1;
  }

  function numeric(id, fallback) {
    const value = Number(ui[id].value);
    return Number.isFinite(value) ? value : fallback;
  }

  function validateConfig(config) {
    config.kp = clamp(Number(config.kp) || 0, 0, 0.2);
    config.ki = clamp(Number(config.ki) || 0, 0, 0.01);
    config.kd = clamp(Number(config.kd) || 0, 0, 1);
    config.maxSpeed = clamp(Math.round(Number(config.maxSpeed) || 82), 20, 100);
    config.baseSpeed = clamp(Math.round(Number(config.baseSpeed) || 52), 15, config.maxSpeed);
    config.startSpeed = clamp(Math.round(Number(config.startSpeed) || 32), 0, config.baseSpeed);
    config.maxCorrection = clamp(Math.round(Number(config.maxCorrection) || 60), 5, 100);
    config.searchSpeed = clamp(Math.round(Number(config.searchSpeed) || 38), 15, config.maxSpeed);
    config.testSpeed = clamp(Math.round(Number(config.testSpeed) || 50), 15, config.maxSpeed);
    config.rampTimeMs = clamp(Math.round(Number(config.rampTimeMs) || 0), 0, 10000);
    config.lineThreshold = clamp(Math.round(Number(config.lineThreshold) || 250), 20, 1000);
    config.serialIntervalMs = clamp(Math.round(Number(config.serialIntervalMs) || 250), 50, 5000);
    config.calibrationTimeMs = clamp(Math.round(Number(config.calibrationTimeMs) || 3000), 1000, 20000);
    config.invertCorrection = boolFrom(config.invertCorrection);
    config.invertSensorDirection = boolFrom(config.invertSensorDirection);
    config.physicalButtonEnabled = boolFrom(config.physicalButtonEnabled);
    config.buttonDebounceMs = clamp(Math.round(Number(config.buttonDebounceMs) || 70), 30, 500);
    config.obstacleAction = clamp(Math.round(Number(config.obstacleAction) || 0), 0, 2);
    config.avoidanceDirection = clamp(Math.round(Number(config.avoidanceDirection) || 0), 0, 2);
    config.obstacleConfirmMs = clamp(Math.round(Number(config.obstacleConfirmMs) || 80), 20, 1000);
    config.avoidReverseSpeed = clamp(Math.round(Number(config.avoidReverseSpeed) || 35), 15, config.maxSpeed);
    config.avoidTurnSpeed = clamp(Math.round(Number(config.avoidTurnSpeed) || 44), 15, config.maxSpeed);
    config.avoidForwardSpeed = clamp(Math.round(Number(config.avoidForwardSpeed) || 40), 15, config.maxSpeed);
    config.avoidFindLineSpeed = clamp(Math.round(Number(config.avoidFindLineSpeed) || 30), 15, config.maxSpeed);
    config.avoidBrakeMs = clamp(Math.round(Number(config.avoidBrakeMs) || 120), 50, 1000);
    config.avoidReverseMs = clamp(Math.round(Number(config.avoidReverseMs) || 280), 50, 2000);
    config.avoidTurnMs = clamp(Math.round(Number(config.avoidTurnMs) || 470), 100, 2500);
    config.avoidMoveOutMs = clamp(Math.round(Number(config.avoidMoveOutMs) || 520), 100, 3000);
    config.avoidPassMs = clamp(Math.round(Number(config.avoidPassMs) || 850), 100, 5000);
    config.avoidFindLineTimeoutMs = clamp(Math.round(Number(config.avoidFindLineTimeoutMs) || 2800), 500, 10000);
    config.avoidLineConfirmMs = clamp(Math.round(Number(config.avoidLineConfirmMs) || 45), 15, 500);
    config.realismPreset = ["practice", "realistic", "challenge"].includes(config.realismPreset)
      ? config.realismPreset : "realistic";
    config.motorMismatch = clamp(Number(config.motorMismatch) || 0, 0, 25);
    config.sensorNoise = clamp(Number(config.sensorNoise) || 0, 0, 100);
    config.motorResponseMs = clamp(Number(config.motorResponseMs) || 125, 20, 500);
    config.batteryPercent = clamp(Number(config.batteryPercent) || 88, 45, 100);
    config.gripPercent = clamp(Number(config.gripPercent) || 90, 50, 100);
    config.sensorLagMs = clamp(Number(config.sensorLagMs) || 0, 0, 100);
    config.controlJitterMs = clamp(Number(config.controlJitterMs) || 0, 0, 10);
    config.motorDeadZone = clamp(Number(config.motorDeadZone) || 0, 0, 30);
    return config;
  }

  function readConfigFromUI() {
    const config = {
      kp: numeric("kp", state.config.kp),
      ki: numeric("ki", state.config.ki),
      kd: numeric("kd", state.config.kd),
      startSpeed: numeric("startSpeed", state.config.startSpeed),
      baseSpeed: numeric("baseSpeed", state.config.baseSpeed),
      maxSpeed: numeric("maxSpeed", state.config.maxSpeed),
      maxCorrection: numeric("maxCorrection", state.config.maxCorrection),
      searchSpeed: numeric("searchSpeed", state.config.searchSpeed),
      testSpeed: numeric("testSpeed", state.config.testSpeed),
      rampTimeMs: numeric("rampTimeMs", state.config.rampTimeMs),
      lineThreshold: numeric("lineThreshold", state.config.lineThreshold),
      serialIntervalMs: numeric("serialIntervalMs", state.config.serialIntervalMs),
      calibrationTimeMs: numeric("calibrationTimeMs", state.config.calibrationTimeMs),
      invertCorrection: ui.invertCorrection.value === "1",
      invertSensorDirection: ui.invertSensorDirection.value === "1",
      physicalButtonEnabled: ui.physicalButtonEnabled.value === "1",
      buttonDebounceMs: numeric("buttonDebounceMs", state.config.buttonDebounceMs),
      obstacleAction: numeric("obstacleAction", state.config.obstacleAction),
      avoidanceDirection: numeric("avoidanceDirection", state.config.avoidanceDirection),
      obstacleConfirmMs: numeric("obstacleConfirmMs", state.config.obstacleConfirmMs),
      avoidReverseSpeed: numeric("avoidReverseSpeed", state.config.avoidReverseSpeed),
      avoidTurnSpeed: numeric("avoidTurnSpeed", state.config.avoidTurnSpeed),
      avoidForwardSpeed: numeric("avoidForwardSpeed", state.config.avoidForwardSpeed),
      avoidFindLineSpeed: numeric("avoidFindLineSpeed", state.config.avoidFindLineSpeed),
      avoidBrakeMs: numeric("avoidBrakeMs", state.config.avoidBrakeMs),
      avoidReverseMs: numeric("avoidReverseMs", state.config.avoidReverseMs),
      avoidTurnMs: numeric("avoidTurnMs", state.config.avoidTurnMs),
      avoidMoveOutMs: numeric("avoidMoveOutMs", state.config.avoidMoveOutMs),
      avoidPassMs: numeric("avoidPassMs", state.config.avoidPassMs),
      avoidFindLineTimeoutMs: numeric("avoidFindLineTimeoutMs", state.config.avoidFindLineTimeoutMs),
      avoidLineConfirmMs: numeric("avoidLineConfirmMs", state.config.avoidLineConfirmMs),
      realismPreset: ui.realismPreset.value,
      motorMismatch: numeric("motorMismatch", state.config.motorMismatch),
      sensorNoise: numeric("sensorNoise", state.config.sensorNoise),
      motorResponseMs: numeric("motorResponseMs", state.config.motorResponseMs),
      batteryPercent: numeric("batteryPercent", state.config.batteryPercent),
      gripPercent: numeric("gripPercent", state.config.gripPercent),
      sensorLagMs: numeric("sensorLagMs", state.config.sensorLagMs),
      controlJitterMs: numeric("controlJitterMs", state.config.controlJitterMs),
      motorDeadZone: numeric("motorDeadZone", state.config.motorDeadZone)
    };
    return validateConfig(config);
  }

  function writeConfigToUI(config) {
    for (const id of CONFIG_IDS) {
      if (!(id in config)) continue;
      const value = config[id];
      if (typeof value === "boolean") ui[id].value = value ? "1" : "0";
      else ui[id].value = String(value);
    }
  }

  function loadPersistentState() {
    try {
      const storedConfig = JSON.parse(localStorage.getItem(STORAGE.config) || "null");
      if (storedConfig) state.config = validateConfig({ ...DEFAULT_CONFIG, ...storedConfig });
    } catch {
      state.config = { ...DEFAULT_CONFIG };
    }

    try {
      const storedCalibration = JSON.parse(localStorage.getItem(STORAGE.calibration) || "null");
      if (storedCalibration && storedCalibration.valid) {
        state.calibration = normalizeCalibration(storedCalibration);
        state.calibrated = true;
      } else if (storedCalibration && storedCalibration.valid === false) {
        state.calibration = normalizeCalibration(storedCalibration);
        state.calibrated = false;
      } else {
        saveFactoryCalibration();
      }
    } catch {
      saveFactoryCalibration();
    }

    try {
      const storedHardware = JSON.parse(localStorage.getItem(STORAGE.hardware) || "null");
      state.hardware = storedHardware && storedHardware.sensorGain ? storedHardware : createHardwareProfile();
    } catch {
      state.hardware = createHardwareProfile();
    }

    try {
      const obstacles = JSON.parse(localStorage.getItem(STORAGE.obstacles) || "null");
      if (Array.isArray(obstacles)) {
        state.obstaclesByTrack = Array.from(
          { length: 13 },
          (_, index) => Array.isArray(obstacles[index]) ? obstacles[index] : []
        );
      }
    } catch {
      state.obstaclesByTrack = Array.from({ length: 13 }, () => []);
    }
  }

  function normalizeCalibration(value) {
    const min = Array.isArray(value.min) ? value.min.slice(0, SENSOR_COUNT) : Array(SENSOR_COUNT).fill(Number(value.min) || 25);
    const max = Array.isArray(value.max) ? value.max.slice(0, SENSOR_COUNT) : Array(SENSOR_COUNT).fill(Number(value.max) || 975);
    while (min.length < SENSOR_COUNT) min.push(25);
    while (max.length < SENSOR_COUNT) max.push(975);
    return { ...value, min, max };
  }

  function saveFactoryCalibration() {
    state.calibration = {
      valid: true,
      min: Array(SENSOR_COUNT).fill(25),
      max: Array(SENSOR_COUNT).fill(975),
      updatedAt: Date.now(),
      source: "factory"
    };
    state.calibrated = true;
    localStorage.setItem(STORAGE.calibration, JSON.stringify(state.calibration));
  }

  function gaussianNoise() {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function createHardwareProfile() {
    const mismatch = (state.config?.motorMismatch ?? DEFAULT_CONFIG.motorMismatch) / 100;
    const half = mismatch / 2;
    const profile = {
      id: Math.random().toString(36).slice(2, 8).toUpperCase(),
      motorMismatch: state.config?.motorMismatch ?? DEFAULT_CONFIG.motorMismatch,
      leftGain: 1 + (Math.random() * 2 - 1) * half,
      rightGain: 1 + (Math.random() * 2 - 1) * half,
      chassisBias: (Math.random() * 2 - 1) * mismatch * 0.48,
      sensorArrayOffset: (Math.random() * 2 - 1) * 1.8,
      sensorSkew: (Math.random() * 2 - 1) * 0.025,
      wheelDragLeft: 0.965 + Math.random() * 0.035,
      wheelDragRight: 0.965 + Math.random() * 0.035,
      floorPhase: Math.random() * Math.PI * 2,
      sensorGain: Array.from({ length: SENSOR_COUNT }, () => 0.91 + Math.random() * 0.18),
      sensorOffset: Array.from({ length: SENSOR_COUNT }, () => -28 + Math.random() * 56)
    };
    localStorage.setItem(STORAGE.hardware, JSON.stringify(profile));
    return profile;
  }

  function randomizeRobot() {
    stopRobot("Se generó otro robot virtual. Conviene volver a calibrar los sensores.");
    state.hardware = createHardwareProfile();
    state.calibrated = false;
    state.calibration = { valid: false, min: Array(SENSOR_COUNT).fill(1000), max: Array(SENSOR_COUNT).fill(0), updatedAt: Date.now() };
    localStorage.setItem(STORAGE.calibration, JSON.stringify(state.calibration));
    logSerial("ROBOT", `Nuevo robot ${state.hardware.id}: motores y sensores cambiaron.`);
  }

  function saveSettings() {
    stopRobot("Configuración guardada. Motores apagados.");
    const previousMismatch = state.config.motorMismatch;
    state.config = readConfigFromUI();
    localStorage.setItem(STORAGE.config, JSON.stringify(state.config));
    writeConfigToUI(state.config);
    state.batteryLevel = state.config.batteryPercent;
    if (!state.hardware || Math.abs(previousMismatch - state.config.motorMismatch) > 0.01) {
      state.hardware = createHardwareProfile();
      state.calibrated = false;
      logSerial("ROBOT", "Cambió la diferencia entre motores; se creó un nuevo perfil y se requiere calibración.");
    }
    logSerial("CONFIG", "Ajustes guardados; usa el mismo robot para comparar intentos.");
  }

  function applyRealismPreset() {
    const preset = ui.realismPreset.value;
    const values = {
      practice: { motorMismatch: 5, sensorNoise: 16, motorResponseMs: 105, batteryPercent: 96, gripPercent: 94, sensorLagMs: 14, controlJitterMs: 1.5, motorDeadZone: 9 },
      realistic: { motorMismatch: 10, sensorNoise: 32, motorResponseMs: 175, batteryPercent: 86, gripPercent: 84, sensorLagMs: 28, controlJitterMs: 4, motorDeadZone: 14 },
      challenge: { motorMismatch: 16, sensorNoise: 55, motorResponseMs: 245, batteryPercent: 70, gripPercent: 72, sensorLagMs: 45, controlJitterMs: 7, motorDeadZone: 19 }
    }[preset];
    for (const [key, value] of Object.entries(values)) ui[key].value = String(value);
    setStatus("Nivel de realismo aplicado. Guarda la configuración para usarlo.");
  }

  function restoreSettings() {
    stopRobot("Valores iniciales restaurados.");
    state.config = { ...DEFAULT_CONFIG };
    writeConfigToUI(state.config);
    state.hardware = createHardwareProfile();
    state.batteryLevel = state.config.batteryPercent;
    localStorage.setItem(STORAGE.config, JSON.stringify(state.config));
    logSerial("CONFIG", "Valores iniciales y robot realista cargados.");
  }

  function saveObstacles() {
    localStorage.setItem(STORAGE.obstacles, JSON.stringify(state.obstaclesByTrack));
  }

  function populateTracks() {
    ui.trackSelect.textContent = "";
    tracks.forEach((item, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = item.name;
      ui.trackSelect.appendChild(option);
    });
  }

  function buildSensorPanel() {
    ui.sensorGrid.textContent = "";
    for (let i = 0; i < SENSOR_COUNT; i++) {
      const item = document.createElement("div");
      item.className = "sensor";
      item.innerHTML = `<span>S${i + 1}</span><div class="sensor-bar"><div id="sensorFill${i}" class="sensor-fill"></div></div><span id="sensorValue${i}" class="sensor-value">0</span>`;
      ui.sensorGrid.appendChild(item);
    }
  }

  function traceSmoothPath(context, points) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length - 1; i++) {
      const midpointX = (points[i][0] + points[i + 1][0]) / 2;
      const midpointY = (points[i][1] + points[i + 1][1]) / 2;
      context.quadraticCurveTo(points[i][0], points[i][1], midpointX, midpointY);
    }
    context.lineTo(points.at(-1)[0], points.at(-1)[1]);
  }

  function drawTrackStroke(context, points, color, clipX0, clipX1) {
    context.save();
    context.beginPath();
    context.rect(clipX0, 0, clipX1 - clipX0, canvas.height);
    context.clip();
    context.strokeStyle = color;
    context.lineWidth = TRACK_WIDTH;
    context.lineCap = "round";
    context.lineJoin = "round";
    traceSmoothPath(context, points);
    context.stroke();
    context.restore();
  }

  function applyLineImperfections(context, points) {
    const samples = samplePolyline(points, clamp(Math.ceil(polylineLength(points) / 7), 360, 1200));
    context.save();
    for (let i = 17; i < samples.length - 12; i += 19) {
      const sample = samples[i];
      const next = samples[Math.min(i + 1, samples.length - 1)];
      const angle = Math.atan2(next.y - sample.y, next.x - sample.x);
      const side = Math.sin(i * 1.73) > 0 ? 1 : -1;
      const offset = side * (TRACK_WIDTH * 0.24);
      const x = sample.x - Math.sin(angle) * offset;
      const y = sample.y + Math.cos(angle) * offset;
      const background = state.lineMode === "black"
        ? "#ffffff"
        : state.lineMode === "white"
          ? "#000000"
          : (x < SPLIT_X ? "#ffffff" : "#000000");
      context.fillStyle = background;
      context.globalAlpha = 0.34 + (i % 3) * 0.13;
      context.beginPath();
      context.ellipse(x, y, 1.2 + (i % 2) * 0.7, 0.8, angle, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function rebuildTrackSurfaces() {
    const current = tracks[state.trackIndex];
    state.lineMode = ui.lineMode.value;

    sensorCtx.clearRect(0, 0, canvas.width, canvas.height);
    baseCtx.clearRect(0, 0, canvas.width, canvas.height);

    if (state.lineMode === "black") {
      sensorCtx.fillStyle = "#ffffff";
      sensorCtx.fillRect(0, 0, canvas.width, canvas.height);
      drawTrackStroke(sensorCtx, current.points, "#000000", 0, canvas.width);
    } else if (state.lineMode === "white") {
      sensorCtx.fillStyle = "#000000";
      sensorCtx.fillRect(0, 0, canvas.width, canvas.height);
      drawTrackStroke(sensorCtx, current.points, "#ffffff", 0, canvas.width);
    } else {
      sensorCtx.fillStyle = "#ffffff";
      sensorCtx.fillRect(0, 0, SPLIT_X, canvas.height);
      sensorCtx.fillStyle = "#000000";
      sensorCtx.fillRect(SPLIT_X, 0, canvas.width - SPLIT_X, canvas.height);
      drawTrackStroke(sensorCtx, current.points, "#000000", 0, SPLIT_X + 1);
      drawTrackStroke(sensorCtx, current.points, "#ffffff", SPLIT_X - 1, canvas.width);
    }

    applyLineImperfections(sensorCtx, current.points);
    baseCtx.drawImage(sensorSurface, 0, 0);
    drawDecorations(baseCtx);
    state.sensorPixels = sensorCtx.getImageData(0, 0, canvas.width, canvas.height).data;
    pathSamples = samplePolyline(
      current.points,
      clamp(Math.ceil(polylineLength(current.points) / 3.2), 520, 2600)
    );

    ui.trackTitle.textContent = current.name;
    const modeText = state.lineMode === "hybrid"
      ? "Línea negra + línea blanca con cambio automático"
      : state.lineMode === "black" ? "Línea negra sobre fondo blanco" : "Línea blanca sobre fondo negro";
    ui.trackDescription.textContent = `${current.description} · ${modeText}`;
  }

  function drawDecorations(context) {
    context.save();
    context.globalAlpha = 0.13;
    context.strokeStyle = state.lineMode === "white" ? "#cbd5e1" : "#64748b";
    context.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 50) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, canvas.height); context.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 50) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke();
    }
    context.restore();

    if (state.lineMode === "hybrid") {
      context.save();
      context.strokeStyle = "#fbbf24";
      context.setLineDash([10, 8]);
      context.lineWidth = 3;
      context.beginPath(); context.moveTo(SPLIT_X, 0); context.lineTo(SPLIT_X, canvas.height); context.stroke();
      context.setLineDash([]);
      context.font = "700 16px Segoe UI";
      context.fillStyle = "#334155";
      context.fillText("LÍNEA NEGRA", 24, 32);
      context.fillStyle = "#e2e8f0";
      context.fillText("LÍNEA BLANCA", SPLIT_X + 24, 32);
      context.restore();
    }

    drawStartMarker(context, tracks[state.trackIndex].start);
    drawFinishMarker(context, tracks[state.trackIndex].finish);
  }

  function drawStartMarker(context, start) {
    context.save();
    context.translate(start.x, start.y);
    context.rotate(start.angle);
    context.fillStyle = "#38bdf8";
    context.beginPath();
    context.moveTo(-24, -36);
    context.lineTo(26, 0);
    context.lineTo(-24, 36);
    context.closePath();
    context.globalAlpha = 0.72;
    context.fill();
    context.restore();
  }

  function drawFinishMarker(context, finish) {
    const x = finish.x - 18;
    const y = finish.y - 45;
    const w = 36;
    const h = 90;
    context.save();
    context.fillStyle = "#22c55e";
    context.fillRect(x - 4, y - 4, w + 8, h + 8);
    const cellW = w / 2;
    const cellH = h / 10;
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 2; col++) {
        context.fillStyle = (row + col) % 2 === 0 ? "#ffffff" : "#111827";
        context.fillRect(x + col * cellW, y + row * cellH, cellW, cellH);
      }
    }
    context.restore();
  }

  function polylineLength(points) {
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      total += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    }
    return total;
  }

  function samplePolyline(points, count) {
    const lengths = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1][0] - points[i][0];
      const dy = points[i + 1][1] - points[i][1];
      const length = Math.hypot(dx, dy);
      lengths.push(length);
      total += length;
    }
    const samples = [];
    for (let i = 0; i < count; i++) {
      const target = total * (i / (count - 1));
      let accumulated = 0;
      for (let segment = 0; segment < lengths.length; segment++) {
        if (accumulated + lengths[segment] >= target || segment === lengths.length - 1) {
          const t = lengths[segment] === 0 ? 0 : (target - accumulated) / lengths[segment];
          samples.push({
            x: points[segment][0] + (points[segment + 1][0] - points[segment][0]) * t,
            y: points[segment][1] + (points[segment + 1][1] - points[segment][1]) * t,
            progress: i / (count - 1)
          });
          break;
        }
        accumulated += lengths[segment];
      }
    }
    return samples;
  }

  function resetRobot(message = "Robot reiniciado. Motores apagados.") {
    const start = tracks[state.trackIndex].start;
    stopMotorOutputs();
    state.mode = MODE.STOPPED;
    state.elapsedMs = 0;
    state.modeElapsedMs = 0;
    state.controlAccumulatorMs = 0;
    state.penalties = 0;
    state.maxProgress = 0;
    state.finishSaved = false;
    state.obstacleDetected = false;
    state.batteryLevel = state.config.batteryPercent;
    state.nextControlDelayMs = CONTROL_PERIOD_MS;
    state.offTrackMs = 0;
    state.lineMissingMs = 0;
    state.previousLineDetected = false;
    state.metrics = {
      samples: 0,
      sumAbsError: 0,
      maxAbsError: 0,
      lineLosses: 0,
      lineLostMs: 0,
      oscillations: 0,
      saturationSamples: 0,
      previousCorrectionSign: 0,
      completed: false,
      failureReason: ""
    };
    state.obstacleActiveMs = 0;
    state.robot.x = start.x;
    state.robot.y = start.y;
    state.robot.angle = start.angle;
    state.robot.linePosition = 3500;
    state.robot.lineDetected = false;
    state.robot.sensorValues.fill(0);
    state.robot.rawValues.fill(0);
    state.robot.filteredRaw.fill(500);
    state.robot.sensorReady = false;
    state.robot.actualLeftSpeed = 0;
    state.robot.actualRightSpeed = 0;
    state.robot.yawRate = 0;
    state.robot.lateralVelocity = 0;
    state.robot.error = 0;
    state.robot.previousError = 0;
    state.robot.integralError = 0;
    state.robot.correction = 0;
    state.robot.lastSeenSide = 1;
    state.robot.trail.length = 0;
    state.avoidance.phase = AVOID.IDLE;
    state.avoidance.elapsedMs = 0;
    state.avoidance.lineConfirmMs = 0;
    setStatus(message);
    if (ui.stabilityBadge && ui.diagnosticMessage) {
      ui.stabilityBadge.textContent = "Sin intento";
      ui.stabilityBadge.className = "badge neutral";
      ui.diagnosticMessage.textContent = "Inicia una prueba. Cambia una sola variable y compara estabilidad, oscilación y pérdidas de línea.";
    }
    readSensors();
  }

  function stopMotorOutputs() {
    state.robot.leftSpeed = 0;
    state.robot.rightSpeed = 0;
    state.robot.actualLeftSpeed = 0;
    state.robot.actualRightSpeed = 0;
    state.robot.yawRate = 0;
    state.robot.lateralVelocity = 0;
  }

  function stopRobot(message) {
    stopMotorOutputs();
    state.mode = MODE.STOPPED;
    state.modeElapsedMs = 0;
    state.avoidance.phase = AVOID.IDLE;
    state.obstacleActiveMs = 0;
    state.robot.integralError = 0;
    state.robot.error = 0;
    state.robot.previousError = 0;
    state.robot.correction = 0;
    setStatus(message);
  }

  function setStatus(message) {
    state.statusMessage = message;
  }

  function startFollower() {
    state.config = readConfigFromUI();
    if (!state.hardware || Math.abs((state.hardware.motorMismatch ?? -1) - state.config.motorMismatch) > 0.01) {
      state.hardware = createHardwareProfile();
      state.calibrated = false;
      localStorage.setItem(STORAGE.calibration, JSON.stringify({ valid: false, min: Array(SENSOR_COUNT).fill(1000), max: Array(SENSOR_COUNT).fill(0) }));
    }
    if (!state.calibrated) {
      stopRobot("No se puede iniciar: primero calibra los sensores virtuales.");
      return;
    }
    resetRobot("Preparando una nueva salida...");
    readSensors();
    updateObstacleDetection(0);
    if (state.obstacleDetected && state.config.obstacleAction !== 0) {
      stopRobot("No se puede iniciar: hay un obstáculo frente al robot.");
      return;
    }
    state.mode = MODE.FOLLOWING;
    state.modeElapsedMs = 0;
    state.controlAccumulatorMs = CONTROL_PERIOD_MS;
    state.elapsedMs = 0;
    state.penalties = 0;
    state.maxProgress = 0;
    state.finishSaved = false;
    state.robot.integralError = 0;
    state.robot.previousError = 0;
    state.robot.correction = 0;
    state.robot.lastSeenSide = 1;
    state.robot.trail.length = 0;
    setStatus("Seguidor iniciado.");
    logSerial("MODO", "Seguidor activo.");
  }

  function startReview() {
    state.config = readConfigFromUI();
    if (state.mode === MODE.REVIEW) {
      stopRobot("Revisión detenida. Motores apagados.");
      ui.reviewBtn.textContent = "Revisión";
      return;
    }
    stopMotorOutputs();
    state.mode = MODE.REVIEW;
    state.modeElapsedMs = 0;
    state.lastReviewLogMs = -Infinity;
    setStatus("Revisión activa. Motores apagados.");
    ui.reviewBtn.textContent = "Detener revisión";
    logSerial("MODO", "Revisión de sensores activada.");
  }

  function startCalibration() {
    state.config = readConfigFromUI();
    stopMotorOutputs();
    state.mode = MODE.CALIBRATION;
    state.calibrationElapsedMs = 0;
    state.modeElapsedMs = 0;
    state.calibrated = false;
    state.calibration = { valid: false, min: Array(SENSOR_COUNT).fill(1000), max: Array(SENSOR_COUNT).fill(0), updatedAt: Date.now() };
    setStatus("Calibrando referencias reales de cada sensor...");
    logSerial("CAL", "Inicio de calibración virtual.");
  }

  function eraseCalibration() {
    stopRobot("Calibración borrada. Debes calibrar antes de iniciar.");
    state.calibration = { valid: false, min: Array(SENSOR_COUNT).fill(1000), max: Array(SENSOR_COUNT).fill(0), updatedAt: Date.now() };
    state.calibrated = false;
    localStorage.setItem(STORAGE.calibration, JSON.stringify(state.calibration));
    logSerial("CAL", "Calibración eliminada.");
  }

  function processCalibration(dtMs) {
    state.calibrationElapsedMs += dtMs;
    const percent = clamp(state.calibrationElapsedMs / state.config.calibrationTimeMs, 0, 1);
    setStatus(`Calibrando sensores: ${Math.round(percent * 100)} %`);

    for (let i = 0; i < SENSOR_COUNT; i++) {
      const phase = percent * Math.PI * 10 + i * 0.7;
      const reference = (Math.sin(phase) * 0.5 + 0.5) * 1000;
      const measured = applySensorHardware(reference, i, true);
      state.calibration.min[i] = Math.min(state.calibration.min[i], measured);
      state.calibration.max[i] = Math.max(state.calibration.max[i], measured);
      state.robot.rawValues[i] = measured;
      const span = Math.max(1, state.calibration.max[i] - state.calibration.min[i]);
      state.robot.sensorValues[i] = clamp((measured - state.calibration.min[i]) * 1000 / span, 0, 1000);
    }

    if (state.calibrationElapsedMs >= state.config.calibrationTimeMs) {
      const useful = state.calibration.min.filter((minimum, i) => state.calibration.max[i] - minimum >= 500).length;
      state.calibration.valid = useful >= 6;
      state.calibration.updatedAt = Date.now();
      state.calibration.source = "manual-virtual";
      state.calibrated = state.calibration.valid;
      localStorage.setItem(STORAGE.calibration, JSON.stringify(state.calibration));
      stopRobot(state.calibrated
        ? `Calibración terminada y guardada. Sensores útiles: ${useful}/8.`
        : `Calibración insuficiente. Sensores útiles: ${useful}/8.`);
      logSerial("CAL", `Calibración guardada: ${useful}/8 sensores útiles.`);
    }
  }

  function startMotorTest(direction) {
    state.config = readConfigFromUI();
    stopMotorOutputs();
    state.mode = MODE.TEST;
    state.modeElapsedMs = 0;
    state.testEndMs = 1200;
    const speed = state.config.testSpeed;
    if (direction === "forward") setMotorSpeeds(speed, speed, "Prueba: adelante");
    else if (direction === "back") setMotorSpeeds(-speed, -speed, "Prueba: atrás");
    else if (direction === "left") setMotorSpeeds(-speed, speed, "Prueba: izquierda");
    else if (direction === "right") setMotorSpeeds(speed, -speed, "Prueba: derecha");
    else stopRobot("Prueba desconocida.");
  }

  function setMotorSpeeds(left, right, message) {
    state.robot.leftSpeed = clamp(left, -100, 100);
    state.robot.rightSpeed = clamp(right, -100, 100);
    if (message) setStatus(message);
  }

  function processMotorTest(dtMs) {
    state.testEndMs -= dtMs;
    updateObstacleDetection(dtMs);
    if (state.obstacleDetected && state.config.obstacleAction !== 0) {
      stopRobot("Obstáculo detectado durante la prueba de motores.");
      state.penalties += 1;
      return;
    }
    if (state.testEndMs <= 0) stopRobot("Prueba terminada. Motores apagados.");
  }

  function localToWorld(forward, lateral) {
    const r = state.robot;
    return {
      x: r.x + Math.cos(r.angle) * forward - Math.sin(r.angle) * lateral,
      y: r.y + Math.sin(r.angle) * forward + Math.cos(r.angle) * lateral
    };
  }

  function sampleBrightness(x, y) {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height || !state.sensorPixels) return 500;
    let total = 0;
    let count = 0;
    for (let oy = -SENSOR_SAMPLE_RADIUS; oy <= SENSOR_SAMPLE_RADIUS; oy++) {
      for (let ox = -SENSOR_SAMPLE_RADIUS; ox <= SENSOR_SAMPLE_RADIUS; ox++) {
        if (Math.abs(ox) + Math.abs(oy) > SENSOR_SAMPLE_RADIUS + 0.1) continue;
        const sx = clamp(px + ox, 0, canvas.width - 1);
        const sy = clamp(py + oy, 0, canvas.height - 1);
        const index = (sy * canvas.width + sx) * 4;
        total += (state.sensorPixels[index] + state.sensorPixels[index + 1] + state.sensorPixels[index + 2]) / 3;
        count += 1;
      }
    }
    return (total / Math.max(1, count)) / 255 * 1000;
  }

  function applySensorHardware(ideal, index, duringCalibration = false) {
    const profile = state.hardware || createHardwareProfile();
    const noiseScale = duringCalibration ? state.config.sensorNoise * 0.55 : state.config.sensorNoise;
    const ambient = Math.sin((state.robot.x + index * 47) * 0.013) * noiseScale * 0.18;
    return clamp(ideal * profile.sensorGain[index] + profile.sensorOffset[index] + ambient + gaussianNoise() * noiseScale, 0, 1000);
  }

  function calibratedBrightness(raw, index) {
    const min = Number(state.calibration.min[index]) || 0;
    const max = Number(state.calibration.max[index]) || 1000;
    if (max <= min + 20) return clamp(raw, 0, 1000);
    return clamp((raw - min) * 1000 / (max - min), 0, 1000);
  }

  function lineStrengthAt(rawBrightness, x, index) {
    const brightness = calibratedBrightness(rawBrightness, index);
    if (state.lineMode === "black") return 1000 - brightness;
    if (state.lineMode === "white") return brightness;
    return x < SPLIT_X ? 1000 - brightness : brightness;
  }

  function readSensors() {
    const profile = state.hardware || createHardwareProfile();
    const measuredStrengths = Array(SENSOR_COUNT).fill(0);
    const points = Array(SENSOR_COUNT);

    for (let i = 0; i < SENSOR_COUNT; i++) {
      const lateral = SENSOR_OFFSETS[i] + profile.sensorArrayOffset;
      const forward = SENSOR_FORWARD + Math.sin(profile.sensorSkew) * SENSOR_OFFSETS[i];
      const point = localToWorld(forward, lateral);
      points[i] = point;
      const idealRaw = sampleBrightness(point.x, point.y);
      const noisyRaw = applySensorHardware(idealRaw, i);
      const lag = state.config.sensorLagMs;
      const alpha = lag <= 0 ? 1 : clamp(CONTROL_PERIOD_MS / (lag + CONTROL_PERIOD_MS), 0.025, 1);
      if (!state.robot.sensorReady) state.robot.filteredRaw[i] = noisyRaw;
      else state.robot.filteredRaw[i] += (noisyRaw - state.robot.filteredRaw[i]) * alpha;
      const raw = state.robot.filteredRaw[i];
      state.robot.rawValues[i] = raw;
      measuredStrengths[i] = lineStrengthAt(raw, point.x, i);
    }

    // A cinta angosta solo puede quedar bajo uno o dos fototransistores.
    // Los demás conservan ruido de fondo, pero no se muestran como detección de línea.
    const ranked = measuredStrengths
      .map((value, index) => ({ value, index }))
      .sort((a, b) => b.value - a.value);
    const allowed = new Set(ranked.slice(0, SENSOR_ACTIVE_LIMIT).map(item => item.index));
    const suppressTo = state.config.lineThreshold * 0.42;
    for (let i = 0; i < SENSOR_COUNT; i++) {
      let value = measuredStrengths[i];
      if (!allowed.has(i) && value >= state.config.lineThreshold) {
        value = Math.min(value, suppressTo + Math.abs(gaussianNoise()) * 8);
      }
      state.robot.sensorValues[i] = clamp(value, 0, 1000);
    }

    let total = 0;
    let weighted = 0;
    let highest = 0;
    const positionFloor = state.config.lineThreshold * 0.22;
    for (let i = 0; i < SENSOR_COUNT; i++) {
      const value = state.robot.sensorValues[i];
      highest = Math.max(highest, value);
      const effective = Math.max(0, value - positionFloor);
      weighted += effective * i * 1000;
      total += effective;
    }

    state.robot.lineDetected = highest >= state.config.lineThreshold;
    if (total > 1) state.robot.linePosition = weighted / total;
    if (state.config.invertSensorDirection) state.robot.linePosition = 7000 - state.robot.linePosition;
    state.robot.error = state.robot.linePosition - 3500;

    if (state.robot.error > 80) state.robot.lastSeenSide = 1;
    else if (state.robot.error < -80) state.robot.lastSeenSide = -1;

    if ((state.mode === MODE.FOLLOWING || state.mode === MODE.AVOIDING) && state.previousLineDetected && !state.robot.lineDetected) {
      state.metrics.lineLosses += 1;
      logSerial("LINEA", `Pérdida ${state.metrics.lineLosses}: el robot dejó de detectar la pista.`);
    }
    state.previousLineDetected = state.robot.lineDetected;
    state.robot.sensorReady = true;
  }

  function searchForLine() {
    state.robot.integralError = 0;
    let direction = state.robot.lastSeenSide;
    if (state.config.invertCorrection) direction *= -1;
    if (direction > 0) setMotorSpeeds(state.config.searchSpeed, -state.config.searchSpeed);
    else setMotorSpeeds(-state.config.searchSpeed, state.config.searchSpeed);
    setStatus("Línea perdida: buscando.");
  }

  function processFollowerControl() {
    readSensors();
    if (!state.robot.lineDetected) {
      searchForLine();
      return;
    }

    state.robot.integralError = clamp(state.robot.integralError + state.robot.error, -INTEGRAL_LIMIT, INTEGRAL_LIMIT);
    const derivative = state.robot.error - state.robot.previousError;
    let correction =
      state.config.kp * state.robot.error +
      state.config.ki * state.robot.integralError +
      state.config.kd * derivative;

    const unclampedCorrection = correction;
    correction = clamp(correction, -state.config.maxCorrection, state.config.maxCorrection);
    if (state.config.invertCorrection) correction *= -1;
    state.robot.correction = correction;

    state.metrics.samples += 1;
    state.metrics.sumAbsError += Math.abs(state.robot.error);
    state.metrics.maxAbsError = Math.max(state.metrics.maxAbsError, Math.abs(state.robot.error));
    if (Math.abs(unclampedCorrection) > state.config.maxCorrection) state.metrics.saturationSamples += 1;
    const correctionSign = Math.abs(correction) < 4 ? 0 : Math.sign(correction);
    if (correctionSign && state.metrics.previousCorrectionSign && correctionSign !== state.metrics.previousCorrectionSign) {
      state.metrics.oscillations += 1;
    }
    if (correctionSign) state.metrics.previousCorrectionSign = correctionSign;

    let activeBase = state.config.baseSpeed;
    if (state.config.rampTimeMs > 0 && state.modeElapsedMs < state.config.rampTimeMs) {
      const t = state.modeElapsedMs / state.config.rampTimeMs;
      activeBase = state.config.startSpeed + (state.config.baseSpeed - state.config.startSpeed) * t;
    }

    const left = clamp(activeBase + correction, 0, state.config.maxSpeed);
    const right = clamp(activeBase - correction, 0, state.config.maxSpeed);
    setMotorSpeeds(left, right);
    state.robot.previousError = state.robot.error;
    setStatus("Siguiendo línea.");
  }

  function getObstacles() {
    return state.obstaclesByTrack[state.trackIndex];
  }

  function obstacleInFront() {
    let nearest = null;
    let nearestForward = Infinity;
    const cos = Math.cos(state.robot.angle);
    const sin = Math.sin(state.robot.angle);

    for (const obstacle of getObstacles()) {
      const dx = obstacle.x - state.robot.x;
      const dy = obstacle.y - state.robot.y;
      const forward = dx * cos + dy * sin;
      const lateral = -dx * sin + dy * cos;
      if (forward > 4 && forward < 72 + obstacle.r && Math.abs(lateral) < 23 + obstacle.r) {
        if (forward < nearestForward) {
          nearest = obstacle;
          nearestForward = forward;
        }
      }
    }
    return nearest;
  }

  function updateObstacleDetection(dtMs) {
    const obstacle = obstacleInFront();
    if (!obstacle) {
      state.obstacleDetected = false;
      state.obstacleActiveMs = 0;
      return false;
    }
    state.obstacleDetected = true;
    state.obstacleActiveMs += dtMs;
    return state.obstacleActiveMs >= state.config.obstacleConfirmMs;
  }

  function chooseAvoidanceRight() {
    if (state.config.avoidanceDirection === 0) return false;
    if (state.config.avoidanceDirection === 1) return true;
    state.alternateAvoidanceRight = !state.alternateAvoidanceRight;
    return state.alternateAvoidanceRight;
  }

  function startAvoidance() {
    state.mode = MODE.AVOIDING;
    state.avoidance.right = chooseAvoidanceRight();
    state.robot.integralError = 0;
    state.robot.previousError = 0;
    state.robot.correction = 0;
    setAvoidancePhase(AVOID.BRAKE, `Obstáculo detectado. Evasión por la ${state.avoidance.right ? "derecha" : "izquierda"}.`);
    state.penalties += 1;
    logSerial("OBS", `Evasión por ${state.avoidance.right ? "derecha" : "izquierda"}.`);
  }

  function setAvoidancePhase(phase, message) {
    state.avoidance.phase = phase;
    state.avoidance.elapsedMs = 0;
    state.avoidance.lineConfirmMs = 0;
    setStatus(message);
  }

  function turnAvoidance(right) {
    const speed = state.config.avoidTurnSpeed;
    if (right) setMotorSpeeds(speed, -speed);
    else setMotorSpeeds(-speed, speed);
  }

  function resumeFollowerAfterAvoidance() {
    state.mode = MODE.FOLLOWING;
    state.modeElapsedMs = 0;
    state.controlAccumulatorMs = CONTROL_PERIOD_MS;
    state.avoidance.phase = AVOID.IDLE;
    state.robot.integralError = 0;
    state.robot.previousError = 0;
    state.robot.correction = 0;
    state.obstacleActiveMs = 0;
    setStatus("Línea recuperada. Seguidor reactivado.");
  }

  function processAvoidance(dtMs) {
    const a = state.avoidance;
    a.elapsedMs += dtMs;

    switch (a.phase) {
      case AVOID.BRAKE:
        setMotorSpeeds(0, 0);
        if (a.elapsedMs >= state.config.avoidBrakeMs) setAvoidancePhase(AVOID.REVERSE, "Evasión: retrocediendo.");
        break;
      case AVOID.REVERSE:
        setMotorSpeeds(-state.config.avoidReverseSpeed, -state.config.avoidReverseSpeed);
        if (a.elapsedMs >= state.config.avoidReverseMs) setAvoidancePhase(AVOID.TURN_OUT, "Evasión: primer giro.");
        break;
      case AVOID.TURN_OUT:
        turnAvoidance(a.right);
        if (a.elapsedMs >= state.config.avoidTurnMs) setAvoidancePhase(AVOID.MOVE_OUT, "Evasión: separándose de la línea.");
        break;
      case AVOID.MOVE_OUT:
        setMotorSpeeds(state.config.avoidForwardSpeed, state.config.avoidForwardSpeed);
        if (a.elapsedMs >= state.config.avoidMoveOutMs) setAvoidancePhase(AVOID.TURN_PARALLEL, "Evasión: quedando paralelo.");
        break;
      case AVOID.TURN_PARALLEL:
        turnAvoidance(!a.right);
        if (a.elapsedMs >= state.config.avoidTurnMs) setAvoidancePhase(AVOID.PASS_OBJECT, "Evasión: rebasando obstáculo.");
        break;
      case AVOID.PASS_OBJECT:
        setMotorSpeeds(state.config.avoidForwardSpeed, state.config.avoidForwardSpeed);
        if (a.elapsedMs >= state.config.avoidPassMs) setAvoidancePhase(AVOID.TURN_TO_LINE, "Evasión: regresando hacia la línea.");
        break;
      case AVOID.TURN_TO_LINE:
        turnAvoidance(!a.right);
        if (a.elapsedMs >= state.config.avoidTurnMs) setAvoidancePhase(AVOID.FIND_LINE, "Evasión: buscando la línea.");
        break;
      case AVOID.FIND_LINE:
        setMotorSpeeds(state.config.avoidFindLineSpeed, state.config.avoidFindLineSpeed);
        readSensors();
        if (state.robot.lineDetected) {
          a.lineConfirmMs += dtMs;
          if (a.lineConfirmMs >= state.config.avoidLineConfirmMs) setAvoidancePhase(AVOID.ALIGN, "Línea encontrada. Alineando robot.");
        } else {
          a.lineConfirmMs = 0;
        }
        if (a.elapsedMs >= state.config.avoidFindLineTimeoutMs) {
          state.penalties += 1;
          stopRobot("Evasión cancelada: no se encontró la línea.");
        }
        break;
      case AVOID.ALIGN:
        turnAvoidance(a.right);
        if (a.elapsedMs >= Math.min(state.config.avoidTurnMs, 260)) {
          setMotorSpeeds(0, 0);
          setAvoidancePhase(AVOID.COMPLETE, "Evasión completada.");
        }
        break;
      case AVOID.COMPLETE:
        setMotorSpeeds(0, 0);
        if (a.elapsedMs >= 100) resumeFollowerAfterAvoidance();
        break;
      default:
        stopRobot("Error interno de evasión. Robot detenido.");
    }
  }

  function processObstacleSensor(dtMs) {
    const confirmed = updateObstacleDetection(dtMs);
    if (!confirmed || state.mode !== MODE.FOLLOWING) return;
    if (state.config.obstacleAction === 1) {
      state.penalties += 1;
      stopRobot("Obstáculo detectado. Robot detenido por seguridad.");
    } else if (state.config.obstacleAction === 2) {
      startAvoidance();
    }
  }

  function applyPhysics(dtSeconds) {
    const profile = state.hardware || createHardwareProfile();
    const deadZone = state.config.motorDeadZone;
    const quantize = value => Math.round(value / 2.5) * 2.5;
    const commandLeft = Math.abs(state.robot.leftSpeed) < deadZone ? 0 : quantize(state.robot.leftSpeed);
    const commandRight = Math.abs(state.robot.rightSpeed) < deadZone ? 0 : quantize(state.robot.rightSpeed);
    const batteryFactor = 0.68 + 0.32 * (state.batteryLevel / 100);

    const loadWave = Math.sin(state.robot.x * 0.017 + state.robot.y * 0.011 + profile.floorPhase);
    const targetLeft = commandLeft * profile.leftGain * profile.wheelDragLeft * batteryFactor * (1 + loadWave * 0.012);
    const targetRight = commandRight * profile.rightGain * profile.wheelDragRight * batteryFactor * (1 - loadWave * 0.012);
    const tau = state.config.motorResponseMs / 1000;
    const response = tau <= 0 ? 1 : clamp(dtSeconds / (tau + dtSeconds), 0.01, 1);

    state.robot.actualLeftSpeed += (targetLeft - state.robot.actualLeftSpeed) * response;
    state.robot.actualRightSpeed += (targetRight - state.robot.actualRightSpeed) * response;

    let left = state.robot.actualLeftSpeed >= 0
      ? state.robot.actualLeftSpeed / 100 * MAX_FORWARD_PX_S
      : state.robot.actualLeftSpeed / 100 * MAX_REVERSE_PX_S;
    let right = state.robot.actualRightSpeed >= 0
      ? state.robot.actualRightSpeed / 100 * MAX_FORWARD_PX_S
      : state.robot.actualRightSpeed / 100 * MAX_REVERSE_PX_S;

    const grip = state.config.gripPercent / 100;
    const turnDemand = Math.abs(left - right) / (MAX_FORWARD_PX_S * 1.15);
    const speedDemand = Math.abs(left + right) / (MAX_FORWARD_PX_S * 2);
    const slip = clamp((1 - grip) * (0.85 + turnDemand * 1.25 + speedDemand * 0.8), 0, 0.58);
    left *= grip;
    right *= grip;

    const linear = (left + right) / 2 * (1 - slip * 0.38);
    const steeringEfficiency = clamp(1.02 - speedDemand * 0.30 - slip * 0.25, 0.48, 1);
    let targetYawRate = (left - right) / WHEEL_BASE * steeringEfficiency;
    targetYawRate += profile.chassisBias * Math.abs(linear) / WHEEL_BASE;
    targetYawRate += loadWave * (0.018 + speedDemand * 0.024);

    // El chasis no cambia de giro instantáneamente: aparece sobrepaso y zigzagueo real.
    const yawTau = 0.075 + speedDemand * 0.19 + (1 - grip) * 0.42;
    const yawResponse = clamp(dtSeconds / (yawTau + dtSeconds), 0.012, 1);
    state.robot.yawRate += (targetYawRate - state.robot.yawRate) * yawResponse;
    state.robot.yawRate += gaussianNoise() * (0.004 + slip * 0.035);

    const targetLateral = -state.robot.yawRate * Math.abs(linear) * slip * 0.28;
    const lateralResponse = clamp(dtSeconds / (0.11 + dtSeconds), 0.015, 1);
    state.robot.lateralVelocity += (targetLateral - state.robot.lateralVelocity) * lateralResponse;

    state.robot.angle += state.robot.yawRate * dtSeconds;
    state.robot.x += (Math.cos(state.robot.angle) * linear - Math.sin(state.robot.angle) * state.robot.lateralVelocity) * dtSeconds;
    state.robot.y += (Math.sin(state.robot.angle) * linear + Math.cos(state.robot.angle) * state.robot.lateralVelocity) * dtSeconds;

    state.robot.x = clamp(state.robot.x, 12, canvas.width - 12);
    state.robot.y = clamp(state.robot.y, 12, canvas.height - 12);

    if (state.mode === MODE.FOLLOWING || state.mode === MODE.AVOIDING || state.mode === MODE.TEST) {
      const drain = BATTERY_DRAIN_PER_SECOND * dtSeconds * (0.45 + (Math.abs(commandLeft) + Math.abs(commandRight)) / 115);
      state.batteryLevel = clamp(state.batteryLevel - drain, 40, 100);
    }

    if (Math.abs(linear) > 1) {
      state.robot.trail.push({ x: state.robot.x, y: state.robot.y });
      if (state.robot.trail.length > 420) state.robot.trail.shift();
    }
  }

  function updateProgressAndFinish(dtMs = 16) {
    let nearestDistance = Infinity;
    let nearestAllowed = null;
    let nearestAllowedDistance = Infinity;
    const forwardWindow = state.maxProgress + 0.055;
    const backwardWindow = Math.max(0, state.maxProgress - 0.12);

    for (const sample of pathSamples) {
      const distance = Math.hypot(sample.x - state.robot.x, sample.y - state.robot.y);
      nearestDistance = Math.min(nearestDistance, distance);

      // En pistas largas una parte posterior puede quedar físicamente cerca de una
      // sección futura. Esta ventana evita saltos artificiales de progreso.
      if (sample.progress >= backwardWindow && sample.progress <= forwardWindow && distance < nearestAllowedDistance) {
        nearestAllowedDistance = distance;
        nearestAllowed = sample;
      }
    }

    if (nearestAllowed && nearestAllowedDistance < 95) {
      state.maxProgress = Math.max(state.maxProgress, nearestAllowed.progress);
    }

    if (state.mode === MODE.FOLLOWING || state.mode === MODE.AVOIDING) {
      if (nearestDistance > OFF_TRACK_LIMIT_PX) state.offTrackMs += dtMs;
      else state.offTrackMs = Math.max(0, state.offTrackMs - dtMs * 2);
      if (state.offTrackMs >= OFF_TRACK_STOP_MS) {
        state.penalties += 1;
        state.metrics.failureReason = "El robot se alejó demasiado de la pista.";
        stopRobot("Intento terminado: el robot se perdió fuera de la pista.");
        updateDiagnostic();
        return;
      }
    }

    const finish = tracks[state.trackIndex].finish;
    const finishDistance = Math.hypot(finish.x - state.robot.x, finish.y - state.robot.y);
    if (finishDistance < 42 && state.maxProgress > 0.93 && state.elapsedMs > 1500 && !state.finishSaved) {
      finishRace();
    }
  }

  function finishRace() {
    stopMotorOutputs();
    state.mode = MODE.FINISHED;
    state.finishSaved = true;
    state.metrics.completed = true;
    setStatus(`¡Meta alcanzada! Tiempo: ${tf.format(state.elapsedMs / 1000)} s.`);
    logSerial("META", `Tiempo ${tf.format(state.elapsedMs / 1000)} s; penalizaciones ${state.penalties}.`);
    const performance = updateDiagnostic();
    openFinishModal(performance);
    void saveCurrentRecord(performance);
  }

  function averageError() {
    return state.metrics.samples ? state.metrics.sumAbsError / state.metrics.samples : 0;
  }

  function updateDiagnostic() {
    const avg = averageError();
    const saturation = state.metrics.samples ? state.metrics.saturationSamples / state.metrics.samples : 0;
    const oscillationRate = state.metrics.samples ? state.metrics.oscillations / state.metrics.samples : 0;
    let score = clamp(100 - avg / 65 - state.metrics.lineLosses * 15 - oscillationRate * 500 - saturation * 30, 0, 100);
    if (state.metrics.failureReason) score = Math.min(score, 25);
    let badge = "En ajuste";
    let className = "badge warning";
    if (score >= 72 && state.metrics.completed) { badge = "Estable"; className = "badge ok"; }
    else if (score < 42 || state.metrics.failureReason) { badge = "Inestable"; className = "badge bad"; }
    ui.stabilityBadge.textContent = badge;
    ui.stabilityBadge.className = className;

    const hints = [];
    if (state.metrics.failureReason) hints.push(state.metrics.failureReason);
    if (state.config.kp < 0.009 && avg > 650) hints.push("La respuesta parece lenta: prueba aumentar Kp poco a poco.");
    if (oscillationRate > 0.035 || state.metrics.oscillations > 45) {
      hints.push("El robot zigzaguea: Kp puede estar alto o Kd demasiado bajo.");
    }
    if (state.config.kd > 0.18 && state.config.sensorNoise >= 20 && oscillationRate > 0.025) {
      hints.push("Kd está amplificando el ruido de los sensores; redúcelo gradualmente.");
    }
    if (saturation > 0.35) hints.push("La corrección permanece saturada: baja velocidad base o aumenta con cuidado la corrección máxima.");
    if (state.metrics.lineLosses >= 2 && state.config.baseSpeed > 52) hints.push("Hay varias pérdidas de línea: intenta primero reducir la velocidad base.");
    if (state.config.ki > 0.002 && avg > 500) hints.push("Ki puede estar acumulando demasiado error; prueba un valor menor.");
    if (!hints.length && state.metrics.completed) hints.push("El ajuste es estable. Ahora aumenta la velocidad en pasos pequeños y vuelve a comprobar.");
    if (!hints.length) hints.push("Cambia una sola variable por intento y compara error medio, oscilaciones y pérdidas de línea.");
    ui.diagnosticMessage.textContent = `Estabilidad ${Math.round(score)}/100. ${hints.join(" ")}`;
    return {
      score: Math.round(score),
      badge,
      hints,
      averageError: avg,
      saturation,
      oscillationRate,
      lineLosses: state.metrics.lineLosses,
      oscillations: state.metrics.oscillations,
      penalties: state.penalties,
      completed: state.metrics.completed
    };
  }

  function processReview(dtMs) {
    readSensors();
    state.lastReviewLogMs += dtMs;
    if (state.lastReviewLogMs >= state.config.serialIntervalMs) {
      state.lastReviewLogMs = 0;
      const values = state.robot.sensorValues.map((value, i) => `S${i + 1}=${Math.round(value)}`).join(" | ");
      logSerial("QTR", `${values} | POS=${Math.round(state.robot.linePosition)} | DETECTADA=${state.robot.lineDetected ? "SÍ" : "NO"}`);
    }
  }

  function virtualButtonPress() {
    const now = performance.now();
    state.config = readConfigFromUI();
    if (!state.config.physicalButtonEnabled) {
      setStatus("El botón físico virtual está desactivado.");
      return;
    }
    if (now - state.lastButtonMs < state.config.buttonDebounceMs) return;
    state.lastButtonMs = now;
    if (state.mode === MODE.STOPPED || state.mode === MODE.FINISHED) startFollower();
    else stopRobot("Robot detenido desde el botón físico virtual.");
  }

  function modeText() {
    const labels = {
      [MODE.STOPPED]: "Detenido",
      [MODE.REVIEW]: "Revisión de sensores",
      [MODE.CALIBRATION]: "Calibración manual",
      [MODE.TEST]: "Prueba de motores",
      [MODE.FOLLOWING]: "Seguidor activo",
      [MODE.AVOIDING]: "Evasión de obstáculo",
      [MODE.FINISHED]: "Meta alcanzada"
    };
    return labels[state.mode] || "Detenido";
  }

  function avoidanceText() {
    const labels = {
      [AVOID.IDLE]: "Inactiva",
      [AVOID.BRAKE]: "Frenando",
      [AVOID.REVERSE]: "Retrocediendo",
      [AVOID.TURN_OUT]: "Girando hacia afuera",
      [AVOID.MOVE_OUT]: "Separándose",
      [AVOID.TURN_PARALLEL]: "Alineando al obstáculo",
      [AVOID.PASS_OBJECT]: "Rebasando",
      [AVOID.TURN_TO_LINE]: "Regresando",
      [AVOID.FIND_LINE]: "Buscando línea",
      [AVOID.ALIGN]: "Alineando con pista",
      [AVOID.COMPLETE]: "Terminada"
    };
    return labels[state.avoidance.phase] || "Inactiva";
  }

  function updateUI() {
    ui.modeText.textContent = modeText();
    ui.timeText.textContent = `${tf.format(state.elapsedMs / 1000)} s`;
    ui.positionText.textContent = String(Math.round(state.robot.linePosition));
    ui.errorText.textContent = String(Math.round(state.robot.error));
    ui.correctionText.textContent = nf.format(state.robot.correction);
    ui.leftMotorText.textContent = `${Math.round(state.robot.leftSpeed)} % → ${Math.round(state.robot.actualLeftSpeed)} %`;
    ui.rightMotorText.textContent = `${Math.round(state.robot.rightSpeed)} % → ${Math.round(state.robot.actualRightSpeed)} %`;
    ui.batteryText.textContent = `${Math.round(state.batteryLevel)} %`;
    ui.averageErrorText.textContent = String(Math.round(averageError()));
    ui.lineLossText.textContent = String(state.metrics.lineLosses);
    ui.oscillationText.textContent = String(state.metrics.oscillations);
    ui.lineDetectedText.textContent = state.robot.lineDetected ? "Detectada" : "No detectada";
    ui.obstacleText.textContent = state.obstacleDetected ? "Detectado" : "Libre";
    ui.avoidanceText.textContent = avoidanceText();
    ui.penaltyText.textContent = String(state.penalties);
    ui.progressText.textContent = `${Math.round(state.maxProgress * 100)} %`;
    ui.statusMessage.textContent = state.statusMessage;

    ui.calibrationBadge.textContent = state.calibrated ? `Guardada · Robot ${state.hardware?.id || "----"}` : "Pendiente";
    ui.calibrationBadge.className = `badge ${state.calibrated ? "ok" : "bad"}`;
    ui.reviewBtn.textContent = state.mode === MODE.REVIEW ? "Detener revisión" : "Revisión";
    ui.obstacleEditorBtn.textContent = state.editorEnabled ? "Finalizar edición" : "Editar obstáculos";
    ui.editorOverlay.classList.toggle("hidden", !state.editorEnabled);

    for (let i = 0; i < SENSOR_COUNT; i++) {
      const value = Math.round(state.robot.sensorValues[i]);
      document.getElementById(`sensorValue${i}`).textContent = String(value);
      document.getElementById(`sensorFill${i}`).style.height = `${clamp(value / 10, 0, 100)}%`;
    }
  }

  function render() {
    ctx.drawImage(baseSurface, 0, 0);
    drawTrail(ctx);
    drawObstacles(ctx);
    drawRobot(ctx);
  }

  function drawTrail(context) {
    if (state.robot.trail.length < 2) return;
    context.save();
    context.strokeStyle = state.lineMode === "white" ? "rgba(56,189,248,.38)" : "rgba(14,165,233,.32)";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(state.robot.trail[0].x, state.robot.trail[0].y);
    for (const point of state.robot.trail) context.lineTo(point.x, point.y);
    context.stroke();
    context.restore();
  }

  function drawObstacles(context) {
    for (const obstacle of getObstacles()) {
      context.save();
      context.translate(obstacle.x, obstacle.y);
      context.fillStyle = "#f97316";
      context.strokeStyle = "#7c2d12";
      context.lineWidth = 4;
      context.beginPath();
      context.arc(0, 0, obstacle.r, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#fff7ed";
      context.fillRect(-obstacle.r * 0.55, -4, obstacle.r * 1.1, 8);
      context.restore();
    }
  }

  function drawRobot(context) {
    const r = state.robot;
    context.save();
    context.translate(r.x, r.y);
    context.rotate(r.angle);

    context.shadowColor = "rgba(0,0,0,.4)";
    context.shadowBlur = 10;
    context.fillStyle = "#111827";
    context.fillRect(-12, -ROBOT_WIDTH / 2 - 7, 26, 7);
    context.fillRect(-12, ROBOT_WIDTH / 2, 26, 7);
    context.shadowBlur = 0;

    const gradient = context.createLinearGradient(-ROBOT_LENGTH / 2, 0, ROBOT_LENGTH / 2, 0);
    gradient.addColorStop(0, "#1d4ed8");
    gradient.addColorStop(1, "#38bdf8");
    context.fillStyle = gradient;
    context.strokeStyle = "#082f49";
    context.lineWidth = 3;
    roundRect(context, -ROBOT_LENGTH / 2, -ROBOT_WIDTH / 2, ROBOT_LENGTH, ROBOT_WIDTH, 9);
    context.fill();
    context.stroke();

    context.fillStyle = "#34d399";
    context.beginPath();
    context.moveTo(ROBOT_LENGTH / 2 + 7, 0);
    context.lineTo(ROBOT_LENGTH / 2 - 7, -9);
    context.lineTo(ROBOT_LENGTH / 2 - 7, 9);
    context.closePath();
    context.fill();

    context.fillStyle = "#e0f2fe";
    context.font = "900 11px Segoe UI";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("PRISMA", -2, 0);

    for (let i = 0; i < SENSOR_COUNT; i++) {
      context.beginPath();
      context.arc(SENSOR_FORWARD, SENSOR_OFFSETS[i], 4.2, 0, Math.PI * 2);
      context.fillStyle = r.sensorValues[i] >= state.config.lineThreshold ? "#ef4444" : "#94a3b8";
      context.fill();
      context.strokeStyle = "#111827";
      context.lineWidth = 1;
      context.stroke();
    }

    context.restore();
  }

  function roundRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  function logSerial(tag, message) {
    const line = `[${new Date().toLocaleTimeString("es-CO")}] [${tag}] ${message}`;
    const lines = `${ui.serialLog.textContent}\n${line}`.trim().split("\n");
    ui.serialLog.textContent = lines.slice(-80).join("\n");
    ui.serialLog.scrollTop = ui.serialLog.scrollHeight;
  }

  function localRecordKey() {
    return `prisma-records-v2-${state.trackIndex + 1}-${state.lineMode}`;
  }

  function readLocalRecords() {
    try {
      const records = JSON.parse(localStorage.getItem(localRecordKey()) || "[]");
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  }

  function compareRecords(a, b) {
    return Number(a.time_ms) - Number(b.time_ms)
      || Number(a.penalties || 0) - Number(b.penalties || 0)
      || String(a.created_at || "").localeCompare(String(b.created_at || ""));
  }

  function saveLocalRecord(record) {
    const records = readLocalRecords();
    const previousBest = records.length ? [...records].sort(compareRecords)[0] : null;
    records.push(record);
    records.sort(compareRecords);
    const position = records.findIndex(item => item.attempt_id === record.attempt_id) + 1;
    const total = records.length;
    const isRecord = !previousBest || Number(record.time_ms) < Number(previousBest.time_ms);
    const tiedRecord = Boolean(previousBest) && Number(record.time_ms) === Number(previousBest.time_ms);
    localStorage.setItem(localRecordKey(), JSON.stringify(records.slice(0, 200)));
    return {
      records: records.slice(0, 5),
      position,
      total,
      isRecord,
      tiedRecord,
      previousBestMs: previousBest ? Number(previousBest.time_ms) : null,
      source: "local"
    };
  }

  function renderRecords(records) {
    ui.recordsBody.textContent = "";
    if (!records.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = "Todavía no hay récords en esta pista.";
      row.appendChild(cell);
      ui.recordsBody.appendChild(row);
      return;
    }
    records.slice(0, 5).forEach((record, index) => {
      const row = document.createElement("tr");
      const values = [
        index + 1,
        record.name || "Invitado",
        record.course || "-",
        `${tf.format(Number(record.time_ms) / 1000)} s`,
        Number(record.penalties) || 0
      ];
      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.appendChild(cell);
      }
      ui.recordsBody.appendChild(row);
    });
  }

  async function loadRecords() {
    const track = state.trackIndex + 1;
    try {
      const response = await fetch(`/api/records?track=${track}&line_mode=${encodeURIComponent(state.lineMode)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("API no disponible");
      const data = await response.json();
      state.recordsOnline = true;
      ui.connectionBadge.textContent = "Récord en línea";
      ui.connectionBadge.className = "badge ok";
      renderRecords(Array.isArray(data.records) ? data.records : []);
    } catch {
      state.recordsOnline = false;
      ui.connectionBadge.textContent = "Récord local";
      ui.connectionBadge.className = "badge neutral";
      renderRecords(readLocalRecords());
    }
  }

  function makeAttemptId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
    return `attempt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  async function saveCurrentRecord(performance) {
    const record = {
      track: state.trackIndex + 1,
      line_mode: state.lineMode,
      name: (ui.playerName.value.trim() || "Invitado").slice(0, 40),
      course: (ui.playerCourse.value.trim() || "-").slice(0, 20),
      time_ms: Math.round(state.elapsedMs),
      penalties: state.penalties,
      params: { ...state.config },
      created_at: new Date().toISOString(),
      attempt_id: makeAttemptId()
    };

    try {
      const response = await fetch("/api/submit-record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record)
      });
      if (!response.ok) throw new Error("No se pudo guardar en línea");
      const data = await response.json();
      state.recordsOnline = true;
      ui.connectionBadge.textContent = "Récord en línea";
      ui.connectionBadge.className = "badge ok";
      renderRecords(Array.isArray(data.records) ? data.records : []);
      updateFinishRanking(data, performance);
    } catch {
      const localResult = saveLocalRecord(record);
      renderRecords(localResult.records);
      state.recordsOnline = false;
      ui.connectionBadge.textContent = "Récord local";
      ui.connectionBadge.className = "badge neutral";
      updateFinishRanking(localResult, performance);
    }
  }

  function performanceLabel(performance) {
    if (performance.score >= 88 && performance.lineLosses === 0 && performance.penalties === 0) {
      return { title: "Excelente calibración", className: "excellent", text: "El robot completó la pista con gran estabilidad, sin pérdidas de línea ni penalizaciones." };
    }
    if (performance.score >= 74 && performance.completed) {
      return { title: "Muy buen resultado", className: "good", text: "El seguimiento fue estable. Todavía puedes mejorar el tiempo haciendo ajustes pequeños y controlados." };
    }
    if (performance.score >= 56 && performance.completed) {
      return { title: "Buen avance", className: "progress", text: "El robot llegó a la meta, aunque presentó correcciones bruscas o pérdidas breves que conviene revisar." };
    }
    return { title: "Calibración en proceso", className: "needs-work", text: "El robot terminó, pero el ajuste todavía es inestable. Revisa velocidad, Kp y Kd antes de buscar un tiempo menor." };
  }

  function openFinishModal(performance) {
    const evaluation = performanceLabel(performance);
    ui.resultModal.classList.remove("hidden");
    ui.resultModal.setAttribute("aria-hidden", "false");
    ui.resultTitle.textContent = evaluation.title;
    ui.resultTitle.className = `result-title ${evaluation.className}`;
    ui.resultTime.textContent = `${tf.format(state.elapsedMs / 1000)} s`;
    ui.resultRecord.textContent = "Comprobando si es un nuevo récord…";
    ui.resultPosition.textContent = "Calculando posición…";
    ui.resultGeneral.textContent = evaluation.text;
    ui.resultScore.textContent = `${performance.score}/100`;
    ui.resultLosses.textContent = String(performance.lineLosses);
    ui.resultOscillations.textContent = String(performance.oscillations);
    ui.resultPenalties.textContent = String(performance.penalties);
    ui.resultAdvice.textContent = performance.hints.join(" ");
  }

  function updateFinishRanking(result, performance) {
    if (!result) return;
    if (result.isRecord) {
      ui.resultRecord.textContent = "🏆 ¡Nuevo récord de esta pista y tipo de línea!";
      ui.resultRecord.className = "result-record new-record";
    } else if (result.tiedRecord) {
      ui.resultRecord.textContent = "⭐ Igualaste el mejor tiempo registrado.";
      ui.resultRecord.className = "result-record tied-record";
    } else if (Number.isFinite(Number(result.previousBestMs))) {
      const difference = Math.max(0, Number(state.elapsedMs) - Number(result.previousBestMs));
      ui.resultRecord.textContent = `El récord actual es ${tf.format(Number(result.previousBestMs) / 1000)} s. Faltaron ${tf.format(difference / 1000)} s.`;
      ui.resultRecord.className = "result-record";
    } else {
      ui.resultRecord.textContent = "Resultado guardado correctamente.";
      ui.resultRecord.className = "result-record";
    }

    const position = Number(result.position) || 1;
    const total = Math.max(position, Number(result.total) || position);
    const topMessage = position <= 5 ? " Entraste al Top 5." : " Sigue calibrando para entrar al Top 5.";
    ui.resultPosition.textContent = `Puesto ${position} de ${total}.${topMessage}`;
    ui.resultAdvice.textContent = `${performance.hints.join(" ")} Clasificación guardada ${result.source === "local" ? "en este dispositivo" : "en línea"}.`;
  }

  function closeFinishModal() {
    ui.resultModal.classList.add("hidden");
    ui.resultModal.setAttribute("aria-hidden", "true");
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
  }

  function nearestObstacleIndex(point, maxDistance = 34) {
    let best = -1;
    let distance = maxDistance;
    getObstacles().forEach((obstacle, index) => {
      const current = Math.hypot(point.x - obstacle.x, point.y - obstacle.y);
      if (current < distance) {
        distance = current;
        best = index;
      }
    });
    return best;
  }

  function toggleObstacleEditor() {
    if (state.mode !== MODE.STOPPED && state.mode !== MODE.FINISHED) stopRobot("Robot detenido para editar obstáculos.");
    state.editorEnabled = !state.editorEnabled;
    setStatus(state.editorEnabled
      ? "Editor activo: clic para agregar, arrastra para mover y clic derecho para eliminar."
      : "Editor de obstáculos cerrado.");
  }

  function clearObstacles() {
    state.obstaclesByTrack[state.trackIndex] = [];
    saveObstacles();
    setStatus("Obstáculos eliminados de esta pista.");
  }

  function selectTrack() {
    state.trackIndex = Number(ui.trackSelect.value) || 0;
    rebuildTrackSurfaces();
    resetRobot("Nueva pista cargada. Motores apagados.");
    loadRecords();
  }

  function changeLineMode() {
    state.lineMode = ui.lineMode.value;
    rebuildTrackSurfaces();
    resetRobot("Tipo de línea cambiado. La pista fue reiniciada.");
    loadRecords();
  }

  function processFrame(dtMs) {
    state.modeElapsedMs += dtMs;

    if (state.mode === MODE.REVIEW) {
      processReview(dtMs);
      return;
    }
    if (state.mode === MODE.CALIBRATION) {
      processCalibration(dtMs);
      return;
    }
    if (state.mode === MODE.TEST) {
      processMotorTest(dtMs);
      applyPhysics(dtMs / 1000);
      readSensors();
      updateProgressAndFinish(dtMs);
      return;
    }
    if (state.mode === MODE.FOLLOWING) {
      state.elapsedMs += dtMs;
      state.controlAccumulatorMs += dtMs;
      if (!state.robot.lineDetected) {
        state.metrics.lineLostMs += dtMs;
        state.lineMissingMs += dtMs;
      } else {
        state.lineMissingMs = 0;
      }
      const lossLimit = state.config.realismPreset === "practice" ? 2600 : state.config.realismPreset === "challenge" ? 950 : 1500;
      if (state.lineMissingMs >= lossLimit) {
        state.penalties += 1;
        state.metrics.failureReason = "El robot no logró recuperar la línea a tiempo.";
        stopRobot("Intento terminado: línea perdida durante demasiado tiempo.");
        updateDiagnostic();
        return;
      }
      processObstacleSensor(dtMs);
      while (state.mode === MODE.FOLLOWING && state.controlAccumulatorMs >= state.nextControlDelayMs) {
        state.controlAccumulatorMs -= state.nextControlDelayMs;
        processFollowerControl();
        const jitter = (Math.random() * 2 - 1) * state.config.controlJitterMs;
        state.nextControlDelayMs = clamp(CONTROL_PERIOD_MS + jitter, 2, 20);
      }
      applyPhysics(dtMs / 1000);
      readSensors();
      updateProgressAndFinish(dtMs);
      return;
    }
    if (state.mode === MODE.AVOIDING) {
      state.elapsedMs += dtMs;
      updateObstacleDetection(dtMs);
      processAvoidance(dtMs);
      applyPhysics(dtMs / 1000);
      readSensors();
      updateProgressAndFinish(dtMs);
      return;
    }

    readSensors();
    updateObstacleDetection(0);
  }

  function animationLoop(now) {
    const dtMs = Math.min(now - lastFrame, 32);
    lastFrame = now;
    processFrame(dtMs);
    render();
    updateUI();
    requestAnimationFrame(animationLoop);
  }

  function closeWelcomeScreen() {
    if (!ui.welcomeScreen || ui.welcomeScreen.classList.contains("closing")) return;
    ui.welcomeScreen.classList.add("closing");
    window.setTimeout(() => {
      ui.welcomeScreen.setAttribute("aria-hidden", "true");
      ui.startBtn.focus();
    }, 330);
  }

  function bindEvents() {
    ui.enterSimulatorBtn.addEventListener("click", closeWelcomeScreen);
    ui.startBtn.addEventListener("click", startFollower);
    ui.stopBtn.addEventListener("click", () => stopRobot("Robot detenido. Motores apagados."));
    ui.resetBtn.addEventListener("click", () => resetRobot());
    ui.reviewBtn.addEventListener("click", startReview);
    ui.calibrateBtn.addEventListener("click", startCalibration);
    ui.eraseCalibrationBtn.addEventListener("click", eraseCalibration);
    ui.virtualButtonBtn.addEventListener("click", virtualButtonPress);
    ui.obstacleEditorBtn.addEventListener("click", toggleObstacleEditor);
    ui.clearObstaclesBtn.addEventListener("click", clearObstacles);
    ui.trackSelect.addEventListener("change", selectTrack);
    ui.lineMode.addEventListener("change", changeLineMode);
    ui.saveSettingsBtn.addEventListener("click", saveSettings);
    ui.restoreSettingsBtn.addEventListener("click", restoreSettings);
    ui.applyRealismBtn.addEventListener("click", applyRealismPreset);
    ui.randomizeRobotBtn.addEventListener("click", randomizeRobot);
    ui.reloadRecordsBtn.addEventListener("click", loadRecords);
    ui.clearLogBtn.addEventListener("click", () => { ui.serialLog.textContent = "[PRISMA] Registro limpio."; });
    ui.closeResultBtn.addEventListener("click", closeFinishModal);
    ui.retryResultBtn.addEventListener("click", () => {
      closeFinishModal();
      resetRobot("Pista reiniciada. Ajusta los valores y realiza otro intento.");
    });
    ui.resultModal.addEventListener("click", event => {
      if (event.target === ui.resultModal) closeFinishModal();
    });

    document.querySelectorAll("[data-test]").forEach(button => {
      button.addEventListener("click", () => startMotorTest(button.dataset.test));
    });

    document.addEventListener("keydown", event => {
      const welcomeVisible = ui.welcomeScreen && !ui.welcomeScreen.classList.contains("closing");
      if (welcomeVisible && (event.key === "Enter" || event.key === "Escape")) {
        event.preventDefault();
        closeWelcomeScreen();
        return;
      }
      if (welcomeVisible) return;
      if (event.code === "Space" && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) {
        event.preventDefault();
        virtualButtonPress();
      }
    });

    canvas.addEventListener("pointerdown", event => {
      if (!state.editorEnabled || event.button !== 0) return;
      const point = canvasPoint(event);
      const index = nearestObstacleIndex(point);
      state.dragObstacleIndex = index;
      state.dragMoved = false;
      if (index >= 0) canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", event => {
      if (!state.editorEnabled || state.dragObstacleIndex < 0) return;
      const point = canvasPoint(event);
      const obstacle = getObstacles()[state.dragObstacleIndex];
      obstacle.x = clamp(point.x, 25, canvas.width - 25);
      obstacle.y = clamp(point.y, 25, canvas.height - 25);
      state.dragMoved = true;
    });

    canvas.addEventListener("pointerup", event => {
      if (!state.editorEnabled || event.button !== 0) return;
      const point = canvasPoint(event);
      if (state.dragObstacleIndex >= 0) {
        saveObstacles();
        state.dragObstacleIndex = -1;
        return;
      }
      if (!state.dragMoved) {
        const start = tracks[state.trackIndex].start;
        const finish = tracks[state.trackIndex].finish;
        if (Math.hypot(point.x - start.x, point.y - start.y) < 80 || Math.hypot(point.x - finish.x, point.y - finish.y) < 70) {
          setStatus("No se puede poner un obstáculo junto a la salida o la meta.");
          return;
        }
        getObstacles().push({ x: point.x, y: point.y, r: 21 });
        saveObstacles();
      }
    });

    canvas.addEventListener("contextmenu", event => {
      if (!state.editorEnabled) return;
      event.preventDefault();
      const index = nearestObstacleIndex(canvasPoint(event), 42);
      if (index >= 0) {
        getObstacles().splice(index, 1);
        saveObstacles();
      }
    });
  }

  function init() {
    loadPersistentState();
    writeConfigToUI(state.config);
    populateTracks();
    buildSensorPanel();
    bindEvents();
    ui.trackSelect.value = "0";
    ui.lineMode.value = "hybrid";
    state.lineMode = "hybrid";
    rebuildTrackSurfaces();
    resetRobot(`Sistema listo. Robot virtual ${state.hardware?.id || "----"} cargado.`);
    loadRecords();
    logSerial("PRISMA", "Simulador V6 realista iniciado. Lee la función de cada valor y ajusta una variable por intento.");
    requestAnimationFrame(animationLoop);
  }

  init();
})();
