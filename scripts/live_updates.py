"""Reconcile recent ESPN finals and keep a prospective, pre-tip ledger."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import json
from update_games import DATA, download, parse

def read(name):
    return json.loads((DATA / name).read_text())

def save(name, value):
    path = DATA / name
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')
    tmp.replace(path)

def reconcile():
    doc = read('games.json')
    teams = read('standings.json')
    ids = {t['id'] for t in teams['teams']}
    games = {g['id']: g for g in doc['games']}
    now = datetime.now(timezone.utc)
    day = now.astimezone(ZoneInfo('America/New_York')).date()
    changed = False
    for offset in range(3):
        date = (day - timedelta(days=offset)).strftime('%Y%m%d')
        try:
            board = download('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=' + date)
            for event in board['events']:
                season = event['season']
                event['seasonType'] = {'type':season['type']}
                game = parse(event, season['year'], ids)
                if game and 'h' in game and games.get(game['id']) != game:
                    games[game['id']] = game
                    changed = True
        except (KeyError, ValueError, OSError) as error:
            print('::warning::Scoreboard unavailable', date, error)
    if changed:
        doc['games'] = sorted(games.values(), key=lambda g:(g['date'],g['id']))
        doc['reconciled_utc'] = now.isoformat()
        save('games.json', doc)
    return doc['games']

def settle(previous, predictions, games, now):
    ledger = dict(previous)
    for g in predictions:
        tip = datetime.fromisoformat(g['date'].replace('Z','+00:00'))
        if tip > now and tip-now <= timedelta(hours=24) and 'result' not in ledger.get(g['id'], {}):
            candidate = {k:g[k] for k in ('home','away','date','home_win_probability','injuries_in_model','model_name')}
            if "strength_home" in g and "elo_home" in g:
                candidate.update(candidate=g.get("candidate"),strength_home=g["strength_home"],elo_home=g["elo_home"])
            existing = ledger.get(g['id'], {})
            if any(existing.get(k) != v for k,v in candidate.items()) or ("strength_home" in existing and "strength_home" not in candidate):
                ledger[g['id']] = dict(candidate, recorded_utc=now.isoformat())
    for game in games:
        row = ledger.get(game['id'])
        if not row or 'h' not in game:
            continue
        if any(row[k]!=game[k] for k in ('home','away','date')):
            row['void'] = True
            row.pop('result', None)
        elif not row.get('void'):
            row['result'] = int(game['h'] > game['a'])
    return ledger

def track(predictions, games):
    path = 'model/track.json'
    old = read(path) if (DATA/path).exists() else {}
    save(path, settle(old, predictions, games, datetime.now(timezone.utc)))

if __name__ == '__main__':
    reconcile()
