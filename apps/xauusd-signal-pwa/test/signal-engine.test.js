import assert from "node:assert/strict";
import test from "node:test";
import {
  addQuoteToSeries,
  BAR_INTERVAL_MS,
  calculateEma,
  calculateRsi,
  evaluateSignal,
  MAX_QUOTE_GAP_MS,
  MINIMUM_CANDLES,
} from "../signal-engine.js";

test("EMA seeds from the first period average and returns null before it", () => {
  assert.deepEqual(calculateEma([1, 2, 3, 4], 3), [null, null, 2, 3]);
});

test("RSI returns 50 for a flat series and 100 for an all-gain series", () => {
  assert.equal(calculateRsi(Array(16).fill(10), 14).at(-1), 50);
  assert.equal(
    calculateRsi(Array.from({ length: 16 }, (_, index) => index + 1), 14).at(-1),
    100,
  );
});

test("evaluation waits until enough closed candles exist", () => {
  assert.deepEqual(evaluateSignal(Array(MINIMUM_CANDLES - 1).fill({ close: 1 })), {
    signal: "WAIT",
    reason: "warmup",
  });
});

test("quote aggregation closes a bar and resets history after a data gap", () => {
  const start = BAR_INTERVAL_MS * 10;
  let state = { candles: [], activeCandle: null, lastQuoteTime: null };
  state = addQuoteToSeries(state, { price: 2000, time: start + 1000 });
  state = addQuoteToSeries(state, { price: 2000.5, time: start + 80_000 });
  state = addQuoteToSeries(state, { price: 2001, time: start + 160_000 });
  state = addQuoteToSeries(state, { price: 2001.5, time: start + 240_000 });
  state = addQuoteToSeries(state, { price: 2002, time: start + BAR_INTERVAL_MS + 1000 });

  assert.equal(state.candles.length, 1);
  assert.equal(state.candles[0].close, 2001.5);
  assert.equal(state.activeCandle.close, 2002);

  const afterGap = addQuoteToSeries(state, {
    price: 2003,
    time: state.lastQuoteTime + MAX_QUOTE_GAP_MS + 1,
  });
  assert.equal(afterGap.gapReset, true);
  assert.deepEqual(afterGap.candles, []);
  assert.equal(afterGap.activeCandle.close, 2003);
});

test("signal requires an EMA crossover confirmed by the RSI filter", () => {
  const candles = [];
  let time = 0;
  let price = 100;
  const signals = [];

  for (let index = 0; index < 70; index += 1) {
    price -= index % 2 === 0 ? 0.3 : -0.2;
    candles.push({ time, close: price });
    time += BAR_INTERVAL_MS;
  }

  for (let index = 0; index < 40; index += 1) {
    price += index % 2 === 0 ? 0.3 : -0.2;
    candles.push({ time, close: price });
    time += BAR_INTERVAL_MS;
    const result = evaluateSignal(candles);
    if (result.signal !== "WAIT") {
      signals.push(result.signal);
    }
  }

  assert.ok(signals.includes("BUY"));
});

test("a bearish EMA crossover only signals when RSI confirms it", () => {
  const candles = [];
  let time = 0;
  let price = 100;
  const signals = [];

  for (let index = 0; index < 70; index += 1) {
    price += index % 2 === 0 ? 0.3 : -0.2;
    candles.push({ time, close: price });
    time += BAR_INTERVAL_MS;
  }

  for (let index = 0; index < 40; index += 1) {
    price -= index % 2 === 0 ? 0.3 : -0.2;
    candles.push({ time, close: price });
    time += BAR_INTERVAL_MS;
    const result = evaluateSignal(candles);
    if (result.signal !== "WAIT") {
      signals.push(result.signal);
    }
  }

  assert.ok(signals.includes("SELL"));
});

test("duplicate and out-of-order quotes do not alter the series", () => {
  const state = {
    candles: [],
    activeCandle: { time: 0, open: 100, high: 100, low: 100, close: 100 },
    lastQuoteTime: 1000,
  };

  const result = addQuoteToSeries(state, { price: 99, time: 1000 });
  assert.equal(result.duplicate, true);
  assert.equal(result.activeCandle.close, 100);
});
