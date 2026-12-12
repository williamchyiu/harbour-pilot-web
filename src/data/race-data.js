// Harbour GP shared data. Read by the browser as an ES module and by server/data.py as JSON:
// everything between "export default" and the final "};" must stay strict JSON.
export default {
  "version": 1,
  "physics": {
    "knotsToMps": 0.514444,
    "fixedStep": 0.016666666666666666,
    "netTickRate": 30,
    "lateralDrag": 1.8,
    "angularDrag": 2.6,
    "restitution": 0.3,
    "friction": 0.3,
    "staticRestitution": 0.2,
    "positionSlop": 0.01,
    "solverIterations": 3,
    "ccdMaxSteps": 8,
    "impactEventKnots": 1.5,
    "bounds": { "minX": -1028, "maxX": 1028, "minZ": -300, "maxZ": 300 }
  },
  "staticColliders": [
    { "id": "pierA", "minX": 286, "maxX": 314, "minZ": -313, "maxZ": -123 },
    { "id": "pierB", "minX": -314, "maxX": -286, "minZ": -313, "maxZ": -123 },
    { "id": "starTst", "minX": -105, "maxX": -59, "minZ": 247, "maxZ": 309 },
    { "id": "starCentral", "minX": 7, "maxX": 53, "minZ": -309, "maxZ": -247 },
    { "id": "terminal", "minX": 604, "maxX": 696, "minZ": 250, "maxZ": 304 },
    { "id": "marketShaukeiwan", "minX": -846, "maxX": -822, "minZ": -310, "maxZ": -120 },
    { "id": "marketAberdeen", "minX": 738, "maxX": 762, "minZ": -310, "maxZ": -120 },
    { "id": "marketTaio", "minX": 852, "maxX": 876, "minZ": 120, "maxZ": 310 },
    { "id": "lighthouseWest", "minX": 984, "maxX": 1040, "minZ": -28, "maxZ": 28 },
    { "id": "lighthouseEast", "minX": -1040, "maxX": -984, "minZ": -28, "maxZ": 28 }
  ],
  "collision": {
    "layers": {
      "STATIC": 1,
      "PLAYER": 2,
      "REMOTE": 4,
      "RACER": 8,
      "TRAFFIC": 16,
      "GHOST": 32,
      "SENSOR": 64
    },
    "solidPairs": [
      ["PLAYER", "STATIC"], ["PLAYER", "REMOTE"], ["PLAYER", "RACER"], ["PLAYER", "TRAFFIC"],
      ["REMOTE", "STATIC"], ["REMOTE", "REMOTE"], ["REMOTE", "RACER"], ["REMOTE", "TRAFFIC"],
      ["RACER", "STATIC"], ["RACER", "RACER"], ["RACER", "TRAFFIC"],
      ["TRAFFIC", "STATIC"], ["TRAFFIC", "TRAFFIC"],
      ["GHOST", "STATIC"]
    ],
    "sensorPairs": [
      ["PLAYER", "SENSOR"], ["REMOTE", "SENSOR"], ["RACER", "SENSOR"]
    ]
  },
  "race": {
    "defaultTrack": "harbour-oval",
    "speedKnots": 32,
    "boostKnots": 13,
    "countdownSeconds": 3.6,
    "maxRacers": 6,
    "maxHumans": 6,
    "finishGhostSeconds": 0,
    "grid": [
      { "lateral": -20, "back": 36 },
      { "lateral": 0, "back": 56 },
      { "lateral": 20, "back": 36 },
      { "lateral": -20, "back": 80 },
      { "lateral": 20, "back": 80 },
      { "lateral": 0, "back": 100 }
    ],
    "finishCoins": [220, 150, 100, 60, 35, 20],
    "rules": {
      "ranked": { "items": false, "rubberBand": false, "randomRoster": false },
      "casual": { "items": true, "rubberBand": true, "randomRoster": true }
    }
  },
  "vessels": {
    "sunreef": { "length": 21.3, "width": 8.69, "draft": 1.5, "maxKnots": 34, "accel": 4.2, "reverseKnots": 10, "turn": 1.55 },
    "hovercraft": { "length": 18, "width": 10.27, "draft": 0.8, "maxKnots": 42, "accel": 5.6, "reverseKnots": 12, "turn": 1.95 },
    "dukling": { "length": 20, "width": 6.8, "draft": 1.8, "maxKnots": 22, "accel": 2.1, "reverseKnots": 7, "turn": 1.2 },
    "fireboat20": { "length": 24, "width": 8.83, "draft": 1.7, "maxKnots": 32, "accel": 4.7, "reverseKnots": 10, "turn": 1.5 },
    "policePatrol": { "length": 18, "width": 5.91, "draft": 1.4, "maxKnots": 38, "accel": 5.2, "reverseKnots": 11, "turn": 1.8 },
    "policeLaunch": { "length": 28, "width": 6.65, "draft": 1.6, "maxKnots": 30, "accel": 4.4, "reverseKnots": 9, "turn": 1.35 }
  },
  "difficulty": {
    "rookie": { "label": "新手", "pace": 0.88, "corner": 0.8, "reaction": 0.4, "lineNoise": 5, "overtake": 0.25, "lateralRate": 3, "mistakeRate": 0.02, "spread": 0.03 },
    "pro": { "label": "職業", "pace": 0.94, "corner": 0.88, "reaction": 0.25, "lineNoise": 2.5, "overtake": 0.55, "lateralRate": 4.5, "mistakeRate": 0.008, "spread": 0.025 },
    "ace": { "label": "王牌", "pace": 0.985, "corner": 0.94, "reaction": 0.14, "lineNoise": 1.2, "overtake": 0.8, "lateralRate": 6, "mistakeRate": 0.002, "spread": 0.02 },
    "legend": { "label": "傳奇", "pace": 1.0, "corner": 0.98, "reaction": 0.08, "lineNoise": 0.4, "overtake": 0.95, "lateralRate": 7.5, "mistakeRate": 0, "spread": 0.012 }
  },
  "tracks": [
    {
      "id": "harbour-oval",
      "name": "維港環線",
      "nameEn": "HARBOUR OVAL",
      "blurb": "原版 Harbour GP 橢圓賽道，兩端急彎，適合入門。",
      "laps": 3,
      "halfWidth": 30,
      "gateHalfWidth": 26,
      "minLapSeconds": 38,
      "timeLimitSeconds": 600,
      "recommendedTime": "sunset",
      "gates": [
        [258, -12], [182.43, -77.05], [0, -104], [-182.43, -77.05],
        [-258, -12], [-182.43, 53.05], [0, 80], [182.43, 53.05]
      ],
      "crates": [
        { "gate": 1, "side": 1, "offset": 19 }, { "gate": 2, "side": -1, "offset": 19 },
        { "gate": 3, "side": 1, "offset": 19 }, { "gate": 5, "side": -1, "offset": 19 },
        { "gate": 6, "side": 1, "offset": 19 }, { "gate": 7, "side": -1, "offset": 19 }
      ]
    },
    {
      "id": "kowloon-sprint",
      "name": "九龍直路衝刺",
      "nameEn": "KOWLOON SPRINT",
      "blurb": "沿九龍岸的兩條長直路加兩個髮夾彎；拼加速與出彎。",
      "laps": 2,
      "halfWidth": 28,
      "gateHalfWidth": 26,
      "minLapSeconds": 70,
      "timeLimitSeconds": 720,
      "recommendedTime": "night",
      "gates": [
        [-150, 50], [200, 45], [470, 60], [560, 120], [470, 190],
        [150, 195], [-200, 185], [-420, 180], [-500, 115], [-410, 52]
      ],
      "crates": [
        { "gate": 1, "side": 1, "offset": 17 }, { "gate": 5, "side": -1, "offset": 17 },
        { "gate": 6, "side": 1, "offset": 17 }
      ]
    },
    {
      "id": "central-chicane",
      "name": "中環 S 彎",
      "nameEn": "CENTRAL CHICANE",
      "blurb": "窄航道連續 S 彎，入彎前要收油；技術賽道。",
      "laps": 3,
      "halfWidth": 20,
      "gateHalfWidth": 20,
      "minLapSeconds": 40,
      "timeLimitSeconds": 600,
      "recommendedTime": "day",
      "gates": [
        [230, -20], [160, -95], [70, -40], [-20, -100], [-110, -40], [-200, -95],
        [-262, -20], [-210, 62], [-90, 92], [30, 48], [140, 95], [238, 62]
      ],
      "crates": [
        { "gate": 3, "side": 1, "offset": 13 }, { "gate": 8, "side": -1, "offset": 13 }
      ]
    },
    {
      "id": "grand-loop",
      "name": "全港大環線",
      "nameEn": "HARBOUR GRAND LOOP",
      "blurb": "由香港仔外海繞到筲箕灣，一圈三公里，極速耐力賽。",
      "laps": 1,
      "halfWidth": 30,
      "gateHalfWidth": 28,
      "minLapSeconds": 150,
      "timeLimitSeconds": 720,
      "recommendedTime": "sunset",
      "gates": [
        [0, -60], [400, -70], [700, -55], [820, 20], [700, 100], [400, 115],
        [0, 130], [-400, 115], [-700, 100], [-820, 20], [-700, -55], [-400, -70]
      ],
      "crates": [
        { "gate": 1, "side": 1, "offset": 18 }, { "gate": 4, "side": -1, "offset": 18 },
        { "gate": 7, "side": 1, "offset": 18 }, { "gate": 10, "side": -1, "offset": 18 }
      ]
    },
    {
      "id": "typhoon-eight",
      "name": "避風塘八字",
      "nameEn": "TYPHOON SHELTER EIGHT",
      "blurb": "8 字賽道，兩條航線在中間交叉；注意橫越的對手。",
      "laps": 3,
      "halfWidth": 24,
      "gateHalfWidth": 22,
      "minLapSeconds": 55,
      "timeLimitSeconds": 660,
      "recommendedTime": "night",
      "gates": [
        [254.6, 200], [347.7, 157.5], [347.7, 72.5], [254.6, 30], [93.2, 72.5],
        [-93.2, 157.5], [-254.6, 200], [-347.7, 157.5], [-347.7, 72.5], [-254.6, 30],
        [-93.2, 72.5], [93.2, 157.5]
      ],
      "crates": [
        { "gate": 2, "side": 1, "offset": 15 }, { "gate": 8, "side": -1, "offset": 15 }
      ]
    }
  ]
};
