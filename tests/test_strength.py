import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import strength as s
from enhanced_features import build


class Forecast(unittest.TestCase):
    def test_frozen(self):
        games=[dict(id=str(i),season=1,date='2026-01-0'+str(d)+'T01:00:00Z',home='1',away='2',h=115,a=110)
               for i,d in enumerate([1,2,2,3])]
        def features():
            rows=build(games)
            return s.advanced(games,rows,s.vectors(games,rows),{})
        before=features()
        games[1]['h']=80
        after=features()
        for k in '012':
            self.assertEqual(before[k],after[k])
        self.assertNotEqual(before['3'],after['3'])

    def test_gate(self):
        old=dict(n=600,brier=.2,log_loss=.6,correct=400)
        new=dict(n=600,brier=.19,log_loss=.59,correct=401)
        self.assertTrue(s.qualifies(old,new))
        for field in ('brier','log_loss','correct'):
            self.assertFalse(s.qualifies(old,{**new,field:old[field]}))
        self.assertFalse(s.valid({}))
        self.assertEqual(s.calibrate([(.9,0)]*199),1)
        self.assertLess(s.calibrate([(.9,0)]*200),1)

    def test_live_guard(self):
        ledger={i:dict(candidate='xgb',date=str(i),result=1,elo_home=.7,strength_home=.4) for i in range(60)}
        self.assertTrue(s.degraded(ledger,'xgb'))
        self.assertFalse(s.degraded(ledger,'lgb'))
        ledger[3]['void']=True
        self.assertFalse(s.degraded(ledger,'xgb'))
