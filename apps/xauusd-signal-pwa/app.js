import {
  addQuoteToSeries,
  evaluateSignal,
  MAX_QUOTE_GAP_MS,
  MINIMUM_CANDLES,
} from "./signal-engine.js";

const FEED_URL = "https://api.gold-api.com/price/XAU";
const POLL_INTERVAL_MS = 30_000;
const STORAGE_KEY = "xauusd-signal-series-v1";

const elements = {
  connection: document.querySelector("#connection"),
  price: document.querySelector("#price"),
  priceTime: document.querySelector("#price-time"),
  start: document.querySelector("#start-button"),
  stop: document.querySelector("#stop-button"),
  signalCard: document.querySelector("#signal-card"),
  signalTitle: document.querySelector("#signal-title"),
  signalDetail: document.querySelector("#signal-detail"),
  fastEma: document.querySelector("#ema-fast"),
  slowEma: document.querySelector("#ema-slow"),
  rsi: document.querySelector("#rsi"),
  candleCount: document.querySelector("#candle-count"),
  progress: document.querySelector("#warmup-progress"),
  dataMessage: document.querySelector("#data-message"),
  error: document.querySelector("#error-message"),
  reset: document.querySelector("#reset-button"),
};

let series = loadSeries();
let pollTimer = null;
let requestInProgress = false;
let lastSignalCandleTime = null;

function emptySeries() {
  return { candles: [], activeCandle: null, lastQuoteTime: null };
}

function loadSeries() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      return emptySeries();
    }
    const parsed = JSON.parse(saved);
    if (
      !Array.isArray(parsed.candles) ||
      parsed.candles.some(
        (candle) =>
          !Number.isFinite(candle?.time) ||
          !Number.isFinite(candle?.close) ||
          !Number.isFinite(candle?.high) ||
          !Number.isFinite(candle?.low) ||
          !Number.isFinite(candle?.open),
      ) ||
      (parsed.activeCandle !== null && !isValidCandle(parsed.activeCandle)) ||
      (parsed.lastQuoteTime !== null && !Number.isFinite(parsed.lastQuoteTime))
    ) {
      throw new Error("Saqlangan shamlar formati yaroqsiz.");
    }
    if (
      Number.isFinite(parsed.lastQuoteTime) &&
      (Date.now() - parsed.lastQuoteTime > MAX_QUOTE_GAP_MS ||
        parsed.lastQuoteTime > Date.now() + 30_000)
    ) {
      showError("Oldingi narx oqimi uzilgan. Eski shamlar signal uchun ishlatilmaydi.");
      return emptySeries();
    }
    return {
      candles: parsed.candles.slice(-300),
      activeCandle: parsed.activeCandle,
      lastQuoteTime: parsed.lastQuoteTime,
    };
  } catch (error) {
    showError(`Qurilmadagi tarixni o‘qib bo‘lmadi: ${error.message}`);
    return emptySeries();
  }
}

function isValidCandle(candle) {
  return (
    Number.isFinite(candle?.time) &&
    Number.isFinite(candle?.open) &&
    Number.isFinite(candle?.high) &&
    Number.isFinite(candle?.low) &&
    Number.isFinite(candle?.close)
  );
}

function saveSeries() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        candles: series.candles,
        activeCandle: series.activeCandle,
        lastQuoteTime: series.lastQuoteTime,
      }),
    );
  } catch (error) {
    showError(`Tarixni telefonda saqlab bo‘lmadi: ${error.message}`);
  }
}

function showError(message) {
  elements.error.textContent = message;
  elements.error.hidden = false;
}

function clearError() {
  elements.error.textContent = "";
  elements.error.hidden = true;
}

function setConnection(state, label) {
  elements.connection.className = `connection is-${state}`;
  elements.connection.lastChild.textContent = ` ${label}`;
}

function parseQuote(payload) {
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Narx manbasi kutilmagan javob qaytardi.");
  }

  const price = Number(payload.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("Narx manbasidan yaroqli XAU qiymati kelmadi.");
  }

  const rawTime = payload.updatedAt ?? payload.timestamp;
  let time = typeof rawTime === "number" ? rawTime : Date.parse(rawTime);
  if (Number.isFinite(time) && time < 1_000_000_000_000) {
    time *= 1000;
  }
  if (!Number.isFinite(time)) {
    time = Date.now();
  }

  return { price, time };
}

