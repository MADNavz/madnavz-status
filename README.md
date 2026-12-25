# M.A.D. Nav'z status

Public status page for [madnavz.com](https://madnavz.com). It is meant to live on GitHub Pages, separate from the production server, so it can stay up during an outage.

GitHub Actions checks the public sites about every 10 minutes and writes the results to `status.json` and `history.json`.

## Turn on GitHub Pages

1. Open this repository on GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose branch **main** and folder **/ (root)**, then save.

The page will be available at [https://madnavz.github.io/madnavz-status/](https://madnavz.github.io/madnavz-status/).

## Optional custom domain

To use `status.madnavz.com` later:

1. Add a DNS **CNAME** record for `status.madnavz.com` that points to `madnavz.github.io`.
2. In **Settings → Pages**, set the custom domain to `status.madnavz.com`.

A `CNAME` file is not included yet, so Pages can publish immediately at the `github.io` address.

## Run a check locally

```bash
node scripts/check-health.mjs
```

This writes a fresh `status.json` and appends one real result to `history.json`.
