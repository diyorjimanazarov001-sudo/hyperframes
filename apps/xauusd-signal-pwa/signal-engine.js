export const BAR_INTERVAL_MS = 5 * 60 * 1000;
export const MINIMUM_CANDLES = 51;
export const MAX_QUOTE_GAP_MS = 90 * 1000;

function assertPeriod(period) {
  if (!Number.isInteger(period) || period < 1) {
    throw new RangeError("Indicator period must be a positive integer.");
  }
}

export function calculateEma(values, period) {
  assertPeriod(period);
  const result = Array(values.length).fill(null);

  if (values.length < period) {
    return result;
  }

  const seed = values.slice(0, period);
  if (seed.some((value) => !Number.isFinite(value))) {
    throw new TypeError("EMA values must be finite numbers.");
  }

  let current = seed.reduce((sum, value) => sum + value, 0) / period;
  result[period - 1] = current;
  const multiplier = 2 / (period + 1);

  for (let index = period; index < values.length; index += 1) {
    const value = values[index];
    if (!Number.isFinite(value)) {
      throw new TypeError("EMA values must be finite numbers.");
    }
    current = (value - current) * multiplier + current;
    result[index] = current;
  }

  return result;
}

export function calculateRsi(values, period) {
  assertPeriod(period);
  const result = Array(values.length).fill(null);

  if (values.length <= period) {
    return result;
  }
  if (values.some((value) => !Number.isFinite(value))) {
    throw new TypeError("RSI values must be finite numbers.");
  }

  let averageGain = 0;
  let averageLoss = 0;

  for (let index = 1; index <= period; index += 1) {
    const change = values[index] - values[index - 1];
    averageGain += Math.max(change, 0);
    averageLoss += Math.max(-change, 0);
  }

  averageGain /= period;
  averageLoss /= period;
  result[period] = rsiFromAverages(averageGain, averageLoss);

  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index] - values[index - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
    result[index] = rsiFromAverages(averageGain, averageLoss);
  }

  return result;
}

function rsiFromAverages(averageGain, averageLoss) {
  if (averageGain === 0 && averageLoss === 0) {
    return 50;
  }
  if (averageLoss === 0) {
    return 100;
  }
  if (averageGain === 0) {
    return 0;
  }
  const relativeStrength = averageGain / averageLoss;
  return 100 - 100 / (1 + relativeStrength);
}

export function evaluateSignal(candles) {
  if (!Array.isArray(candles)) {
    throw new TypeError("Candles must be an array.");
  }
  if (candles.length < MINIMUM_CANDLES) {
    return { signal: "WAIT", reason: "warmup" };
  }

  const closes = candles.map((candle) => candle?.close);
  const fast = calculateEma(closes, 20);
  const slow = calculateEma(closes, 50);
  const rsi = calculateRsi(closes, 14);
  const last = closes.length - 1;
  const previous = last - 1;

  if (fast[previous] === null || slow[previous] === null || rsi[last] === null) {
    return { signal: "WAIT", reason: "warmup" };
  }

  const crossedUp = fast[previous] <= slow[previous] && fast[last] > slow[last];
  const crossedDown = fast[previous] >= slow[previous] && fast[last] < slow[last];
  const currentRsi = rsi[last];
  let signal = "WAIT";
  let reason = "no-crossover";

  if (crossedUp && currentRsi >= 50 && currentRsi <= 70) {
    signal = "BUY";
    reason = "ema-cross-up";
  } else if (crossedDown && currentRsi >= 30 && currentRsi <= 50) {
    signal = "SELL";
    reason = "ema-cross-down";
  } else if (crossedUp || crossedDown) {
    reason = "rsi-filter";
  }

  return {
    signal,
    reason,
    fastEma: fast[last],
    slowEma: slow[last],
    rsi: currentRsi,
    candleTime: candles[last].time,
  };
}

export function addQuoteToSeries(series, quote) {
  if (!Number.isFinite(quote?.price) || quote.price <= 0 || !Number.isFinite(quote?.time)) {
    throw new TypeError("Quote must include a positive price and finite timestamp.");
  }

  const previousTime = series.lastQuoteTime;
  const gapReset = Number.isFinite(previousTime) && quote.time - previousTime > MAX_QUOTE_GAP_MS;
  const candles = gapReset ? [] : [...series.candles];
  let activeCandle = gapReset ? null : series.activeCandle;

  if (Number.isFinite(previousTime) && quote.time <= previousTime) {
    return { ...series, duplicate: true, gapReset: false };
  }

  const bucketTime = Math.floor(quote.time / BAR_INTERVAL_MS) * BAR_INTERVAL_MS;
  let closedCandle = null;

  if (!activeCandle) {
    activeCandle = {
      time: bucketTime,
      open: quote.price,
      high: quote.price,
      low: quote.price,
      close: quote.price,
    };
  } else if (bucketTime === activeCandle.time) {
    activeCandle = {
      ...activeCandle,
      high: Math.max(activeCandle.high, quote.price),
      low: Math.min(activeCandle.low, quote.price),
      close: quote.price,
    };
  } else if (bucketTime - activeCandle.time === BAR_INTERVAL_MS) {
    closedCandle = activeCandle;
    candles.push(closedCandle);
    if (candles.length > 300) {
      candles.shift();
    }
    activeCandle = {
      time: bucketTime,
      open: quote.price,
      high: quote.price,
      low: quote.price,
      close: quote.price,
    };
  } else {
    candles.length = 0;
    activeCandle = {
      time: bucketTime,
      open: quote.price,
      high: quote.price,
      low: quote.price,
      close: quote.price,
    };
  }

  return {
    candles,
    activeCandle,
    lastQuoteTime: quote.time,
    duplicate: false,
    gapReset,
    closedCandle,
  };
}
