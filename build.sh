#!/bin/bash
cd "$(dirname "$0")"
FILES="01_util 02a_sitedata 02b_sites 02_terrain 03_data 04_world 05_skiers 06_sim 06b_build 06c_snow 07_r3d 07b_r3d_obj 07c_cam 07d_weather 08_ui 08b_tools 08c_route 08d_ride 08e_skier 08f_map 08g_liftdesign 09_audio 10_main"
{ cat src/head.html; echo "<script>"; echo "if (typeof THREE === 'undefined') { document.getElementById('loading').innerHTML = '<div style=\"max-width:420px;text-align:center;padding:20px;font-size:22px\">Powderline needs the three.js 3D library, which could not be downloaded. Check your connection and reload the page.</div>'; } else (()=>{'use strict';"; for f in $FILES; do cat "src/$f.js"; echo; done; [ "$DEV" = 1 ] && cat dev.js; echo "})();"; echo "</script>"; echo "</body></html>"; } > index.html
