# Historical data

The first snapshot covers Shelley to the last completed epoch on 1 January 2027 UTC. Values are as reported by the providers. Blank fields mean unavailable or inapplicable. Monetary blockchain fields use lovelace (1 ADA = 1,000,000 lovelace). Rates are fractions.

| File | Contents |
| --- | --- |
| [epoch_info.csv](epoch_info.csv) | Epochs 208–676. Start and end are Unix seconds in UTC. Network fees are already reflected in distributed rewards. Rewards for epoch 676 were pending. |
| [epoch_params.csv](epoch_params.csv) | Economic parameters for epochs 208–677, including k, minimum fixed cost, expansion rate and treasury cut. |
| [totals.csv](totals.csv) | Opening ledger balances for epochs 209–677. The fees balance is separate from transaction fees earned during that epoch. |
| [ada_usd.csv](ada_usd.csv) | Closing USD prices for completed Kraken ADA/USD weeks, labelled by UTC week end. |
| [cpi.csv](cpi.csv) | Monthly US CPI-U, all items, unadjusted, from July 2020. October 2025 is missing. |

## Provenance

- [Koios REST API](https://api.koios.rest/) mainnet `epoch_info`, `epoch_params` and `totals`. Selected fields are ordered by epoch. Supply and treasury changes can include other flows, so reserve changes alone do not measure gross monetary expansion.
- [Kraken OHLC](https://api.kraken.com/0/public/OHLC?pair=ADAUSD&interval=10080), weekly candles. Monthly prices in the review site average the available weekly closes.
- [US Bureau of Labor Statistics via FRED](https://fred.stlouisfed.org/series/CPIAUCNS), series CPIAUCNS. The website carries the last available index forward when needed.
