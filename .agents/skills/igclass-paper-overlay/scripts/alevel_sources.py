"""Resolve two mislabeled June 2024 PDFs by content without renaming sources."""
import hashlib
from pathlib import Path

# The first pages identify the 62 question paper and the 52 mark scheme.
# Restrict overrides to these exact files, so replacements use normal naming.
_FIXES = {
    '970952_2024_June2024_ms.pdf': (
        'b7a1b35f75b3c7448d66006abf986b388a6bc181ade1b1f6d53953f93fac8030',
        ('9709_s24_62', 'qp')),
    '970952_2024_June2024_qp.pdf': (
        '9418f3e64b89ca618123ac182f6ae2a77dab309e34b8629b6171e921e60226a0',
        ('9709_s24_52', 'ms')),
}


def verified_source(path, parsed):
    file = Path(path)
    correction = _FIXES.get(file.name)
    if correction and hashlib.sha256(file.read_bytes()).hexdigest() == correction[0]:
        return correction[1]
    return parsed
