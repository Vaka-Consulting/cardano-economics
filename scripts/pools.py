"""Resumable public Koios archive for the January 2027 Cardano Economics snapshot."""
import csv
import gzip
import io
import json
import re
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
OUT = DATA / 'pools'
INDEX = DATA / 'pool_index.csv'
CACHE = ROOT / '.cache' / 'koios'
FIRST, LAST, REWARDED = 208, 676, 675
FIELDS = 'pool_id epoch_no blocks active_stake fixed_cost margin pool_fees delegator_rewards'.split()
POOL = re.compile('pool1[a-z0-9]{51}$')
lock = threading.Lock()
calls = 0
next_request = 0.0


def api(endpoint, params, payload=None):
    global calls, next_request
    url = 'https://api.koios.rest/api/v1/' + endpoint + '?' + urlencode(params)
    body = json.dumps(payload, separators=(',', ':')).encode() if payload else None
    for attempt in range(3):
        with lock:
            if calls >= 4800:
                raise RuntimeError('Public request budget reached. Resume after reset.')
            time.sleep(max(0, next_request - time.monotonic()))
            next_request = time.monotonic() + 0.38
            calls += 1
        try:
            req = Request(url, body, headers={'Content-Type': 'application/json',
                                              'User-Agent': 'CardanoEconomics/1.0'})
            with urlopen(req, timeout=40) as response:
                rows = json.load(response)
            if not isinstance(rows, list):
                raise ValueError('Unexpected response')
            return rows
        except HTTPError as err:
            if err.code == 429:
                with lock:
                    calls = 4800
                raise
            if err.code < 500 or attempt == 2:
                raise
        except (ValueError, OSError):
            if attempt == 2:
                raise
        time.sleep(3 * 2**attempt)


def write_csv(path, header, rows):
    buf = io.StringIO()
    out = csv.writer(buf, lineterminator='\n')
    out.writerow(header)
    out.writerows(rows)
    raw = buf.getvalue().encode()
    if path.suffix == '.gz':
        raw = gzip.compress(raw, compresslevel=6, mtime=0)
    tmp = path.with_suffix('.part')
    tmp.write_bytes(raw)
    tmp.replace(path)


def count_blocks(ids):
    rows = api('pool_info', {'select': 'pool_id_bech32,block_count'}, {'_pool_bech32_ids':ids})
    counts = {r['pool_id_bech32']: int(r['block_count'] or 0) for r in rows}
    if set(counts) != set(ids):
        raise ValueError('Pool metadata page incomplete')
    return counts


def inventory(executor):
    if not INDEX.exists():
        pools = {}
        while True:
            page = api('pool_list', dict(select='pool_id_bech32,pool_status,retiring_epoch',
                                         order='pool_id_bech32.asc', offset=len(pools), limit=1000))
            for row in page:
                k = row['pool_id_bech32']
                if not POOL.fullmatch(k) or k in pools:
                    raise ValueError('Invalid pool ID or overlapping registry pages')
                pools[k] = row
            if len(page) < 1000:
                break
        ids = sorted(pools)
        counts = {}
        for batch in executor.map(count_blocks, [ids[i:i+15] for i in range(0,len(ids),15)]):
            counts.update(batch)
        if not counts or not any(counts.values()):
            raise ValueError('Empty registry')
        write_csv(INDEX, ['pool_id','status','retiring_epoch','lifetime_blocks'],
                  ([k,pools[k]['pool_status'],pools[k]['retiring_epoch'],counts[k]] for k in ids))
    with INDEX.open() as f:
        return {r['pool_id']: int(r['lifetime_blocks']) for r in csv.DictReader(f)
                if int(r['lifetime_blocks']) > 0}


