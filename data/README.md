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

## Individual pools

The snapshot lists 6,185 pool IDs. The archive contains 896,634 pool-epoch rows for 3,412 pools with recorded production, including 1,508 already retired at collection. Across epochs 257–676, aggregated block counts match the network totals in every epoch. The pool archive does not include individual histories for registry entries with no recorded production.

[pool_index.csv](pool_index.csv) lists pool IDs from Koios, including retired pools. The status, retirement announcement and lifetime block count reflect the registry at collection time. Lifetime counts can include blocks after the archive cutoff. They determine which histories to request.

[Pool histories](pools/) are gzip-compressed CSVs, partitioned by the first character following `pool1` in each pool ID. A partition contains all available epochs in the snapshot for its pools, ordered by pool ID and epoch. Use `gzip.open(path, "rt")` and Python’s `csv.DictReader` to read them.

| Field | Meaning |
| --- | --- |
| `pool_id`, `epoch_no` | Pool ID and earning epoch, together identifying a record |
| `blocks` | Blocks produced by the pool that epoch |
| `active_stake` | Active stake in lovelace |
| `fixed_cost`, `margin` | Declared fixed fee in lovelace and fractional pool margin |
| `pool_fees`, `delegator_rewards` | Koios `pool_fees` and `deleg_rewards`, in lovelace |

For an observed gross payout, add both reward fields when present. For the economic model, apply the chosen fee and margin to that gross payout once. Exclude stake returns on the operator’s own pledge from operating income. Do not add network transaction fees again.

[coverage.csv](coverage.csv) compares the sums of available pool fields with separate network totals. Earlier epochs include federated block production. Differences can also arise from missing fields, reward accounting and reporting lags. Check the missing-field counts before treating sums as complete. An explicit zero-block row differs from an absent row. Missing rewards are not proof that a pool earned zero.

[Individual payout checks](../scripts/recheck.py) request any missing reward fields for block-producing pools through epoch 675. The script accepts amounts only for a matching epoch, block count and available stake value, and keeps any existing reported amounts consistent. The first recheck recovered 354 records. Of 470,290 producing rows through epoch 675, 671 still have missing payout fields. Use the coverage file to identify affected epochs. Epoch 676 is intentionally excluded from these checks because its payout was pending.

## Reproduce and check

Run `python3 tests/archive.py` from the repository root to check the saved files offline. The check verifies internal consistency and keeps differences with network totals visible.

The [collector](../scripts/pools.py) uses the public Koios endpoints `pool_list`, `pool_info`, `pool_history` and, where needed, `pool_blocks`. The last endpoint can supply block counts without stake or fee data. The collector limits request frequency and halts on rate limiting. It writes completed partitions atomically and skips existing files on rerun.

To resume this snapshot, run `python3 scripts/pools.py` or manually dispatch the [archive workflow](../.github/workflows/pool-history.yml) on main. The workflow rechecks missing payouts, runs the archive tests and commits completed partitions to main. For a local payout recheck run `python3 scripts/recheck.py`. It has no schedule. Its epoch cutoffs are specific to this snapshot. Extending the history requires new network data, a refreshed registry and a new collection window.
