"""Fill missing payout fields only when Koios confirms the exact pool epoch."""
import csv
import gzip
from concurrent.futures import ThreadPoolExecutor
import pools


def recover(row):
    pool, epoch = row[:2]
    try:
        result = pools.api('pool_history', {'_pool_bech32':pool,'_epoch_no':int(epoch)})
        if len(result)!=1:
            return False
        r=result[0]
        if int(r['epoch_no'])!=int(epoch) or int(r['block_cnt'])!=int(row[2]):
            return False
        if row[3] and str(r['active_stake'])!=row[3]:
            return False
        values=[r['pool_fees'],r['deleg_rewards']]
        if any(v is None or int(v)<0 for v in values):
            return False
        if any(old and int(old)!=int(new) for old,new in zip(row[-2:],values)):
            return False
        row[-2:]=[str(int(v)) for v in values]
        return True
    except (OSError, RuntimeError, ValueError, TypeError, KeyError):
        return False


if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=10) as executor:
        producers=pools.inventory(executor)
        for path in sorted(pools.OUT.glob('*.csv.gz')):
            with gzip.open(path,'rt') as f:
                reader=csv.reader(f)
                assert next(reader)==pools.FIELDS
                rows=list(reader)
            gaps=[r for r in rows if int(r[1])<=pools.REWARDED and int(r[2] or 0)
                  and (not r[-2] or not r[-1])]
            filled=sum(executor.map(recover,gaps))
            if filled:
                pools.write_csv(path,pools.FIELDS,rows)
            print(path.name,filled,'confirmed of',len(gaps),flush=True)
    pools.check(producers)