async function fetchQuote() {
  if (requestInProgress) {
    return;
  }
  requestInProgress = true;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(FEED_URL, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Narx manbasi HTTP ${response.status} xatosini qaytardi.`);
    }
    const quote = parseQuote(await response.json());
    if (quote.time > Date.now() + 30_000) {
      throw new Error("Narx manbasining vaqti noto‘g‘ri.");
    }

    const age = Date.now() - quote.time;
    elements.price.textContent = formatPrice(quote.price);
    elements.priceTime.textContent = `Manba vaqti: ${formatTime(quote.time)}`;

    if (age > 120_000) {
      setConnection("error", "Narx kechikkan");
      showError(
        "Public feed 2 daqiqadan ko‘proq eski narx berdi. Yangi narx kelmaguncha sham yig‘ilmaydi.",
      );
      return;
    }

    clearError();
    setConnection("live", "Ulandi");

    if (quote.time <= (series.lastQuoteTime ?? 0)) {
      return;
    }

    const nextSeries = addQuoteToSeries(series, quote);
    if (nextSeries.duplicate) {
      return;
    }
    series = nextSeries;
    saveSeries();
    renderIndicators(nextSeries.closedCandle);
  } catch (error) {
    setConnection("error", "Ulanish xatosi");
    const message =
      error.name === "AbortError"
        ? "Narx manbasi javob bermadi (10 soniya kutildi)."
        : error.message;
    showError(`Narxni olib bo‘lmadi: ${message}`);
  } finally {
    window.clearTimeout(timeout);
    requestInProgress = false;
  }
}

function formatPrice(price) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  }).format(price);
}

function formatTime(time) {
  return new Intl.DateTimeFormat("uz-UZ", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(time));
}

function renderIndicators(closedCandle = null) {
  const result = evaluateSignal(series.candles);
  const count = series.candles.length;
  const progress = Math.min(100, (count / MINIMUM_CANDLES) * 100);
  elements.candleCount.textContent = `${Math.min(count, MINIMUM_CANDLES)} / ${MINIMUM_CANDLES}`;
  elements.progress.style.width = `${progress}%`;
  elements.fastEma.textContent = Number.isFinite(result.fastEma)
    ? formatPrice(result.fastEma)
    : "—";
  elements.slowEma.textContent = Number.isFinite(result.slowEma)
    ? formatPrice(result.slowEma)
    : "—";
  elements.rsi.textContent = Number.isFinite(result.rsi) ? result.rsi.toFixed(1) : "—";

  if (result.reason === "warmup") {
    elements.dataMessage.textContent =
      `Signal uchun ${MINIMUM_CANDLES - count} ta yana yopilgan sham kerak. ` +
      "5 daqiqalik shamlar uzluksiz narx oqimidan tuziladi.";
    setSignal(
      "wait",
      "Ma’lumot yig‘ilmoqda",
      "Birinchi signal uchun kamida 4 soat 15 daqiqa uzluksiz oqim kerak.",
    );
    return;
  }

  elements.dataMessage.textContent =
    "Oxirgi 51 ta ketma-ket yopilgan 5 daqiqalik sham asosida hisoblandi.";

  if (!closedCandle) {
    setSignal(
      "wait",
      "Kuzatish",
      "Yangi signal uchun keyingi 5 daqiqalik sham yopilishini kuting.",
    );
    return;
  }

  if (closedCandle && closedCandle.time !== lastSignalCandleTime) {
    lastSignalCandleTime = closedCandle.time;
    if (result.signal === "BUY") {
      setSignal(
        "buy",
        "BUY signali",
        `EMA 20 yuqoriga kesishdi · RSI ${result.rsi.toFixed(1)} · ${formatTime(closedCandle.time)}`,
      );
      return;
    }
    if (result.signal === "SELL") {
      setSignal(
        "sell",
        "SELL signali",
        `EMA 20 pastga kesishdi · RSI ${result.rsi.toFixed(1)} · ${formatTime(closedCandle.time)}`,
      );
      return;
    }
    setSignal(
      "wait",
      "Kuzatish",
      `Oxirgi shamda tasdiqlangan kesishma yo‘q · ${formatTime(closedCandle.time)}`,
    );
  }
}

function setSignal(type, title, detail) {
  elements.signalCard.className = `signal-card signal-${type}`;
  elements.signalTitle.textContent = title;
  elements.signalDetail.textContent = detail;
}

function start() {
  if (pollTimer !== null) {
    return;
  }
  elements.start.disabled = true;
  elements.stop.disabled = false;
  setConnection("idle", "Ulanmoqda");
  fetchQuote();
  pollTimer = window.setInterval(fetchQuote, POLL_INTERVAL_MS);
}

function stop() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  elements.start.disabled = false;
  elements.stop.disabled = true;
  setConnection("idle", "To‘xtatilgan");
}

elements.start.addEventListener("click", start);
elements.stop.addEventListener("click", stop);
elements.reset.addEventListener("click", () => {
  if (!window.confirm("Telefonda yig‘ilgan shamlar o‘chirilsinmi?")) {
    return;
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    showError(`Telefondagi tarixni o‘chirib bo‘lmadi: ${error.message}`);
    return;
  }
  series = emptySeries();
  lastSignalCandleTime = null;
  clearError();
  renderIndicators();
  setSignal("wait", "Ma’lumot kutilmoqda", "Yig‘ilgan tarix o‘chirildi. Signallarni boshlang.");
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && pollTimer !== null) {
    fetchQuote();
  }
});

renderIndicators();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    showError(`Ilovani offline saqlash yoqilmadi: ${error.message}`);
  });
}
