import unittest
from datetime import datetime, timezone, timedelta
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from live_updates import settle
from update_games import parse

class LiveUpdates(unittest.TestCase):
    def test_freeze_and_void(self):
        now = datetime(2026,12,15,tzinfo=timezone.utc)
        game = dict(id='9', home='1', away='2', date='2026-12-15T02:00Z',
                    home_win_probability=.6, injuries_in_model=False, model_name='baseline')
        old = settle({}, [game], [], now)
        late = dict(game, home_win_probability=.95)
        final = dict(game, h=101, a=110)
        record = settle(old, [late], [final], now+timedelta(hours=5))
        self.assertEqual(record['9']['home_win_probability'],.6)
        self.assertEqual(record['9']['result'],0)
        self.assertNotIn('result',settle(old, [], [dict(final,date='2026-12-16T02:00Z')], now)['9'])
        self.assertFalse(settle({}, [game], [], now+timedelta(hours=2)))

    def test_in_progress_has_no_training_label(self):
        sides=[dict(team={'id':str(i)},homeAway=side,score='50') for i,side in enumerate(['home','away'])]
        event=dict(id='1', date='2026-12-15T02:00Z', season={'year':2027},seasonType={'type':2},
                   competitions=[dict(competitors=sides,status={'type':{'name':'STATUS_IN_PROGRESS','state':'in'}})])
        game=parse(event,2027,{'0','1'})
        self.assertTrue(game['live'])
        self.assertNotIn('h',game)
