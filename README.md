# ski-area-building-game

**Powderline** is a 3D ski area building game that runs in the browser (three.js r128).

Pick one of ten real mountains: Crested Butte, Alta, Mammoth Mountain, the Hahnenkamm above Kitzbühel, Mount Hood's south side, Taos, Rendezvous Mountain (Tetons), Lone Peak (Montana), the Valluga (Arlberg) or Niseko Annupuri (Hokkaido). Their ground is rebuilt from public elevation data. You can also pick a generated mountain. Then build on it:

- string chairlifts, gondolas, aerial trams, T-bars and magic carpets, and shape each line on a side-elevation profile;
- design runs with a route planner that holds a difficulty;
- shape terrain and clear or plant forest;
- watch storms bury the mountain, close steep runs for avalanche control and reset them to powder;
- ride your lifts and ski what you built.

## Play it

The game is published with GitHub Pages at <https://471325taowu.github.io/ski-area-building-game/>. The workflow in `.github/workflows/pages.yml` runs `./build.sh` and deploys the result on every push to `main`. Pages has to be switched on once in the repository settings: **Settings → Pages → Source: GitHub Actions**.

## Build

```bash
./build.sh            # writes index.html (a single self-contained page)
DEV=1 ./build.sh      # same, plus dev.js, which exposes window.__pl for testing
```

`build.sh` joins `src/head.html` and the `src/*.js` files, in the order given in the script, into one `index.html`. Open that file in a browser. It loads three.js r128 from a CDN.

## Layout

- `src/`: game source. File-name prefixes give the load order: util, sites and terrain, data, world, simulation, renderer, UI and tools, audio, main.
- `src/02a_sitedata.js`: generated elevation data for the real mountains. Don't edit it by hand.
- `tools/terrain/`: Python scripts (numpy and Pillow) that download Terrain Tiles and bake `02a_sitedata.js`:
  - `python3 bake.py jh bsky` (any site keys from `bake.py`) writes `baked_*.json`;
  - `python3 mkjs.py` writes `src/02a_sitedata.js`, replacing those sites and keeping the rest as they are;
  - tiles are cached in `tools/terrain/tiles/`.

## Data credit

Elevation data: Terrain Tiles on AWS Open Data (Mapzen terrarium format), compiled from USGS 3DEP, Land Tirol and other sources. Real mountains are labelled by geographic name only; no real resort's lifts or runs are included.
