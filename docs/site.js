// The newest version, its file sizes and how often it was downloaded, straight from GitHub
fetch('https://api.github.com/repos/damsarachethiyaa-dev/tunebox/releases?per_page=100')
  .then((res) => (res.ok ? res.json() : []))
  .then((releases) => {
    const newest = releases.find((r) => !r.draft && !r.prerelease);
    if (!newest) return;
    const files = (r) => r.assets.filter((a) => /\.(exe|apk)$/.test(a.name));
    const total = releases.flatMap(files).reduce((sum, a) => sum + a.download_count, 0);
    document.querySelector('[data-version]').textContent = newest.tag_name.replace(/^v/, '');
    document.querySelector('[data-downloads]').textContent = total.toLocaleString('en');
    document.querySelector('.version').hidden = total === 0;
    for (const spot of document.querySelectorAll('[data-size]')) {
      const file = newest.assets.find((a) => a.name === spot.dataset.size);
      if (file) spot.textContent = file.size > 1e6 ? `${Math.round(file.size / 1e6)} MB` : `${(file.size / 1e6).toFixed(1)} MB`;
    }
  })
  .catch(() => {});
