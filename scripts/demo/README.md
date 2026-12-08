# Demo video

Re-records the product walkthrough (CRM tour plus two simulated IVR calls) as a compressed 1080p MP4.

```bash
scripts/demo/run-demo.sh ~/Desktop/gsf-demo.mp4            # full video, about 4 minutes
scripts/demo/run-demo.sh /tmp/try.mp4 admin,ivr1           # only some scenes
CRF=24 scripts/demo/run-demo.sh out.mp4                    # bigger file, sharper (default 28)
```

Scenes: `admin`, `sales`, `ivr1`, `md`, `ivr2`, `rest`.

It needs a Mac with `say` and `ffmpeg`, the backend venv, `frontend/node_modules`, Playwright's `chromium_headless_shell` (or set `DEMO_CHROME`), and the `gsf-pg-test` Postgres container on port 5442 (or set `DEMO_PG_URL`). Ports 8000 and 3000 must be free.

The script drops and recreates the `gsf_demo` database, seeds it with `scripts/seed_demo_gsf.py`, and starts both servers. Logs and frames go to a temp folder (`DEMO_WORK` to choose one).

Files:
- `record-demo.js`: the storyboard. Edit captions and clicks here.
- `demo-kit.js`: cursor, captions, cards, phone mock and the frame recorder.
- `build-video.js`: turns frames and sounds into the MP4.
- `make-audio.sh`: makes the IVR prompt, ring and keypad sounds.
