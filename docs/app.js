const $ = (id) => document.getElementById(id),
  cv = document.querySelector("canvas"),
  ctx = cv.getContext("2d");
const fields = [
  ["base", "usd", "Monthly cost", "$", 220, 1, 2000, 1],
  ["base", "share", "Pools covering costs", "%", 90, 1, 100, 1],
  ["base", "pools", "Stake pools", "", 500, 1, 3000, 1],
  ["base", "fixed", "Fixed fee per epoch", "₳", 170, 170, 1500, 1],
  ["base", "margin", "Pool margin", "%", 3, 0, 100, 0.1],
  ["rates", "infl", "Annual inflation", "%", 2.5, -5, 15, 0.1],
  [
    "network",
    "rewards",
    "Payout baseline (M ADA)",
    "",
    6.061,
    0.001,
    50,
    0.001,
  ],
  ["network", "decay", "Annual reward decline", "%", 11, 0, 50, 0.1],
  ["network", "fees", "Fees per epoch", "₳", 40025, 0, 2000000, 1],
  ["network", "growth", "Annual fee growth", "%", 0, -50, 100, 0.1],
];
let years = 10,
  data = [],
  v = {},
  pos = -1;
for (const [group, id, name, unit, d, min, max, step] of fields) {
  let div = document.createElement("div");
  div.className = "field";
  div.innerHTML =
    '<label><span id="' +
    id +
    'Label">' +
    name +
    "</span>" +
    "<span class=num>" +
    (unit == "%" ? "" : unit) +
    '<input type=number aria-label="' +
    name +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    d +
    '" id="' +
    id +
    '">' +
    (unit == "%" ? "%" : "") +
    '</span></label><input aria-label="' +
    name +
    ' slider" type=range id="r' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    d +
    '">';
  $(group).append(div);
  let a = $(id),
    b = $("r" + id);
  b.oninput = () => {
    a.value = b.value;
    run();
  };
  a.oninput = () => {
    if (a.value !== "" && +a.value >= min && +a.value <= max) {
      b.value = a.value;
      run();
    }
  };
  a.onchange = () => {
    b.value = a.value || d;
    a.value = b.value;
    run();
  };
}
const fmt = (n, d = 0) =>
    n.toLocaleString("en-US", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }),
  price = (n) => "$" + fmt(n, 4),
  date = (i) =>
    new Date(Date.UTC(2020, 6 + i, 1)).toLocaleString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
const key = (i) => new Date(Date.UTC(2020, 6 + i, 1)).toISOString().slice(0, 7),
  now = new Date(),
  today = (now.getFullYear() - 2020) * 12 + now.getMonth() - 6;
let latest,
  cpi,
  marketMonth,
  reserves = 5913813330,
  series = [];
function last(field) {
  for (let i = today - 1; i >= 0; i--)
    if (historyData[key(i)]?.[field]) return i;
}
function defaults() {
  latest = last("r");
  cpi = last("c");
  marketMonth = last("p");
  let base = historyData[key(latest)];
  for (let f of fields.filter((f) => ["fees", "rewards"].includes(f[1]))) {
    let id = f[1],
      same = +$(id).value === f[4];
    f[4] = id == "fees" ? Math.round(base.f) : +(base.r / 1e6).toFixed(3);
    if (same) $(id).value = $("r" + id).value = f[4];
  }
}
const windows = {},
  epochs = fixture.epochs;
for (const row of epochs) {
  let p = row[3],
    blocks = 0;
  for (let j = 1; j < p.length; j += 2) blocks += p[j];
  row.push(row[2] / blocks);
}
function windowFor(idx) {
  const rows = epochs.slice(idx - 17, idx + 1),
    first = rows[0][0],
    last = rows[17][0],
    byId = new Map();
  let total = 0;
  for (const [, month, r, p, unit] of rows) {
    total += r;
    for (let j = 0; j < p.length; j += 2) {
      let id = p[j],
        pool = byId.get(id);
      if (!pool) {
        const [join, exit] = fixture.life[id];
        pool = {
          duration: Math.min(exit, last + 1) - Math.max(join, first),
          payouts: [],
        };
        byId.set(id, pool);
      }
      pool.payouts.push(unit * p[j + 1]);
    }
  }
  return { first, last, total: total / 18, pools: Array.from(byId.values()) };
}
for (let i = 17; i < epochs.length; i++)
  if (epochs[i + 1]?.[1] !== epochs[i][1]) windows[epochs[i][1]] = windowFor(i);
