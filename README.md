# Cardano Economics

Explore the ADA price that covers a Cardano stake pool operator’s costs. The calculator compares historical ADA/USD prices with break-even estimates and projects costs over 5, 10 or 20 years.

**Review version.** The website uses simulated pool activity, saved network rewards, US CPI and ADA/USD prices. The historical archive in [data](data/) is separate. The calculator does not load individual pool records from it.

## Run locally

From the repository root, run `python -m http.server 8000 --directory docs` and open [localhost:8000](http://localhost:8000). No build, API key or database is required.

## How to read the chart

A producing pool made at least one block in the preceding 18 completed epochs (90 days). Costs include every epoch the pool operated in that window, even if it earned nothing. Income includes the fixed fee and margin, excluding returns on pledged ADA.

| Mode | What the price represents |
| --- | --- |
| Aggregate | Combined costs divided by combined operator income. Some pools may still lose money. |
| Median | Middle individual price, averaging the two central prices for an even count. |
| Percentile | Lowest price at which the selected share of producing pools covers costs. |
| Theoretical | Equal distribution of rewards across the selected number of pools. |

The dashed line is a scenario, not a forecast of ADA’s market price. The current simulation holds block shares constant and assumes an editable annual decline in reserve-funded payouts. See **Methodology** on the site for formulas and a worked example.

## Maintain the site

- [docs/index.html](docs/index.html), [docs/style.css](docs/style.css) and [docs/app.js](docs/app.js) contain the interface and calculator.
- [docs/history.js](docs/history.js) holds the monthly reference series. [scripts/simulate.py](scripts/simulate.py) recreates the seeded fixture in `docs/simulation.js` using Python 3.12.
- Run `node tests/calculator.cjs` to check the four modes, median display, operating periods, inflation and reset.
- For a future GitHub Pages release, use the `main` branch and `/docs` folder. Publishing is a separate step.

## Sources

[Koios](https://api.koios.rest/) · [AdaStat](https://api.adastat.net/) · [Kraken ADA/USD](https://www.kraken.com/prices/cardano) · [US CPI-U via FRED](https://fred.stlouisfed.org/series/CPIAUCNS) · [Cardano Foundation infrastructure survey](https://cardanofoundation.org/blog/infrastructure-survey-2026) · [Cardano brand assets](https://cardano.org/brand-assets/)

## Historical archive

[Browse the data and coverage notes](data/README.md) for epoch totals, monetary parameters, reserves, USD prices, inflation and individual pool histories. The archive covers 469 completed epochs (208–676) and 3,412 producing pools, including retired pools. Payout fields remain incomplete for 671 producing records through epoch 675. Epoch 676 rewards were pending at collection. Use [coverage.csv](data/coverage.csv) to check each epoch before using it in a calculation.

Run `python3 tests/archive.py` to verify the stored archive offline. The collector is separate from the website. No API credentials are required to view the site or read the archive.
