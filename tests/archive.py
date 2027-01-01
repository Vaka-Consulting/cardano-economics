"""Verify the committed archive offline. Run from the repository root."""
import csv
import gzip
from collections import Counter
from pathlib import Path


def read_table(path, key):
    with open(path, newline='') as stream:
        rows = list(csv.DictReader(stream))
    result = {row[key]: row for row in rows}
    assert len(result) == len(rows), f'Duplicate key in {path}'
    return result


def sequence(name, start, end):
    raw = read_table(f'data/{name}.csv', 'epoch_no')
    result = {int(e): r for e, r in raw.items()}
    assert list(result) == list(range(start, end+1)), name
    return result


def network_checks():
    network = sequence('epoch_info', 208, 676)
    sequence('epoch_params', 208, 677)
    for row in sequence('totals', 209, 677).values():
        assert int(row['supply']) + int(row['reserves']) == 45_000_000_000_000_000
    for e, row in network.items():
        assert int(row['end_time']) - int(row['start_time']) == 432000
        if e > 208:
            assert row['start_time'] == network[e-1]['end_time']
    cpi = read_table('data/cpi.csv', 'month')
    assert len(cpi) == 77 and not cpi['2025-10']['cpi_u']
    prices = read_table('data/ada_usd.csv', 'week_end_utc')
    assert len(prices) == 340 and all(float(r['close_usd']) > 0 for r in prices.values())
    print(f'{len(network)} network epochs, {len(prices)} weekly closes, {len(cpi)} CPI months checked')
    return network


def pool_checks(network):
    registry = read_table('data/pool_index.csv', 'pool_id')
    expected = {k for k, r in registry.items() if int(r['lifetime_blocks']) > 0}
    actual = set()
    blocks, producers, paid, unknown, missing = (Counter() for _ in range(5))
    count = 0
    for path in sorted(Path('data/pools').glob('*.csv.gz')):
        previous = ('', 0)
        with gzip.open(path, 'rt', newline='') as stream:
            for row in csv.DictReader(stream):
                k, e = row['pool_id'], int(row['epoch_no'])
                assert e in network and k in expected and k[5] == path.name[0]
                assert (k, e) > previous
                previous = (k, e)
                actual.add(k)
                count += 1
                n = int(row['blocks'] or 0)
                assert n >= 0
                blocks[e] += n
                producers[e] += n > 0
                unknown[e] += not row['blocks']
                fee, deleg = row['pool_fees'], row['delegator_rewards']
                if e <= 675:
                    paid[e] += int(fee or 0) + int(deleg or 0)
                    missing[e] += (n > 0 and (not fee or not deleg))
                else:
                    assert not fee and not deleg
    assert actual == expected, f'{len(expected - actual)} producer IDs without rows'
    for e, r in sequence('coverage', 208, 676).items():
        assert int(r['producing_pools']) == producers[e]
        assert int(r['pool_blocks']) == blocks[e]
        assert r['network_blocks'] == network[e]['blk_count']
        assert r['network_rewards'] == network[e]['total_rewards']
        assert int(r['rows_without_block_count']) == unknown[e]
        if e <= 675:
            assert int(r['pool_payouts']) == paid[e]
            assert int(r['producing_rows_without_reward']) == missing[e]
    print(f'{len(actual)} producer histories, {count} pool-epoch records checked')
    print('Producing rows with unavailable reward fields through epoch 675:', sum(missing.values()))


if __name__ == '__main__':
    pool_checks(network_checks())