def history(k):
    if not POOL.fullmatch(k):
        raise ValueError('Invalid pool ID')
    path = CACHE / k
    if path.exists():
        return json.loads(path.read_text())
    raw = api('pool_history', {'_pool_bech32':k,
        'select':'epoch_no,block_cnt,active_stake,fixed_cost,margin,pool_fees,deleg_rewards'})
    if not raw or len(raw) >= 1000:
        raise ValueError('Empty or truncated history: ' + k)
    records = {}
    for r in raw:
        e = int(r['epoch_no'])
        if not FIRST <= e <= LAST:
            continue
        if e in records:
            raise ValueError('Duplicate epoch ' + k)
        records[e] = [k,e,r['block_cnt'],r['active_stake'],r['fixed_cost'],r['margin'],
                      r['pool_fees'] if e<=REWARDED else None,
                      r['deleg_rewards'] if e<=REWARDED else None]
    if LAST not in records and REWARDED in records:
        extra = api('pool_blocks', {'_pool_bech32':k, '_epoch_no':LAST})
        if extra:
            records[LAST]=[k,LAST,len({r['block_hash'] for r in extra if r['epoch_no']==LAST}),
                           None,None,None,None,None]
    result = [records[e] for e in sorted(records)]
    path.write_text(json.dumps(result))
    return result


def check(producers, complete=True):
    blocks, payouts, n, blanks, missing_blocks = (Counter() for _ in range(5))
    seen = set()
    size = 0
    for path in sorted(OUT.glob('*.csv.gz')):
        prev = ('',0)
        with gzip.open(path,'rt') as f:
            for row in csv.DictReader(f):
                k,e = row['pool_id'],int(row['epoch_no'])
                if (k,e)<=prev or k not in producers or not FIRST<=e<=LAST or k[5]!=path.name[0]:
                    raise ValueError('Bad key or duplicate '+str((k,e)))
                prev = (k,e)
                size += 1
                seen.add(k)
                if not row['blocks']:
                    missing_blocks[e]+=1
                b = int(row['blocks'] or 0)
                blocks[e]+=b
                n[e]+=int(b>0)
                if e<=REWARDED:
                    payouts[e]+=int(row['pool_fees'] or 0)+int(row['delegator_rewards'] or 0)
                    if b and (not row['pool_fees'] or not row['delegator_rewards']):
                        blanks[e]+=1
    with (DATA/'epoch_info.csv').open() as f:
        network={int(r['epoch_no']):r for r in csv.DictReader(f)}
    if list(network) != list(range(FIRST,LAST+1)):
        raise ValueError('Unexpected network coverage')
    header='epoch_no producing_pools pool_blocks network_blocks pool_payouts network_rewards producing_rows_without_reward rows_without_block_count'.split()
    rows=[[e,n[e],blocks[e],r['blk_count'],payouts[e] if e<=REWARDED else None,
           r['total_rewards'],blanks[e] if e<=REWARDED else None,missing_blocks[e]] for e,r in network.items()]
    write_csv(DATA/'coverage.csv',header,rows)
    missing=sorted(set(producers)-seen)
    print(f'{len(seen)} pool histories, {size} pool epochs, {len(missing)} IDs without snapshot rows')
    print('Producing rows missing payout fields:',sum(blanks.values()))
    print('Epochs with differing block totals from epoch 257:',
          sum(blocks[e]!=int(network[e]['blk_count']) for e in network if e>=257))
    if complete and missing:
        raise ValueError('Review missing pools: '+str(missing[:5]))


def safe_history(k):
    try:
        return history(k)
    except (OSError, ValueError, KeyError, RuntimeError) as exc:
        print('Incomplete history:',k,type(exc).__name__,str(exc)[:120],flush=True)
        return []


def partition(executor, producers, prefix):
    dest=OUT/(prefix+'.csv.gz')
    rows=[]
    present=set()
    if dest.exists():
        with gzip.open(dest,'rt') as stream:
            reader=csv.reader(stream)
            assert next(reader)==FIELDS
            for row in reader:
                rows.append(row)
                present.add(row[0])
    ids=sorted(k for k in producers if k[5]==prefix and k not in present)
    if not ids:
        return
    for group in executor.map(safe_history,ids):
        rows.extend(group)
    if rows:
        rows.sort(key=lambda x:(x[0],int(x[1])))
        write_csv(dest,FIELDS,rows)
        print(prefix,len({r[0] for r in rows}),len(rows),flush=True)


def main():
    OUT.mkdir(exist_ok=True)
    CACHE.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=8) as executor:
        producers=inventory(executor)
        print('Pool IDs with recorded blocks:',len(producers),flush=True)
        for attempt in range(2):
            for prefix in sorted({k[5] for k in producers}):
                if calls>=4800:
                    break
                partition(executor,producers,prefix)
    check(producers)


if __name__=='__main__':
    main()
