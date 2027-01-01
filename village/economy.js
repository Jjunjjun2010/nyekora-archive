/* village/economy.js
 * P3-3 최소 경제 + P3-4 사건/기록 보조 + P3-5 플레이어 행동 + P3-6 리플레이
 *
 * - village-world.js / Canon / NPC 데이터는 읽기만 하며 변경하지 않는다.
 * - 모든 계산은 순수 함수: 같은 입력 => 같은 출력. 타이머/네트워크/랜덤 없음.
 * - 자원 수치는 world-loop.js의 deriveResources(결정론) 결과를 기반으로 한다.
 * - 수치/키워드는 시스템 임시값이며 Canon 로어가 아니다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NyekoraEconomy = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DAY_MINUTES = 1440;
  var DEFAULT_POPULATION = 5;

  function clampInt(value, fallback) {
    var n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.floor(n);
  }

  function normalizeStock(stock) {
    var src = stock && typeof stock === "object" ? stock : {};
    return {
      grain: Math.max(0, clampInt(src.grain, 0)),
      fish: Math.max(0, clampInt(src.fish, 0)),
      wood: Math.max(0, clampInt(src.wood, 0)),
      ore: Math.max(0, clampInt(src.ore, 0))
    };
  }

  function appetiteMod(appetite) {
    if (appetite === "gluttonous") return 1;
    if (appetite === "light") return -1;
    var n = Number(appetite);
    return Number.isFinite(n) ? Math.max(-2, Math.min(2, Math.floor(n))) : 0;
  }

  function normalizeAction(action) {
    if (!action || typeof action !== "object") return null;
    var type = String(action.type || "").trim();
    if (!type) return null;
    return {
      type: type,
      amount: Math.max(1, clampInt(action.amount, 1)),
      day: action.day == null ? null : clampInt(action.day, 0),
      minute: action.minute == null ? null : clampInt(action.minute, 0)
    };
  }

  function normalizeActions(actions) {
    var list = Array.isArray(actions) ? actions : (actions ? [actions] : []);
    return list.map(normalizeAction).filter(Boolean);
  }

  // P3-5: 플레이어 행동의 결정론적 효과 (시스템 임시값, Canon 아님)
  function applyPlayerActions(stock, actions) {
    var next = normalizeStock(stock);
    var effects = { grain: 0, fish: 0, wood: 0, ore: 0, mealDelta: 0, mood: 0 };
    var applied = [];

    normalizeActions(actions).forEach(function (action) {
      var amount = action.amount;
      switch (action.type) {
        case "help_farm":
          next.grain += amount;
          effects.grain += amount;
          effects.mood += 1;
          applied.push(action);
          break;
        case "help_fish":
          next.fish += amount;
          effects.fish += amount;
          effects.mood += 1;
          applied.push(action);
          break;
        case "help_workshop":
          next.wood = Math.max(0, next.wood - Math.min(next.wood, amount));
          next.ore = Math.max(0, next.ore - Math.min(next.ore, amount));
          effects.wood -= Math.min(stock.wood, amount);
          effects.ore -= Math.min(stock.ore, amount);
          effects.mood += 1;
          applied.push(action);
          break;
        case "share_meal":
          // 나눔: 보유 식량에서 공동 소비로 이동(재고는 줄지만 공동체 효과 기록)
          if (next.grain >= amount) { next.grain -= amount; effects.grain -= amount; }
          else if (next.fish >= amount) { next.fish -= amount; effects.fish -= amount; }
          effects.mealDelta += amount;
          effects.mood += 2;
          applied.push(action);
          break;
        case "skip_meal":
          effects.mealDelta -= amount;
          effects.mood -= 1;
          applied.push(action);
          break;
        default:
          // 알 수 없는 행동은 무시(결정론 유지, 부작용 없음)
          break;
      }
    });

    return { stock: normalizeStock(next), effects: effects, applied: applied };
  }

  // P3-3: 최소 경제 파생 (순수)
  // stock: world-loop deriveResources 결과 {grain,fish,wood,ore}
  // options: { population, appetite, actions, day, minute }
  function deriveEconomy(stock, options) {
    var opts = options && typeof options === "object" ? options : {};
    var population = Math.max(1, clampInt(opts.population, DEFAULT_POPULATION));
    var appetite = opts.appetite || "normal";
    var mod = appetiteMod(appetite);
    var base = normalizeStock(stock);

    // P3-5 행동 적용 (결정론적)
    var acted = applyPlayerActions(base, opts.actions);
    var res = acted.stock;

    // 생산/가공 뷰(시스템 임시값): 현재 재고에서 가용한 식량/도구를 계산
    var foodAvailable = res.grain + res.fish;
    var craftedMeal = Math.min(foodAvailable, res.grain); // 곡식 우선 식사 가공
    var craftedTool = Math.min(res.wood, 1) + (res.ore >= 1 ? 1 : 0);

    // 소비: 인구 기본 식사 + 식성 보정 + 행동 보정
    var mealNeed = Math.max(1, population + mod + (acted.effects.mealDelta || 0));
    var mealConsumed = Math.min(foodAvailable, mealNeed);
    var surplus = foodAvailable - mealNeed; // 양수=남음, 음수=부족

    // 재고 변화 불변식(단순형): stockChange = (가용식량 - 소비요구)
    // 생산은 deriveResources가 이미 stock에 반영했으므로 여기서는 소비 관점의 delta를 노출.
    var stockChange = surplus;

    var keywords = economyKeywords(stockChange, mealNeed, surplus, appetite);

    return {
      day: opts.day == null ? null : clampInt(opts.day, 0),
      minute: opts.minute == null ? null : clampInt(opts.minute, 0),
      population: population,
      appetite: appetite,
      resources: res,
      craftedMeal: craftedMeal,
      craftedTool: craftedTool,
      foodAvailable: foodAvailable,
      dailyConsumption: mealNeed,
      dailySurplus: surplus,
      stockChange: stockChange,
      keywords: keywords,
      playerEffects: acted.effects,
      appliedActions: acted.applied.map(function (a) { return a.type; })
    };
  }

  // P3-4: 키워드 (동적 식성)
  function economyKeywords(stockChange, dailyConsumption, dailySurplus, characterAppetite) {
    var mod = appetiteMod(characterAppetite);
    var adjStock = stockChange + mod;
    var adjConsumption = dailyConsumption - mod;
    var keywords = [];
    if (adjStock > 0) keywords.push("풍년");
    if (adjStock < -2) keywords.push("식량부족");
    if (adjConsumption >= 8) keywords.push("다식성");
    if (adjConsumption <= 3) keywords.push("소식");
    if (dailySurplus > 5 + mod) keywords.push("잉여축제");
    if (dailySurplus < -3 - mod) keywords.push("수급난");
    // 결정론적 중복 제거
    var seen = {};
    return keywords.filter(function (k) {
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  // P3-4: 기록용 스냅샷(저장 가능한 평면 객체)
  function snapshotForLog(result) {
    var r = result && typeof result === "object" ? result : {};
    var res = normalizeStock(r.resources);
    return {
      day: r.day == null ? null : r.day,
      minute: r.minute == null ? null : r.minute,
      stockChange: clampInt(r.stockChange, 0),
      dailyConsumption: clampInt(r.dailyConsumption, 0),
      dailySurplus: clampInt(r.dailySurplus, 0),
      grain: res.grain,
      fish: res.fish,
      wood: res.wood,
      ore: res.ore,
      appetite: typeof r.appetite === "string" ? r.appetite : "normal",
      keywords: Array.isArray(r.keywords) ? r.keywords.slice() : [],
      appliedActions: Array.isArray(r.appliedActions) ? r.appliedActions.slice() : []
    };
  }

  // P3-4: Proposal 텍스트 (Canon 자동 변경 없음, 제안만 반환)
  function buildEconomyProposal(result) {
    var snap = snapshotForLog(result);
    var kw = snap.keywords.length ? snap.keywords.join("·") : "보통";
    var stockDir = snap.stockChange >= 0 ? "증가" : "감소";
    var title = "경제·자원 배분 " + stockDir + " 제안";
    var body = "일일 생산-" + snap.dailySurplus + "·소비-" + snap.dailyConsumption +
      "·재고변화-" + snap.stockChange + "·키워드:" + kw;
    return {
      title: title,
      body: body,
      text: "Proposal: " + title + "\n" + body,
      snapshot: snap
    };
  }

  // P3-6: 같은 입력 => 같은 출력 검증용 리플레이
  function replayEconomy(input) {
    var src = input && typeof input === "object" ? input : {};
    var stock = normalizeStock(src.stock || src.resources);
    return deriveEconomy(stock, {
      population: src.population,
      appetite: src.appetite,
      actions: src.actions,
      day: src.day,
      minute: src.minute
    });
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
    if (value && typeof value === "object") {
      var keys = Object.keys(value).sort();
      return "{" + keys.map(function (k) { return JSON.stringify(k) + ":" + stableStringify(value[k]); }).join(",") + "}";
    }
    return JSON.stringify(value);
  }

  function runReplayCheck(cases) {
    var list = Array.isArray(cases) ? cases : [];
    return list.map(function (tc) {
      var input = tc && tc.input ? tc.input : tc;
      var a = replayEconomy(input);
      var b = replayEconomy(input);
      var sa = stableStringify(snapshotForLog(a));
      var sb = stableStringify(snapshotForLog(b));
      return {
        name: String((tc && tc.name) || "case"),
        pass: sa === sb,
        stockChange: a.stockChange,
        dailySurplus: a.dailySurplus,
        dailyConsumption: a.dailyConsumption,
        keywords: a.keywords
      };
    });
  }

  return {
    DAY_MINUTES: DAY_MINUTES,
    DEFAULT_POPULATION: DEFAULT_POPULATION,
    normalizeStock: normalizeStock,
    appetiteMod: appetiteMod,
    applyPlayerActions: applyPlayerActions,
    deriveEconomy: deriveEconomy,
    economyKeywords: economyKeywords,
    snapshotForLog: snapshotForLog,
    buildEconomyProposal: buildEconomyProposal,
    replayEconomy: replayEconomy,
    runReplayCheck: runReplayCheck
  };
});