const recent = windowFor(epochs.length - 1);
let selected = "aggregate";
const labels = {
  aggregate: "Aggregate",
  median: "Median",
  percentile: "Percentile",
  theory: "Theoretical",
};
function mode(name) {
  selected = name;
  for (let b of document.querySelectorAll("#switcher button"))
    b.setAttribute("aria-pressed", b.id === name);
  $("pools").closest(".field").hidden = name !== "theory";
  $("share").closest(".field").hidden = name !== "percentile";
  run();
}
function calculate(g, scale, cost, showRows = false) {
  if (!g) return {};
  const fixedFee = v.fixed;
  const theoretical = selected === "theory",
    aggregate = selected === "aggregate";
  const count = theoretical ? v.pools : g.pools.length;
  let fees = 0,
    gross = 0,
    duration = 0;
  const scores = aggregate ? null : new Float64Array(count);
  if (theoretical) {
    gross = g.total * scale;
    duration = count;
    fees = Math.min(gross, v.fixed * count);
  } else {
    for (let i = 0; i < count; i++) {
      let row = g.pools[i],
        amount = 0,
        fee = 0;
      for (let j = 0; j < row.payouts.length; j++) {
        let r = row.payouts[j] * scale;
        amount += r;
        fee += r < fixedFee ? r : fixedFee;
      }
      duration += row.duration;
      gross += amount;
      fees += fee;
      if (scores)
        scores[i] =
          ((fee + ((amount - fee) * v.margin) / 100) * 73) / row.duration;
    }
  }
  const margin = ((gross - fees) * v.margin) / 100,
    income = ((margin + fees) * 73) / duration;
  let rate = 1 / income,
    breakdown;
  const ranked = showRows && !aggregate && !theoretical ? scores.slice() : null;
  if (!aggregate && !theoretical) {
    scores.sort();
    if (selected === "median")
      rate =
        (1 / scores[Math.floor((count - 1) / 2)] +
          1 / scores[Math.floor(count / 2)]) /
        2;
    else rate = 1 / scores[count - Math.ceil((count * v.share) / 100)];
  }
  if (ranked) {
    const ranks =
      selected === "median"
        ? [Math.ceil(count / 2), Math.floor(count / 2) + 1]
        : [Math.ceil((count * v.share) / 100)];
    breakdown = [...new Set(ranks)].map((rank) => {
      const target = scores[count - rank];
      // Resolve equal incomes in fixture order, keeping distinct middle pools.
      let skip = 0;
      while (rank > skip + 1 && scores[count - rank + skip + 1] === target)
        skip++;
      let idx = -1;
      do {
        idx = ranked.indexOf(target, idx + 1);
      } while (skip-- > 0);
      const row = g.pools[idx];
      let pool = 0,
        fixed = 0;
      for (const payout of row.payouts) {
        const amount = payout * scale;
        pool += amount;
        fixed += Math.min(amount, fixedFee);
      }
      pool /= row.duration;
      fixed /= row.duration;
      return {
        rank,
        pool,
        fixed,
        margin: ((pool - fixed) * v.margin) / 100,
        income: target,
        price: (cost * 12) / target,
      };
    });
  }
  return {
    breakdown,
    count,
    first: g.first,
    last: g.last,
    pool: gross / duration,
    fixed: fees / duration,
    margin: margin / duration,
    income,
    price: cost * 12 * rate,
    flat: v.usd * 12 * rate,
    aggregatePrice: (cost * 12) / income,
  };
}
function run() {
  pos = -1;
  $("tip").hidden = true;
  for (let [, id] of fields) {
    let b = $("r" + id);
    v[id] = +b.value;
    b.style.setProperty("--v", (100 * (v[id] - b.min)) / (b.max - b.min) + "%");
  }
  let on = $("inflate").checked;
  $("rates").hidden = !on;
  $("flat").disabled = !on;
  let base = historyData[key(latest)],
    ratio = (v.rewards * 1e6) / (reserves * 0.003 + base.f),
    index = historyData[key(cpi)].c,
    lastIndex;
  data = Array.from({ length: today + 12 * years + 1 }, (_, i) => {
    let old = i < today,
      o = historyData[key(i)] || {},
      t = (i - latest - 1) / 12;
    lastIndex = o.c || lastIndex;
    let cost =
      v.usd *
      (!on
        ? 1
        : old
          ? lastIndex / index
          : (1 + v.infl / 100) ** ((i - today) / 12));
    let total = old
      ? o.r
      : ratio *
        (reserves * 0.003 * (1 - v.decay / 100) ** t +
          v.fees * (1 + v.growth / 100) ** t);
    let group = old ? windows[key(i)] : recent;
    return {
      month: date(i),
      cost,
      market: o.p,
      fees: old ? o.f : v.fees * (1 + v.growth / 100) ** t,
      ...calculate(
        group,
        old ? 1 : total / recent.total,
        cost,
        i === today || i === today + 12 * years,
      ),
    };
  });
  let a = data[today],
    b = data.at(-1),
    pct = 100 * (b.price / a.price - 1);
  $("modeNote").textContent = {
    aggregate:
      "Combined costs divided by combined operator earnings for all producing pools. Individual pools can still run at a loss.",
    median:
      "The middle break-even price across all producing pools. Each pool has equal weight.",
    percentile:
      "The lowest ADA price at which at least " +
      v.share +
      "% of producing pools cover their own costs.",
    theory:
      "Network rewards are divided equally among " +
      fmt(v.pools) +
      " pools. Each pool earns rewards every epoch.",
  }[selected];
  $("metric").textContent =
    selected === "percentile"
      ? v.share + "% coverage"
      : labels[selected] + " break-even";
  const pair = a.breakdown?.length === 2;
  $("poolTitle").textContent = {
    aggregate: "Mean per operating pool",
    median: "Median pool economics",
    percentile: "Pool at " + v.share + "% coverage",
    theory: "Theoretical pool",
  }[selected];
  $("tableBasis").textContent = {
    aggregate: "Weighted by the number of epochs each pool operated.",
    median: pair
      ? "Each figure averages the two middle pools ranked by break-even price."
      : "The middle pool ranked by break-even price at each date.",
    percentile:
      "The pool that brings coverage to at least " +
      v.share +
      "% at each date.",
    theory:
      "One of " + fmt(v.pools) + " pools sharing network rewards equally.",
  }[selected];
  const rows = [
    ["pool", "Gross rewards / epoch"],
    ["fixed", "Fixed fee / epoch"],
    ["margin", "Margin / epoch"],
    ["income", "Annualised operator income"],
    ["price", "Break-even / ADA"],
  ];
  if (selected === "percentile") rows.unshift(["rank", "Rank by price"]);
  function values(d, id) {
    if (id === "price") return price(d.price);
    const entries = d.breakdown || [d];
    const value =
      entries.reduce((sum, row) => sum + row[id], 0) / entries.length;
    return id === "rank" ? fmt(value) : "₳" + fmt(value, 2);
  }
  $("results").innerHTML =
    "<tr><th>Metric</th><th>" +
    a.month +
    "</th><th>" +
    b.month +
    "</th></tr>" +
    rows
      .map(
        ([id, n]) =>
          "<tr><td>" +
          n +
          "</td><td>" +
          values(a, id) +
          "</td><td>" +
          values(b, id) +
          "</td></tr>",
      )
      .join("");
  $("coverage").textContent =
    "Log scale · Simulated break-even · 90-day windows · ADA/USD through " +
    date(marketMonth) +
    " · US CPI through " +
    date(cpi);
  draw();
}
function draw() {
  let w = cv.clientWidth,
    h = cv.clientHeight,
    r = devicePixelRatio,
    l = 58,
    R = w - 18,
    B = h - 30,
    T = 35,
    N = data.length - 1;
  cv.width = w * r;
  cv.height = h * r;
  ctx.scale(r, r);
  series = [["price", "#245bf4", "Break-even"]];
  if ($("market").checked) series.push(["market", "#c66706", "ADA/USD"]);
  if ($("inflate").checked && $("flat").checked)
    series.push(["flat", "#008878", "Flat costs"]);
  let vals = data
      .flatMap((d) => series.map(([k]) => d[k]))
      .filter((n) => n > 0)
      .map(Math.log10),
    lo = Math.min(...vals),
    hi = Math.max(...vals),
    span = Math.max(0.15, hi - lo);
  if (!vals.length) {
    ctx.fillStyle = "#596982";
    ctx.textAlign = "center";
    ctx.fillText("Lower the pool target to see results.", w / 2, h / 2);
    return;
  }
  lo -= span * 0.08;
  hi += span * 0.08;
  let x = (i) => l + ((R - l) * i) / N,
    y = (n) => B - ((B - T) * (Math.log10(n) - lo)) / (hi - lo);
  ctx.font = "12px Arial";
  ctx.textAlign = "right";
  ctx.fillStyle = "#576880";
  function line(a, b, c, d, color, dash = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
  }
  ctx.fillStyle = "#f2f6ff";
  ctx.fillRect(x(today), T, R - x(today), B - T);
  ctx.fillStyle = "#576880";
  let prev = B + 30;
  for (let j = Math.floor(lo); j <= Math.ceil(hi); j++)
    for (let z of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9]) {
      let n = z * 10 ** j,
        Y = y(n);
      if (Y < T || Y > B || prev - Y < 34) continue;
      prev = Y;
      ctx.fillText(
        "$" + (n >= 10000 ? n.toExponential(0) : Number(n.toPrecision(3))),
        l - 8,
        Y + 4,
      );
      line(l, Y, R, Y, "#dce3ee", [3, 4]);
    }
  ctx.textAlign = "center";
  let gap = Math.ceil((54 * N) / (R - l) / 12);
  for (let i = 6; i <= N; i += gap * 12)
    ctx.fillText(2020 + Math.ceil(i / 12), x(i), h - 7);
  line(x(today), T, x(today), B, "#64779b", [3, 3]);
  ctx.fillStyle = "#304873";
  ctx.fillText(date(today), x(today), 20);
  function path(k, color, start, end, dash, width) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    let pen = false;
    for (let i = start; i <= end; i++) {
      let n = data[i][k];
      if (!n) {
        pen = false;
        continue;
      }
      ctx[pen ? "lineTo" : "moveTo"](x(i), y(n));
      pen = true;
    }
    ctx.stroke();
  }
  if ($("flat").checked && $("inflate").checked)
    path("flat", "#008878", 0, N, [3, 4], 2);
  if ($("market").checked) path("market", "#c66706", 0, today, [], 2);
  path("price", "#245bf4", 0, today, [], 2.8);
  path("price", "#245bf4", today, N, [7, 4], 2.8);
  function dot(i, k, c) {
    if (!data[i][k]) return;
    ctx.beginPath();
    ctx.arc(x(i), y(data[i][k]), 4, 0, 7);
    ctx.fillStyle = c;
    ctx.fill();
  }
  dot(today, "price", "#245bf4");
  dot(N, "price", "#245bf4");
  if (pos >= 0) {
    let d = data[pos],
      t = $("tip");
    line(x(pos), T, x(pos), B, "#71809c");
    t.hidden = false;
    t.innerHTML = "<b>" + d.month + "</b>";
    for (let [k, c, name] of series)
      if (d[k]) {
        dot(pos, k, c);
        t.innerHTML += "<br>" + name + " " + price(d[k]);
      }
    if (d.count)
      t.innerHTML +=
        "<br>" +
        fmt(d.count) +
        (selected === "theory" ? " equal pools" : " producers") +
        "<br>Epochs " +
        d.first +
        "–" +
        d.last;
    else t.innerHTML += "<br>No complete window";
    if (d.fees) t.innerHTML += "<br>Fees/epoch ₳" + fmt(d.fees);
    t.innerHTML += "<br>Cost $" + fmt(d.cost, 2) + "/mo";
    t.style.left =
      Math.max(
        0,
        Math.min(
          w - t.offsetWidth,
          x(pos) + (pos > N / 2 ? -t.offsetWidth - 12 : 12),
        ),
      ) + "px";
  }
}
cv.onpointermove = cv.onpointerdown = (e) => {
  pos = Math.min(
    data.length - 1,
    Math.max(
      0,
      Math.round(
        ((e.clientX - cv.getBoundingClientRect().left - 58) /
          (cv.clientWidth - 76)) *
          (data.length - 1),
      ),
    ),
  );
  draw();
};
cv.onpointerleave = cv.onblur = () => {
  pos = -1;
  $("tip").hidden = true;
  draw();
};
cv.onkeydown = (e) => {
  if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    pos = Math.max(
      0,
      Math.min(data.length - 1, pos + (e.key == "ArrowRight" ? 1 : -1)),
    );
    draw();
  }
};
function horizon(n) {
  years = n;
  document
    .querySelectorAll(".tabs button")
    .forEach((b) => b.classList.toggle("active", parseInt(b.textContent) == n));
  run();
}
document
  .querySelectorAll(".tabs button")
  .forEach((b) => (b.onclick = () => horizon(parseInt(b.textContent))));
$("inflate").onchange = run;
$("reset").onclick = () => {
  for (let [, id, , , d] of fields) $(id).value = $("r" + id).value = d;
  $("flat").checked = $("market").checked = $("inflate").checked = true;
  mode("aggregate");
  horizon(10);
};
$("market").onchange = $("flat").onchange = run;
defaults();
mode("aggregate");
new ResizeObserver(draw).observe(cv);
