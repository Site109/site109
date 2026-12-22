Download and extract the **Static game ZIP**, then serve the extracted directory over HTTP or HTTPS.

For local play, open a terminal in that directory and run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://localhost:8000/> in your browser. For a hosted copy, upload the contents to a static web server. PWA installation and offline caching work on HTTPS and localhost.

Highlights: 9 weapons (switch with `1-9` or mouse wheel), Standard/Endless/Collective Ops/Co-op Beta modes, live in-game notices, and shareable battle report cards. Note that cloud accounts, leaderboard, co-op rooms, and live notices require the Worker backend hosted at <https://site109.click/>.

The source code of Site-109 Lockdown is licensed under **GNU AGPLv3** (`AGPL-3.0-only`). SCP Foundation content and logo remain under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). See the in-game credits for SCP Wiki attribution. Font licenses are included in the `fonts` directory.
