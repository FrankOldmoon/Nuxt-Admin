import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import mk_review_report as review


class ReportTests(unittest.TestCase):
    def test_missing_evidence(self):
        for item in [None, {}, {'status':'pass'}, {'status':'na','evidence':'  '}]:
            self.assertEqual(review.status(item), 'pending')
        self.assertEqual(review.rollup(['pass','pending']), '待审核')
        self.assertEqual(review.rollup(['fail','pending']), '需修复')
        self.assertEqual(review.rollup(['pass','na']), '通过')

    def test_stale_review(self):
        with tempfile.TemporaryDirectory(dir=review.ROOT) as folder:
            folder = Path(folder)
            src = folder / '0580_w25_12.json'
            src.write_text(json.dumps({'questions':[{'number':1,'parts':[{'marks':1}]}]}))
            args = ['report',src.stem,'--ledger',str(folder/'test.json')]
            init = args + ['--init']
            for name in ['qp.pdf','ms.pdf']:
                dep = folder/name
                dep.write_bytes(b'example')
                init.extend(['--dependency',str(dep)])
            with patch.object(review,'PAPERS',folder):
                with patch.object(sys,'argv',init):
                    review.main()
                with patch.object(sys,'argv',args):
                    review.main()
                    md = src.with_suffix('.md')
                    original = md.read_text()
                    self.assertIn('**待审核**', original)
                    dep.write_bytes(b'changed')
                    with self.assertRaises(SystemExit), patch('sys.stderr'):
                        review.main()
                    self.assertEqual(md.read_text(), original)


if __name__ == '__main__':
    unittest.main()
