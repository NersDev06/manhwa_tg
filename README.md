# FRAME · Manhwa Telegram

[![CI](https://github.com/NersDev06/manhwa_tg/actions/workflows/ci.yml/badge.svg)](https://github.com/NersDev06/manhwa_tg/actions/workflows/ci.yml)
[Browse the catalog](https://www.manhwareader.app/catalog) · [Releases](https://github.com/NersDev06/manhwa_tg/releases) · [Архив инструкций на русском](OPERATIONS.ru.md)

FRAME publishes serialized comics to Telegram and turns channel posts into a searchable chapter index. Readers can find a series, save it to a shelf and return to the last chapter they opened. Operators can follow a chapter from discovery through PDF generation to Telegram confirmation.

![FRAME catalog with recent chapters and links to series](docs/screenshots/catalog.jpg)

## Production snapshot · 14 December 2026

| Source | What it measures | Count |
| --- | --- | ---: |
| [Publisher dashboard](https://www.manhwareader.app/) (sign-in required) | Chapters with confirmed Telegram delivery | 3,080 |
| Publisher dashboard | Managed channels, including one paused | 24 |
| Publisher dashboard | Telegram subscriptions across all channels | 96 |
| [Public catalog](https://www.manhwareader.app/catalog) | Listed titles | 23 |
| Public catalog | Chapters indexed for readers | 2,656 |

A reader who subscribes to two channels counts twice. The dashboard does not measure unique readers. The catalog only indexes public chapter links and also lists titles that point to official editions. Its totals therefore differ from the publisher's.

<p align="center">
  <img src="docs/screenshots/titles.jpg" width="40%" alt="Mobile catalog with title search, shelf and genre filters">
  <img src="docs/screenshots/dashboard.jpg" width="40%" alt="Mobile operator overview with queue, confirmed deliveries and subscriptions">
</p>

## How publishing works

```mermaid
flowchart LR
    A[Source adapters] --> B[Python worker]
    B <--> C[(MongoDB)]
    B --> D[Preview and PDF parts]
    D --> E[Telegram]
    E -->|Delivery receipts| B
    C --> F[Public catalog]
    G[Operator dashboard] <--> C
    F -->|Chapter links| E
```

1. [Source adapters](manhwa/fallback.py) check configured providers for chapters. The worker can switch providers when a source fails.
2. [MongoDB](manhwa/store.py) stores subscriptions, jobs and receipts. A renewable lease lets one worker claim jobs at a time.
3. The [worker](manhwa/worker.py) prepares a preview and validated PDFs. It records each successful part so a resumed job can skip it. If Telegram may have accepted an upload but confirmation is missing, the job enters `uncertain` for manual review. Check the channel before retrying.
4. The [Next.js app](dashboard/) serves the Russian-language catalog at `/catalog` and authenticated controls at `/`. Operators can pause a channel, inspect failures and track the queue. Reading position stays in the reader's browser.

## Run locally

Use Python 3.13 and Node.js 22. The tests and catalog preview work without production credentials.

```sh
git clone https://github.com/NersDev06/manhwa_tg.git
cd manhwa_tg
python3.13 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m pytest -q
python -m manhwa --help
```

In a second terminal, start the web app from the repository root.

```sh
cd dashboard
npm ci
npm run check
npm run dev
```

Open [the local catalog](http://127.0.0.1:3000/catalog). Without MongoDB, the catalog uses a bundled snapshot that may be older than the live site.

## Connect a test channel

Use a separate database and a channel you control. Only publish material you have permission to distribute.

1. Copy `.env.example` to `.env` in a fresh checkout. Set `MONGODB_URI`, `MONGODB_DATABASE` and `TELEGRAM_BOT_TOKEN`. Give the bot permission to post in the test channel.
2. For the operator UI, set the same database variables in `dashboard/.env.local` along with a strong `DASHBOARD_PASSWORD` and a separate random `DASHBOARD_SECRET`. Restart the web app. Keep both environment files private.
3. Set `CHANNEL` to your test channel handle and `TITLE_URL` to a supported series URL. Run these commands from the repository root with the virtual environment active.

```sh
python -m manhwa init-db
python -m manhwa check-channel "${CHANNEL:?Set CHANNEL}"
python -m manhwa add --url "${TITLE_URL:?Set TITLE_URL}" --channel "$CHANNEL" --mode new
python -m manhwa status
```

Run `python -m manhwa worker` only when ready to send real posts. The [Procfile](Procfile) starts this same process on Heroku. When `DYNO` is set, the worker also attempts to enroll entries from [the expansion list](config/expansion.json). Review or replace that list before deploying your own instance.

## Development

[GitHub Actions](.github/workflows/ci.yml) runs pytest and the dashboard TypeScript check on pull requests and pushes to main. For changes to delivery or source parsing, include a regression test under [tests](tests/) with mocked external calls.

See [third-party notices](THIRD_PARTY_NOTICES.md) for adapter attribution and the scope of the bundled Keiyoushi license.
