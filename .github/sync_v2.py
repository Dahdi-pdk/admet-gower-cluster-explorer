from pathlib import Path

p = Path('static/js/app.js')
s = p.read_text(encoding='utf-8')
needle = "    const st = await apiGet('/api/state');"
block = """    try {
      const pending = sessionStorage.getItem('gowerlab.pendingCsv');
      if (pending) {
        sessionStorage.removeItem('gowerlab.pendingCsv');
        const name = sessionStorage.getItem('gowerlab.pendingName') || 'gower_distance.csv';
        sessionStorage.removeItem('gowerlab.pendingName');
        await apiUpload('/api/dataset/upload', new File([pending], name, { type: 'text/csv' }));
      }
    } catch (_) { /* handoff opsional; lanjut dengan state server */ }
"""
if 'gowerlab.pendingCsv' not in s:
    assert needle in s
    s = s.replace(needle, block + needle, 1)
    p.write_text(s, encoding='utf-8')

g = Path('worker/lib/gower.js')
gs = g.read_text(encoding='utf-8')
if not gs.endswith('\n'):
    g.write_text(gs + '\n', encoding='utf-8')

print('app bytes', p.stat().st_size, 'gower bytes', g.stat().st_size)
