// Player-facing copy. The public title is only 港灣領航.

export const BRAND = "港灣領航";

export const LOADING_COPYRIGHT = "© 2026 港灣領航";

export const LOADING_TIPS = [
  "在船塢選一艘船，再選擇航程。",
  "W 前進、S 後退，A 與 D 轉向。",
  "按 F 放下拖網，速度保持在 14 節以下穿越魚群。",
  "小地圖會標出魚市場圖示、距離，以及指向市場的箭頭。",
  "進入魚市場範圍後，減速到 5 節以下即可賣魚。",
  "筲箕灣收購全部漁獲；香港仔只收稀有與傳奇；大澳可換船塢升級。",
];

export const TUTORIAL_STEPS = [
  {
    id: "select",
    title: "選船",
    body: "在船塢點一艘船。確認後再按一次「教學航程」。",
    cue: "先選船，再按一次教學航程",
  },
  {
    id: "sail",
    title: "航行",
    body: "W 前進、S 後退，A 與 D 轉向。向前開一段航道。",
    cue: "用 W 前進，開過一段航道",
  },
  {
    id: "fish",
    title: "捕魚",
    body: "按 F 放下拖網，速度保持在 14 節以下，穿越魚群。漁獲會自動入艙。",
    cue: "按 F 放下拖網，低速穿越魚群",
  },
  {
    id: "market",
    title: "前往魚市場",
    body: "看右下角小地圖：魚市場圖示、距離，以及指向市場的箭頭。高亮的是最近的魚市場。",
    cue: "跟著小地圖的箭頭前往魚市場",
  },
  {
    id: "sell",
    title: "賣魚",
    body: "進入高亮範圍後，把速度降到 5 節以下，漁獲會自動賣出。",
    cue: "魚市場內減速到 5 節以下賣魚",
  },
];

export const SAIL_DISTANCE = 45;

const BANNED = [
  /港灣領航\s*III/gi,
  /港灣領航\s*3/gi,
  /Harbour\s*Pilot\s*III/gi,
  /12\s*艘?\s*(?:真實\s*)?FBX\s*船模/gi,
  /12\s*FBX\s*船模/gi,
  /Polyfork\s*3D\s*場景/gi,
  /Polyfork/gi,
];

/** Last-line filter so a loading label cannot leak an internal source name. */
export function playerText(text) {
  let out = String(text ?? "");
  for (const pattern of BANNED) out = out.replace(pattern, "");
  return out.replace(/\s{2,}/g, " ").replace(/\s*·\s*·\s*/g, " · ").trim();
}

export function tutorialCoach(stepId) {
  const index = TUTORIAL_STEPS.findIndex((step) => step.id === stepId);
  const step = TUTORIAL_STEPS[index] || TUTORIAL_STEPS[0];
  return {
    step: index + 1,
    total: TUTORIAL_STEPS.length,
    title: step.title,
    body: step.body,
    cue: step.cue,
  };
}
