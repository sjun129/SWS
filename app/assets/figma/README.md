# Figma assets (BeGo_Screens)

Source: Figma file `QXotQdYalmzH62chAzVWsO`, page "newversion", section **BeGo_Screens** (`254:10700`).

- Photos: each photo node exported with `download_assets` at **@3x**, so the crop is exactly what the frame shows.
  Opaque PNG exports were re-encoded as JPEG (q90; full-screen backgrounds q82). Corner rounding is applied in code.
- Icons and illustrations: the frames draw them as loose vector layers (no groups), so each icon is **composed**
  from its layers' SVGs at their frame positions (`D:\sws-build\pyrun\compose_icons.py`). The frames' content is
  drawn 0.963× tall (820.23 of 852), so composed SVGs are stretched back to the true aspect (`preserveAspectRatio="none"`).
- Photos are shown only for the place they depict; destinations without one get an exit-number tile (src/app/destinations.tsx).
- Text inside a design (numbers, labels) is not baked in; screens render it so it can follow data and language.

| File | Figma node(s) | Frame |
|---|---|---|
| 01-home/story_seomyeon.jpg | 252:10120 Photo_01_Story_Seomyeon | 01_HOME. Seomyeon station circle (first run, or a recent "서면역" pick) |
| 01-home/story_gwangan.jpg | 252:10123 Photo_01_Story_Gwangan | 01_HOME. Not used: the story row now shows recent picks |
| 01-home/story_haeundae.jpg | 252:10126 Photo_01_Story_Haeundae | 01_HOME. Not used: the story row now shows recent picks |
| 01-home/story_busanstn.jpg | 252:10129 Photo_01_Story_BusanStn | 01_HOME. Not used: the story row now shows recent picks |
| 01-home/hero_seomyeon_skyline.jpg | 252:10139 Photo_01_Hero_SeomyeonSkyline | 01_HOME |
| 01-home/globe.svg | 252:10110, 252:10111, 252:10112 | 01_HOME |
| 01-home/swap.svg | 252:10117 | 01_HOME |
| 01-home/search.svg | 252:10133, 252:10134 | 01_HOME |
| 01-home/hero_arrow_btn.svg | 254:10691, 254:10692 | 01_HOME |
| common/tab_home_filled.svg | 252:10150 | 01_HOME |
| common/tab_square.svg | 252:10152 | 01_HOME |
| common/tab_circle.svg | 252:10153 | 01_HOME |
| common/tab_home_outline.svg | 254:10568 | 10_SETTINGS |
| common/tab_circle_filled.svg | 254:10570 | 10_SETTINGS |
| common/back.svg | 252:10163 | 02_DESTINATION |
| common/search.svg | 252:10164, 252:10165 | 02_DESTINATION |
| common/bell.svg | 252:10166 | 02_DESTINATION |
| 02-destination/lotte_dept.jpg | 252:10195 Photo_02_LotteDept | 02_DESTINATION. Used for the "롯데백화점·롯데호텔" destination only (name/alias match /롯데\|lotte\|樂天/) |
| 02-destination/hotel_street.jpg | 252:10185 Photo_02_HotelStreet | 02_DESTINATION. Not used: "서면 메디컬 스트리트" is not a destination in the data |
| 02-destination/jeonpo_cafe.jpg | 252:10190 Photo_02_JeonpoCafe | 02_DESTINATION. Not used: no 전포 카페거리 destination in the data |
| 02-destination/seomyeon_1st.jpg | 252:10200 Photo_02_Seomyeon1st | 02_DESTINATION. Not used: no 서면1번가 destination in the data |
| 03-route/clock.svg | 252:10216, 252:10217 | 03_MY_ROUTE |
| 03-route/swap.svg | 252:10219 | 03_MY_ROUTE |
| 03-route/exit.svg | 252:10221, 252:10222 | 03_MY_ROUTE |
| 03-route/a11y.svg | 252:10228, 252:10229, 252:10230 | 03_MY_ROUTE |
| 03-route/marker_board.svg | 252:10233, 252:10234 | 03_MY_ROUTE |
| 03-route/marker_transfer.svg | 252:10241 (step number is text) | 03_MY_ROUTE |
| 03-route/marker_exit.svg | 252:10249, 252:10250 | 03_MY_ROUTE |
| 04-transit/hero_art.svg | 252:10269 (gradient card), 252:10271, 252:10272 (circles), 252:10276–10279 (transit card illustration) | 04_TRANSIT_GUIDE |
| 04-transit/tile_card.svg | 252:10282–10284 (T-money card icon) | 04_TRANSIT_GUIDE |
| 04-transit/tile_qr.svg | 252:10289–10295 (mobile QR ticket icon) | 04_TRANSIT_GUIDE |
| 04-transit/tile_single.svg | 252:10300–10304 (single ticket icon) | 04_TRANSIT_GUIDE |
| 05-guide-mode/ar_banner.svg | 254:10433–10436 ("LIVE AR VIEW" text drawn in code) | 05_GUIDE_MODE |
| 05-guide-mode/photo_tile.svg | 254:10445–10448 | 05_GUIDE_MODE |
| 05-guide-mode/check_on.svg | 254:10431, 254:10432 | 05_GUIDE_MODE |
| 05-guide-mode/radio_off.svg | 254:10444 | 05_GUIDE_MODE |
| 06-photo-guide/step_corridor.jpg | 254:10474 Photo_06_StepCorridor | 06_PHOTO_GUIDE |
| 06-photo-guide/arrow_btn.svg | 254:10478, 254:10479 | 06_PHOTO_GUIDE |
| 07-live-ar/subway_corridor.jpg | 252:10311 Photo_07_SubwayCorridor (reference only; the app shows the live camera) | 07_LIVE_AR_VIEW |
| 07-live-ar/hud_tile.svg | 252:10318, 252:10319 | 07_LIVE_AR_VIEW |
| 07-live-ar/radar_bg.svg | 252:10332, 252:10333–10335, 252:10346 (static part). The cross lines 252:10336/10337, ticks 252:10338/10339 and N/E/S/W are drawn in code so they turn with the heading (src/ar/ArNavScreen.tsx) | 07_LIVE_AR_VIEW |
| 07-live-ar/nav_me.svg | 252:10347, 252:10348 | 07_LIVE_AR_VIEW |
| 07-live-ar/radar_target.svg | 252:10344, 252:10345 | 07_LIVE_AR_VIEW |
| 08-relocate/scan_view.jpg | 254:10495 Photo_08_ScanView (reference only; the app shows the live camera) | 08_RELOCATE |
| 08-relocate/scan_tl/tr/bl/br.svg | 254:10503, 254:10504, 254:10505, 254:10506 | 08_RELOCATE |
| 08-relocate/recog_check.svg | 254:10509, 254:10510 | 08_RELOCATE |
| 09-arrived/exit_stairs.jpg | 252:10353 Photo_09_ExitStairs | 09_ARRIVED |
| 09-arrived/back_white.svg | 252:10360 | 09_ARRIVED |
| 09-arrived/arrow_right_white.svg | 252:10364 | 09_ARRIVED |
| 09-arrived/exit_pin.svg | 252:10369, 252:10368 (exit number is text) | 09_ARRIVED |
| 09-arrived/check_done.svg | 252:10373, 252:10374 | 09_ARRIVED |
| 10-settings/globe_tile.svg | 254:10536–10539 | 10_SETTINGS |
