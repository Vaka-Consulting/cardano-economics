// Run the same scripts as index.html, with minimal DOM and canvas stand-ins.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const noop = () => {};
const controls = {};
function control(id) {
  return (controls[id] ??= {
    style: { setProperty: noop },
    checked: true,
    append: noop,
    setAttribute: noop,
    closest: () => ({}),
  });
}
const canvas = {
  clientWidth: 810,
  clientHeight: 355,
  getContext: () => new Proxy({}, { get: () => noop }),
};
const document = {
  getElementById: control,
  querySelector: () => canvas,
  querySelectorAll: () => [],
  createElement: () => ({
    set innerHTML(html) {
      for (const [, value, id] of html.matchAll(
        /value="([^"]+)" id="([^"]+)"/g,
      ))
        control(id).value = value;
      for (const [, id, value] of html.matchAll(
        /id="(r\w+)"[^>]+value="([^"]+)"/g,
      ))
        control(id).value = value;
    },
  }),
};
const context = vm.createContext({
  document,
  devicePixelRatio: 1,
  ResizeObserver: class {
    observe() {}
  },
  Date: class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [2027, 0, 1]));
    }
  },
});
const run = (code) => vm.runInContext(code, context);
for (const file of ["history.js", "simulation.js", "app.js"])
  run(fs.readFileSync("docs/" + file, "utf8"));
const expected = {
  aggregate: 0.17873502527,
  median: 0.24249007727,
  percentile: 3.75154555658,
  theory: 0.0684205837,
};
for (const [name, price] of Object.entries(expected)) {
  run('mode("' + name + '")');
  const current = run("data[today]");
  assert(Math.abs(current.price - price) < 1e-8, name);
  assert(run("data.slice(4).every(d=>d.price>0)"));
  assert(!control("results").innerHTML.includes("<br>"));
  if (name === "median") assert.equal(current.breakdown.length, 2);
}
run("mode('aggregate')");
const test = run(
  "calculate({pools:[{duration:18,payouts:[300]},{duration:9,payouts:[100,200]}]},1,220)",
);
assert(
  Math.abs(
    test.price -
      (220 * 12 * 27) / 73 / (170 + 130 * 0.03 + 100 + 170 + 30 * 0.03),
  ) < 1e-9,
);
control("inflate").checked = false;
run("horizon(20)");
assert(run("data.every(d=>d.cost===220)"));
control("reset").onclick();
assert.equal(run("years"), 10);
console.log("Calculator checks passed");
